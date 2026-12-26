import type { Db, Statement } from '../core/db.js';
import { buildPlayerCards, oversFromLegal } from '../../../shared/playerStats.js';
import type { BatterCard, BowlerCard } from '../../../shared/playerStats.js';
import { TEAMS, attackOf, getTeam, playingXI } from '../tournament/squads.js';
import { outcomeProfile, parRunRate, type OutcomeProfile } from './formats.js';

export { buildPlayerCards, oversFromLegal };
export type { BatterCard, BowlerCard };

export interface BallRecord {
  id: number;
  match_id: string;
  seq: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  extra_type: 'wide' | 'noball' | null;
  is_wicket: number;
  wicket_type: string | null;
  commentary: string | null;
  created_at: string;
}

export interface Momentum {
  battingTeam: string;
  bowlingTeam: string;
  batting: number;
  bowling: number;
}

export interface InningsSummary {
  innings: number;
  score: string;
  overs: string;
  highlights: string[];
}

export interface Scorecard {
  matchId: string;
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  currentOver: number;
  lastSeq: number;
  /** UTC `YYYY-MM-DD HH:MM:SS` of the newest delivery of the match; lets clients detect a stalled feed. */
  lastBallAt: string | null;
  currentBatter: string;
  currentBowler: string;
  batterLine: string;
  bowlerLine: string;
  thisOver: string[];
  /** Over number that `thisOver` describes (the latest delivery's over). */
  thisOverNum: number;
  /** Batting-side momentum % after each delivery of the innings, oldest first; drives the sparkline. */
  momentumTrail: number[];
  battingCard: BatterCard[];
  bowlingCard: BowlerCard[];
  momentum: Momentum;
}

export type MatchFormat = 'T10' | 'T20' | 'ODI' | 'TEST';
export type Bucket = string;

/**
 * Over-run ranges per format, lowest to highest. Scoring only depends on the position in this list,
 * so a format is one entry here. T20 keeps the original labels.
 */
export const FORMAT_BUCKETS: Record<MatchFormat, readonly [string, string, string]> = {
  T10: ['0-6', '7-11', '12+'],
  T20: ['0-5', '6-10', '11+'],
  ODI: ['0-4', '5-7', '8+'],
  TEST: ['0-2', '3-5', '6+'],
};
/** Highest run total (inclusive) of the first and second bucket for each format. */
const FORMAT_LIMITS: Record<MatchFormat, readonly [number, number]> = {
  T10: [6, 11],
  T20: [5, 10],
  ODI: [4, 7],
  TEST: [2, 5],
};

export function isMatchFormat(value: unknown): value is MatchFormat {
  return typeof value === 'string' && value in FORMAT_BUCKETS;
}

// Fallbacks for fixtures whose team code has no squad.
const DEFAULT_BATTERS = playingXI(getTeam('IND')!).map((p) => p.short);
const DEFAULT_BOWLERS = attackOf(getTeam('AUS')!).map((p) => p.short);

function getLineupForInnings(teamA: string, teamB: string, innings: number) {
  const battingCode = innings === 1 ? teamA : teamB;
  const bowlingCode = innings === 1 ? teamB : teamA;
  const battingTeam = getTeam(battingCode);
  const bowlingTeam = getTeam(bowlingCode);
  return {
    batters: battingTeam ? playingXI(battingTeam).map((p) => p.short) : DEFAULT_BATTERS,
    bowlers: bowlingTeam ? attackOf(bowlingTeam).map((p) => p.short) : DEFAULT_BOWLERS,
  };
}

/** Length of the legacy demo fixtures; tournament matches carry their own `overs`. */
const LEGACY_OVERS = 5;
const BALLS_PER_OVER = 6;
const WICKETS_PER_INNINGS = 10;

function resolveCreaseBatters(
  batters: string[],
  balls: BallRecord[]
): { striker: string; nonStriker: string } {
  let striker = batters[0] ?? 'Batter 1';
  let nonStriker = batters[1] ?? 'Batter 2';
  let nextIdx = 2;

  for (const b of balls) {
    if (b.is_wicket) {
      const replacement = nextIdx < batters.length ? batters[nextIdx++] : striker;
      if (b.batsman === nonStriker) {
        nonStriker = replacement;
      } else {
        striker = replacement;
      }
    }
    if (b.runs % 2 === 1) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
    if (!b.extra_type && b.ball_in_over === BALLS_PER_OVER) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
  }

  return { striker, nonStriker };
}

export function runsToBucket(runs: number, format: MatchFormat = 'T20'): Bucket {
  const [low, mid] = FORMAT_LIMITS[format];
  const buckets = FORMAT_BUCKETS[format];
  if (runs <= low) return buckets[0];
  if (runs <= mid) return buckets[1];
  return buckets[2];
}

export function calculatePredictionPoints(predicted: Bucket, actual: Bucket, format: MatchFormat = 'T20'): number {
  const buckets: readonly string[] = FORMAT_BUCKETS[format];
  const from = buckets.indexOf(predicted);
  const to = buckets.indexOf(actual);
  if (from === -1 || to === -1) return 0;
  const diff = Math.abs(from - to);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function formatBatterLine(card: BatterCard | undefined, fallbackName: string): string {
  if (!card) return `${fallbackName} 0* (0)`;
  return `${card.name} ${card.runs}${card.out ? '' : '*'} (${card.balls})`;
}

function formatBowlerLine(card: BowlerCard | undefined, fallbackName: string): string {
  if (!card) return `${fallbackName} 0-0 (0.0)`;
  return `${card.name} ${card.wickets}-${card.runs} (${card.overs})`;
}

export function buildMomentum(input: {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  runRate: number;
  target: number | null;
  battingTeam: string;
  bowlingTeam: string;
  /** Overs per innings; defaults to the legacy 5-over fixtures. */
  maxOvers?: number;
  /** Par run rate of the format, the first-innings yardstick. Defaults to the legacy 7.5. */
  parRate?: number;
}): Momentum {
  const maxBalls = (input.maxOvers ?? LEGACY_OVERS) * BALLS_PER_OVER;
  let batting = 50;

  if (input.legalBalls === 0) {
    batting = 50;
  } else if (input.innings === 2 && input.target) {
    const ballsLeft = Math.max(1, maxBalls - input.legalBalls);
    const need = Math.max(0, input.target - input.runs);
    if (need === 0) {
      batting = 96;
    } else {
      const requiredRate = need / (ballsLeft / BALLS_PER_OVER);
      batting = 50 + (input.runRate - requiredRate) * 6 - input.wickets * 3;
    }
  } else {
    batting = 50 + (input.runRate - (input.parRate ?? 7.5)) * 5 - input.wickets * 4;
  }

  batting = Math.round(Math.min(92, Math.max(8, batting)));
  return {
    battingTeam: input.battingTeam,
    bowlingTeam: input.bowlingTeam,
    batting,
    bowling: 100 - batting,
  };
}

export function buildInningsSummary(
  innings: number,
  score: { runs: number; wickets: number; overs: string },
  balls: BallRecord[]
): InningsSummary {
  const { batting, bowling } = buildPlayerCards(balls);
  const top = [...batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bestBowler = [...bowling].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runs - b.runs)[0];

  const overRuns = new Map<number, number>();
  for (const ball of balls) {
    overRuns.set(ball.over_num, (overRuns.get(ball.over_num) ?? 0) + ball.runs + ball.extras);
  }
  let biggestOver = 0;
  let biggestRuns = -1;
  for (const [over, runs] of overRuns) {
    if (runs > biggestRuns) {
      biggestRuns = runs;
      biggestOver = over;
    }
  }

  return {
    innings,
    score: `${score.runs}/${score.wickets}`,
    overs: score.overs,
    highlights: [
      top
        ? `Top scorer: ${top.name} ${top.runs}${top.out ? '' : '*'} (${top.balls})`
        : 'Top scorer: no batter recorded',
      bestBowler
        ? `Best bowler: ${bestBowler.name} ${bestBowler.wickets}-${bestBowler.runs} (${bestBowler.overs})`
        : 'Best bowler: no bowler recorded',
      biggestRuns >= 0
        ? `Biggest over: over ${biggestOver} went for ${biggestRuns}`
        : 'Biggest over: none yet',
    ],
  };
}

export interface MatchRow {
  id: string;
  current_innings: number;
  status: string;
  team_a: string;
  team_b: string;
  target: number | null;
  /** Highest seq used by earlier fixtures of this match id; keeps seq strictly increasing across loops. */
  seq_floor: number;
  /** Overs per innings: 20 for a T20, 50 for an ODI, 5 for the legacy demo fixtures. */
  overs: number;
  format: MatchFormat;
  gender: 'men' | 'women';
  /** Competition id; null for the legacy demo fixtures, which loop forever. */
  series: string | null;
}

interface LatestBall {
  maxSeq: number;
  lastAt: string | null;
}

const DEFAULT_MATCH = (id: string): MatchRow => ({
  id,
  current_innings: 1,
  status: 'live',
  team_a: 'IND',
  team_b: 'AUS',
  target: null,
  seq_floor: 0,
  overs: LEGACY_OVERS,
  format: 'T20',
  gender: 'men',
  series: null,
});

/** SQLite `datetime('now')` format (UTC), so inserted and defaulted timestamps are comparable. */
function formatDbTime(date: Date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/** Pure scorecard computation so the simulator can derive it without re-reading the database. */
export function buildScorecard(
  match: MatchRow,
  activeInnings: number,
  balls: BallRecord[],
  latest: LatestBall
): Scorecard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const b of balls) {
    runs += b.runs + b.extras;
    if (b.is_wicket) wickets += 1;
    if (!b.extra_type) legalBalls += 1;
  }

  const completedOvers = Math.floor(legalBalls / BALLS_PER_OVER);
  const overs = `${completedOvers}.${legalBalls % BALLS_PER_OVER}`;
  const runRate = legalBalls > 0 ? Number((runs / (legalBalls / BALLS_PER_OVER)).toFixed(2)) : 0;

  const lastBall = balls[balls.length - 1];
  // Show the over of the latest delivery so a just-completed over stays visible until the next ball.
  const displayOver = lastBall ? lastBall.over_num : completedOvers + 1;
  const thisOver = balls
    .filter((b) => b.over_num === displayOver)
    .map((b) => {
      if (b.is_wicket) return 'W';
      if (b.extra_type === 'wide') return `${b.runs + b.extras}Wd`;
      if (b.extra_type === 'noball') return `${b.runs + b.extras}Nb`;
      return String(b.runs);
    });

  const battingTeam = activeInnings === 2 ? match.team_b : match.team_a;
  const bowlingTeam = activeInnings === 2 ? match.team_a : match.team_b;
  const target = activeInnings === 2 ? match.target : null;

  const momentumTrail: number[] = [];
  let trailRuns = 0;
  let trailWickets = 0;
  let trailLegal = 0;
  for (const b of balls) {
    trailRuns += b.runs + b.extras;
    if (b.is_wicket) trailWickets += 1;
    if (!b.extra_type) trailLegal += 1;
    momentumTrail.push(
      buildMomentum({
        innings: activeInnings,
        runs: trailRuns,
        wickets: trailWickets,
        legalBalls: trailLegal,
        runRate: trailLegal > 0 ? trailRuns / (trailLegal / BALLS_PER_OVER) : 0,
        target,
        battingTeam,
        bowlingTeam,
        maxOvers: match.overs,
        parRate: parRunRate(match.format, match.gender),
      }).batting
    );
  }

  const { batters, bowlers } = getLineupForInnings(match.team_a, match.team_b, activeInnings);
  const currentBatter = resolveCreaseBatters(batters, balls).striker;
  const currentBowler = lastBall ? lastBall.bowler : bowlers[0];
  const { batting, bowling } = buildPlayerCards(balls);
  const batterCard = batting.find((card) => card.name === currentBatter);
  const bowlerCard = bowling.find((card) => card.name === currentBowler);

  return {
    matchId: match.id,
    innings: activeInnings,
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
    currentOver: completedOvers + 1,
    lastSeq: Math.max(latest.maxSeq, match.seq_floor),
    lastBallAt: latest.lastAt,
    currentBatter,
    currentBowler,
    batterLine: formatBatterLine(batterCard, currentBatter),
    bowlerLine: formatBowlerLine(bowlerCard, currentBowler),
    thisOver,
    thisOverNum: displayOver,
    momentumTrail,
    battingCard: batting,
    bowlingCard: bowling,
    momentum: buildMomentum({
      innings: activeInnings,
      runs,
      wickets,
      legalBalls,
      runRate,
      target,
      battingTeam,
      bowlingTeam,
      maxOvers: match.overs,
      parRate: parRunRate(match.format, match.gender),
    }),
  };
}

export async function loadMatchRow(db: Db, matchId: string): Promise<MatchRow | null> {
  try {
    return await db
      .prepare(
        'SELECT id, current_innings, status, team_a, team_b, target, seq_floor, overs, format, gender, series FROM matches WHERE id = ?'
      )
      .bind(matchId)
      .first<MatchRow>();
  } catch (err) {
    // A deploy can land before migration 0005 is applied. Reads must keep working (numbering simply
    // has no floor yet) instead of taking the whole API down with a 500.
    if (!/no such column:?\s*(\w+\.)?seq_floor/i.test(String(err))) throw err;
    const row = await db
      .prepare('SELECT id, current_innings, status, team_a, team_b, target FROM matches WHERE id = ?')
      .bind(matchId)
      .first<Omit<MatchRow, 'seq_floor' | 'overs' | 'format' | 'gender' | 'series'>>();
    return row ? { ...row, seq_floor: 0, overs: LEGACY_OVERS, format: 'T20', gender: 'men', series: null } : null;
  }
}

/**
 * Per-match cache of the innings' deliveries. Turso bills every row read, and the simulator would
 * otherwise re-read the whole innings on every ball. The cache is validated against the newest
 * seq in the table (a one-row read), so a reset or an external write simply forces a reload.
 */
const inningsCache = new Map<string, { innings: number; maxSeq: number; balls: BallRecord[] }>();

async function loadInningsState(
  db: Db,
  matchId: string,
  innings: number
): Promise<{ balls: BallRecord[]; latest: LatestBall }> {
  const newest = await db
    .prepare('SELECT seq, created_at FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1')
    .bind(matchId)
    .first<{ seq: number; created_at: string }>();
  const latest: LatestBall = { maxSeq: newest?.seq ?? 0, lastAt: newest?.created_at ?? null };

  const cached = inningsCache.get(matchId);
  if (cached && cached.innings === innings && cached.maxSeq === latest.maxSeq) {
    return { balls: cached.balls, latest };
  }
  const { results } = await db
    .prepare('SELECT * FROM balls WHERE match_id = ? AND innings = ? ORDER BY seq ASC')
    .bind(matchId, innings)
    .all<BallRecord>();
  inningsCache.set(matchId, { innings, maxSeq: latest.maxSeq, balls: results });
  return { balls: results, latest };
}

export async function computeScorecardD1(
  db: Db,
  matchId: string,
  innings?: number
): Promise<Scorecard> {
  const match = (await loadMatchRow(db, matchId)) ?? DEFAULT_MATCH(matchId);
  const activeInnings = innings ?? match.current_innings;
  const { balls, latest } = await loadInningsState(db, matchId, activeInnings);
  return buildScorecard(match, activeInnings, balls, latest);
}

type DeliveryOutcome = Pick<BallRecord, 'runs' | 'extras' | 'extra_type' | 'is_wicket' | 'wicket_type'>;

const WICKET_TYPES = ['caught', 'caught', 'bowled', 'lbw', 'run out', 'stumped'];
const NO_BALL_BAT_RUNS = [0, 0, 1, 4];

function pickDeliveryOutcome(profile: OutcomeProfile, rand: () => number = Math.random): DeliveryOutcome {
  const r = rand();
  const clean = (runs: number): DeliveryOutcome => ({
    runs,
    extras: 0,
    extra_type: null,
    is_wicket: 0,
    wicket_type: null,
  });
  let edge = profile.dot;
  if (r < edge) return clean(0);
  if (r < (edge += profile.one)) return clean(1);
  if (r < (edge += profile.two)) return clean(2);
  if (r < (edge += profile.four)) return clean(4);
  if (r < (edge += profile.six)) return clean(6);
  if (r < (edge += profile.wide)) return { runs: 0, extras: 1, extra_type: 'wide', is_wicket: 0, wicket_type: null };
  if (r < (edge += profile.noball)) {
    const batRuns = NO_BALL_BAT_RUNS[Math.floor(rand() * NO_BALL_BAT_RUNS.length)];
    return { runs: batRuns, extras: 1, extra_type: 'noball', is_wicket: 0, wicket_type: null };
  }
  const wicketType = WICKET_TYPES[Math.floor(rand() * WICKET_TYPES.length)];
  return { runs: 0, extras: 0, extra_type: null, is_wicket: 1, wicket_type: wicketType };
}

/**
 * Starts a fresh fixture on an existing match id. seq_floor is advanced *before* the balls are
 * deleted so sequence numbers never go backwards for clients that hold a `since` cursor.
 */
function resetFixtureStatements(db: Db, matchId: string): Statement[] {
  inningsCache.delete(matchId);
  return [
    db
      .prepare(
        `UPDATE matches
         SET seq_floor = MAX(seq_floor, COALESCE((SELECT MAX(seq) FROM balls WHERE match_id = matches.id), 0)),
             current_innings = 1, target = NULL, status = 'live', innings_summary = NULL,
             result_text = NULL, score_a = NULL, score_b = NULL
         WHERE id = ?`
      )
      .bind(matchId),
    db.prepare('DELETE FROM balls WHERE match_id = ?').bind(matchId),
    db.prepare('DELETE FROM predictions WHERE match_id = ?').bind(matchId),
  ];
}

interface EmitResult {
  ball: BallRecord | null;
  scorecard: Scorecard;
  overCompleted: boolean;
  matchReset: boolean;
  matchCompleted: boolean;
  activatedMatchId: string | null;
  inningsSummary: InningsSummary | null;
  format: MatchFormat;
  /** True for tournament matches, which are played once; legacy demo fixtures loop. */
  tournament: boolean;
}

/** Called when a completed tournament match leaves nothing upcoming, so the calendar can be extended. */
export interface EmitHooks {
  onNoUpcoming?: (db: Db) => Promise<void>;
}

/** Headline for a finished chase: team B chased the target, so it wins by wickets or loses by runs. */
function describeResult(match: MatchRow, chaseRuns: number, chaseWickets: number): string {
  const target = match.target ?? chaseRuns + 1;
  if (chaseRuns >= target) {
    const wicketsLeft = Math.max(1, WICKETS_PER_INNINGS - chaseWickets);
    return `${match.team_b} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
  }
  if (chaseRuns < target - 1) {
    const margin = target - 1 - chaseRuns;
    return `${match.team_a} won by ${margin} run${margin === 1 ? '' : 's'}`;
  }
  return 'Match Tied';
}

export interface SimulatedMatch {
  balls: BallRecord[];
  target: number;
  resultText: string;
  scoreA: string;
  scoreB: string;
  inningsSummary: InningsSummary;
}

/**
 * Plays a whole match instantly with the same delivery model and end-of-innings rules as the live
 * simulator. Used to give a fresh tournament a believable history of completed results.
 */
export function simulateMatch(
  match: MatchRow,
  commentary: (draft: BallRecord) => string | null,
  rand: () => number = Math.random,
  at: Date = new Date()
): SimulatedMatch {
  const profile = outcomeProfile(match.format, match.gender);
  const maxBalls = match.overs * BALLS_PER_OVER;
  const createdAt = formatDbTime(at);
  const all: BallRecord[] = [];
  let seq = match.seq_floor;
  let target: number | null = null;
  let scoreA = '';
  let scoreB = '';
  let lastSummary: InningsSummary | null = null;
  let chase = { runs: 0, wickets: 0 };

  for (const innings of [1, 2]) {
    const { batters, bowlers } = getLineupForInnings(match.team_a, match.team_b, innings);
    const balls: BallRecord[] = [];
    let runs = 0;
    let wickets = 0;
    let legal = 0;
    while (!(innings === 2 && target !== null && runs >= target) && legal < maxBalls && wickets < WICKETS_PER_INNINGS) {
      const outcome = pickDeliveryOutcome(profile, rand);
      const overNum = Math.floor(legal / BALLS_PER_OVER) + 1;
      const legalInOver = legal % BALLS_PER_OVER;
      seq += 1;
      const ball: BallRecord = {
        id: seq,
        match_id: match.id,
        seq,
        innings,
        over_num: overNum,
        ball_in_over: outcome.extra_type ? legalInOver : legalInOver + 1,
        batsman: resolveCreaseBatters(batters, balls).striker,
        bowler: bowlers[(overNum - 1) % bowlers.length],
        ...outcome,
        commentary: null,
        created_at: createdAt,
      };
      ball.commentary = commentary(ball);
      balls.push(ball);
      all.push(ball);
      runs += ball.runs + ball.extras;
      if (ball.is_wicket) wickets += 1;
      if (!ball.extra_type) legal += 1;
    }
    const score = formatScore(runs, wickets, legal);
    lastSummary = buildInningsSummary(innings, { runs, wickets, overs: oversFromLegal(legal) }, balls);
    if (innings === 1) {
      target = runs + 1;
      scoreA = score;
    } else {
      scoreB = score;
      chase = { runs, wickets };
    }
  }

  const resultText = describeResult({ ...match, target }, chase.runs, chase.wickets);
  return {
    balls: all,
    target: target ?? 1,
    resultText,
    scoreA,
    scoreB,
    inningsSummary: { ...lastSummary!, highlights: [resultText, ...lastSummary!.highlights.slice(0, 2)] },
  };
}

/** "176/6 (19.4)" style line shown on score cards. */
function formatScore(runs: number, wickets: number, legalBalls: number): string {
  return `${runs}/${wickets} (${oversFromLegal(legalBalls)})`;
}

/**
 * Bowls the next delivery. `initialCommentary` lets the caller store a deterministic line in the
 * same INSERT so the common (no-LLM) path needs no second write per ball.
 */
export async function emitNextBallD1(
  db: Db,
  matchId: string,
  initialCommentary?: (draft: BallRecord) => string | null,
  hooks: EmitHooks = {}
): Promise<EmitResult> {
  const loaded = await loadMatchRow(db, matchId);
  if (!loaded) {
    throw new Error(`Match ${matchId} not found`);
  }

  let match: MatchRow = loaded;
  let innings = match.current_innings;
  let { balls, latest } = await loadInningsState(db, matchId, innings);
  let matchReset = false;
  let inningsSummary: InningsSummary | null = null;

  if (match.status === 'completed' && match.series) {
    // A finished tournament match stays finished; only the legacy demo fixtures loop.
    const scorecard = buildScorecard(match, innings, balls, latest);
    return {
      ball: null,
      scorecard,
      overCompleted: false,
      matchReset: false,
      matchCompleted: true,
      activatedMatchId: null,
      inningsSummary: null,
      format: match.format,
      tournament: true,
    };
  }

  if (match.status === 'completed') {
    await db.batch(resetFixtureStatements(db, matchId));
    match = {
      ...match,
      current_innings: 1,
      target: null,
      status: 'live',
      seq_floor: Math.max(match.seq_floor, latest.maxSeq),
    };
    innings = 1;
    balls = [];
    latest = { maxSeq: 0, lastAt: null };
    matchReset = true;
  }

  let scorecard = buildScorecard(match, innings, balls, latest);

  if (!matchReset) {
    const chaseWon = innings === 2 && match.target !== null && scorecard.runs >= match.target;
    const inningsEnded =
      chaseWon || scorecard.legalBalls >= match.overs * BALLS_PER_OVER || scorecard.wickets >= WICKETS_PER_INNINGS;

    if (inningsEnded) {
      inningsSummary = buildInningsSummary(innings, scorecard, balls);

      if (innings === 1) {
        const target = scorecard.runs + 1;
        await db
          .prepare('UPDATE matches SET current_innings = 2, target = ?, innings_summary = ? WHERE id = ?')
          .bind(target, JSON.stringify(inningsSummary), matchId)
          .run();
        innings = 2;
        match = { ...match, current_innings: 2, target };
        balls = [];
        scorecard = buildScorecard(match, innings, balls, latest);
      } else {
        const resultText = describeResult(match, scorecard.runs, scorecard.wickets);
        inningsSummary = {
          ...inningsSummary,
          highlights: [resultText, ...inningsSummary.highlights.slice(0, 2)],
        };

        const first = await db
          .prepare(
            `SELECT COALESCE(SUM(runs + extras), 0) AS runs, COALESCE(SUM(is_wicket), 0) AS wickets,
                    COALESCE(SUM(CASE WHEN extra_type IS NULL THEN 1 ELSE 0 END), 0) AS legal
             FROM balls WHERE match_id = ? AND innings = 1`
          )
          .bind(matchId)
          .first<{ runs: number; wickets: number; legal: number }>();
        const scoreA = formatScore(first?.runs ?? 0, first?.wickets ?? 0, first?.legal ?? 0);
        const scoreB = formatScore(scorecard.runs, scorecard.wickets, scorecard.legalBalls);
        await db
          .prepare(
            "UPDATE matches SET status = 'completed', innings_summary = ?, result_text = ?, score_a = ?, score_b = ? WHERE id = ?"
          )
          .bind(JSON.stringify(inningsSummary), resultText, scoreA, scoreB, matchId)
          .run();

        // Only a finished tournament match hands over to the next fixture. The looping demo match must not:
        // nothing would run the fixture it activated, so it would sit "live" at 0/0 forever.
        const nextUpcomingSql = "SELECT id FROM matches WHERE status = 'upcoming' ORDER BY created_at ASC, rowid ASC LIMIT 1";
        let nextUpcoming = match.series ? await db.prepare(nextUpcomingSql).first<{ id: string }>() : null;
        if (!nextUpcoming && match.series && hooks.onNoUpcoming) {
          await hooks.onNoUpcoming(db);
          nextUpcoming = await db.prepare(nextUpcomingSql).first<{ id: string }>();
        }

        let activatedMatchId: string | null = null;
        if (nextUpcoming) {
          await db.batch(resetFixtureStatements(db, nextUpcoming.id));
          activatedMatchId = nextUpcoming.id;
        }

        return {
          ball: null,
          scorecard,
          overCompleted: false,
          matchReset: false,
          matchCompleted: true,
          activatedMatchId,
          inningsSummary,
          format: match.format,
          tournament: match.series !== null,
        };
      }
    }
  }

  const nextSeq = scorecard.lastSeq + 1;
  const outcome = pickDeliveryOutcome(outcomeProfile(match.format, match.gender));
  const overNum = Math.floor(scorecard.legalBalls / BALLS_PER_OVER) + 1;
  const legalInOver = scorecard.legalBalls % BALLS_PER_OVER;
  const ballInOver = outcome.extra_type ? legalInOver : legalInOver + 1;

  const { batters, bowlers } = getLineupForInnings(match.team_a, match.team_b, innings);
  const batsman = resolveCreaseBatters(batters, balls).striker;
  const bowler = bowlers[(overNum - 1) % bowlers.length];
  const createdAt = formatDbTime();

  const draft: BallRecord = {
    id: 0,
    match_id: matchId,
    seq: nextSeq,
    innings,
    over_num: overNum,
    ball_in_over: ballInOver,
    batsman,
    bowler,
    ...outcome,
    commentary: null,
    created_at: createdAt,
  };
  draft.commentary = initialCommentary ? initialCommentary(draft) : null;

  await db
    .prepare(
      `INSERT INTO balls (id, match_id, seq, innings, over_num, ball_in_over, batsman, bowler, runs, extras, extra_type, is_wicket, wicket_type, commentary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      nextSeq, // the row id mirrors seq, so ids stay gap-free and ordered
      matchId,
      nextSeq,
      innings,
      overNum,
      ballInOver,
      batsman,
      bowler,
      outcome.runs,
      outcome.extras,
      outcome.extra_type,
      outcome.is_wicket,
      outcome.wicket_type,
      draft.commentary,
      createdAt
    )
    .run();

  const ball: BallRecord = { ...draft, id: nextSeq };
  inningsCache.set(matchId, { innings, maxSeq: nextSeq, balls: [...balls, ball] });
  const afterBall = buildScorecard(match, innings, [...balls, ball], { maxSeq: nextSeq, lastAt: createdAt });

  return {
    ball,
    scorecard: afterBall,
    overCompleted: !outcome.extra_type && ballInOver === BALLS_PER_OVER,
    matchReset,
    matchCompleted: false,
    activatedMatchId: null,
    inningsSummary,
    format: match.format,
    tournament: match.series !== null,
  };
}

export async function scoreOverPredictionsD1(
  db: Db,
  matchId: string,
  innings: number,
  overNum: number,
  /** Lower bound on seq so the over total reads a handful of rows instead of the whole match. */
  minSeq = 0
): Promise<{ actualRuns: number; actualBucket: Bucket; scoredCount: number }> {
  const sumRow = await db
    .prepare(
      `SELECT COALESCE(SUM(runs + extras), 0) AS totalRuns
       FROM balls
       WHERE match_id = ? AND seq > ? AND innings = ? AND over_num = ?`
    )
    .bind(matchId, minSeq, innings, overNum)
    .first<{ totalRuns: number }>();

  const actualRuns = sumRow?.totalRuns ?? 0;
  const formatRow = await db.prepare('SELECT format FROM matches WHERE id = ?').bind(matchId).first<{ format: string }>();
  const format: MatchFormat = isMatchFormat(formatRow?.format) ? formatRow.format : 'T20';
  const actualBucket = runsToBucket(actualRuns, format);

  const { results: pending } = await db
    .prepare(
      `SELECT id, bucket FROM predictions
       WHERE match_id = ? AND innings = ? AND over_num = ? AND points_awarded IS NULL`
    )
    .bind(matchId, innings, overNum)
    .all<{ id: number; bucket: Bucket }>();

  if (pending.length > 0) {
    await db.batch(
      pending.map((p) =>
        db
          .prepare('UPDATE predictions SET points_awarded = ? WHERE id = ?')
          .bind(calculatePredictionPoints(p.bucket, actualBucket, format), p.id)
      )
    );
  }

  return { actualRuns, actualBucket, scoredCount: pending.length };
}

export const ALL_PLAYER_NAMES: string[] = [...new Set(TEAMS.flatMap((t) => t.squad.map((p) => p.short)))];

export const TEAM_NAMES: Record<string, string> = Object.fromEntries(TEAMS.map((t) => [t.code, t.name]));

/**
 * match   – points in this match only.
 * overall – points across every match.
 * streak  – the user's longest run of consecutive scoring predictions (points > 0), across all matches.
 */
export type LeaderboardScope = 'match' | 'overall' | 'streak';

export interface LeaderboardRow {
  userId: number;
  name: string;
  points: number;
  predictionsCount: number;
  /** Only set for the streak scope: the longest run of scoring predictions. */
  streak?: number;
}

export async function leaderboardD1(
  db: Db,
  matchId: string,
  limit = 100,
  scope: LeaderboardScope = 'match'
): Promise<LeaderboardRow[]> {
  if (scope === 'streak') return streakLeaderboardD1(db, limit);

  const where = scope === 'match' ? 'WHERE p.match_id = ?' : 'WHERE ? IS NOT NULL';
  const { results } = await db
    .prepare(
      `SELECT u.id AS userId, u.name AS name, COALESCE(SUM(p.points_awarded), 0) AS points, COUNT(p.id) AS predictionsCount
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       ${where}
       GROUP BY u.id, u.name
       ORDER BY points DESC, predictionsCount ASC, u.id ASC
       LIMIT ?`
    )
    .bind(matchId, limit)
    .all<LeaderboardRow>();
  return results;
}

async function streakLeaderboardD1(db: Db, limit: number): Promise<LeaderboardRow[]> {
  // Only scored predictions count, in the order they were made; an unscored (pending) one does not break a streak.
  const { results } = await db
    .prepare(
      `SELECT p.user_id AS userId, u.name AS name, p.points_awarded AS pts
       FROM predictions p JOIN users u ON u.id = p.user_id
       WHERE p.points_awarded IS NOT NULL
       ORDER BY p.user_id ASC, p.id ASC`
    )
    .all<{ userId: number; name: string; pts: number }>();

  const byUser = new Map<number, LeaderboardRow & { run: number }>();
  for (const row of results) {
    let entry = byUser.get(row.userId);
    if (!entry) {
      entry = { userId: row.userId, name: row.name, points: 0, predictionsCount: 0, streak: 0, run: 0 };
      byUser.set(row.userId, entry);
    }
    entry.predictionsCount += 1;
    entry.points += row.pts;
    entry.run = row.pts > 0 ? entry.run + 1 : 0;
    entry.streak = Math.max(entry.streak ?? 0, entry.run);
  }
  return [...byUser.values()]
    .map(({ run: _run, ...rest }) => rest)
    .sort((a, b) => (b.streak ?? 0) - (a.streak ?? 0) || b.points - a.points || a.userId - b.userId)
    .slice(0, limit);
}
