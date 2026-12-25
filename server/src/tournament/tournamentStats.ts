/**
 * Tournament statistics derived from the recorded deliveries: per-player batting and bowling lines,
 * recent form and competition leaders. Uses the same aggregation as the scorecard (buildPlayerCards),
 * so every screen agrees. Completed matches never change, so their per-match lines are computed once.
 */
import type { Db } from '../core/db.js';
import { buildPlayerCards, oversFromLegal } from '../../../shared/playerStats.js';

interface MatchHeader {
  id: string;
  team_a: string;
  team_b: string;
  series: string;
  format: string;
  status: string;
}

interface DeliveryRow {
  match_id: string;
  innings: number;
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  extra_type: 'wide' | 'noball' | null;
  is_wicket: number;
  wicket_type: string | null;
}

/** One player's contribution to one innings of one match. */
export interface InningsLine {
  matchId: string;
  series: string;
  format: string;
  team: string;
  opponent: string;
  player: string;
  bat: { runs: number; balls: number; fours: number; sixes: number; out: boolean } | null;
  bowl: { legalBalls: number; runs: number; wickets: number } | null;
}

export interface BattingTotals {
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  notOuts: number;
  highScore: string;
  fifties: number;
  hundreds: number;
  average: number | null;
  strikeRate: number;
}

export interface BowlingTotals {
  innings: number;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  best: string;
  economy: number;
  average: number | null;
}

export interface PlayerForm {
  matchId: string;
  opponent: string;
  format: string;
  bat: string | null;
  bowl: string | null;
}

const completedCache = new Map<string, InningsLine[]>();

function linesForMatch(m: MatchHeader, balls: DeliveryRow[]): InningsLine[] {
  const lines: InningsLine[] = [];
  for (const innings of [1, 2]) {
    const inn = balls.filter((b) => b.innings === innings);
    if (inn.length === 0) continue;
    const team = innings === 1 ? m.team_a : m.team_b;
    const opponent = innings === 1 ? m.team_b : m.team_a;
    const { batting, bowling } = buildPlayerCards(inn);
    for (const b of batting) {
      lines.push({
        matchId: m.id, series: m.series, format: m.format, team, opponent, player: b.name,
        bat: { runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, out: b.out },
        bowl: null,
      });
    }
    for (const w of bowling) {
      lines.push({
        matchId: m.id, series: m.series, format: m.format, team: opponent, opponent: team, player: w.name,
        bat: null,
        bowl: { legalBalls: w.legalBalls, runs: w.runs, wickets: w.wickets },
      });
    }
  }
  return lines;
}

/** Every innings line in the tournament (optionally one competition), oldest match first. */
export async function loadInningsLines(db: Db, series?: string): Promise<InningsLine[]> {
  const { results: headers } = await db
    .prepare(
      `SELECT id, team_a, team_b, series, format, status FROM matches
       WHERE series IS NOT NULL AND status != 'upcoming' ${series ? 'AND series = ?' : ''} ORDER BY rowid ASC`
    )
    .bind(...(series ? [series] : []))
    .all<MatchHeader>();

  const toLoad = headers.filter((h) => h.status !== 'completed' || !completedCache.has(h.id));
  const byMatch = new Map<string, DeliveryRow[]>();
  const loadIds = toLoad.map((h) => h.id);
  for (let i = 0; i < loadIds.length; i += 50) {
    const ids = loadIds.slice(i, i + 50);
    const { results } = await db
      .prepare(
        `SELECT match_id, innings, batsman, bowler, runs, extras, extra_type, is_wicket, wicket_type
         FROM balls WHERE match_id IN (${ids.map(() => '?').join(',')}) ORDER BY match_id, seq`
      )
      .bind(...ids)
      .all<DeliveryRow>();
    for (const row of results) {
      const list = byMatch.get(row.match_id);
      if (list) list.push(row);
      else byMatch.set(row.match_id, [row]);
    }
  }

  const out: InningsLine[] = [];
  for (const h of headers) {
    let lines = h.status === 'completed' ? completedCache.get(h.id) : undefined;
    if (!lines) {
      lines = linesForMatch(h, byMatch.get(h.id) ?? []);
      if (h.status === 'completed') completedCache.set(h.id, lines);
    }
    out.push(...lines);
  }
  return out;
}

export function battingTotals(lines: InningsLine[]): BattingTotals {
  const inns = lines.filter((l) => l.bat && (l.bat.balls > 0 || l.bat.out));
  let runs = 0, balls = 0, fours = 0, sixes = 0, notOuts = 0, fifties = 0, hundreds = 0;
  let high: { runs: number; out: boolean } | null = null;
  for (const l of inns) {
    const b = l.bat!;
    runs += b.runs; balls += b.balls; fours += b.fours; sixes += b.sixes;
    if (!b.out) notOuts += 1;
    if (b.runs >= 100) hundreds += 1;
    else if (b.runs >= 50) fifties += 1;
    if (!high || b.runs > high.runs) high = { runs: b.runs, out: b.out };
  }
  const dismissals = inns.length - notOuts;
  return {
    innings: inns.length,
    runs, balls, fours, sixes, notOuts, fifties, hundreds,
    highScore: high ? `${high.runs}${high.out ? '' : '*'}` : '-',
    average: dismissals > 0 ? Number((runs / dismissals).toFixed(1)) : null,
    strikeRate: balls > 0 ? Number(((runs / balls) * 100).toFixed(1)) : 0,
  };
}

export function bowlingTotals(lines: InningsLine[]): BowlingTotals {
  const spells = lines.filter((l) => l.bowl && l.bowl.legalBalls > 0);
  let legalBalls = 0, runs = 0, wickets = 0;
  let best: { w: number; r: number } | null = null;
  for (const l of spells) {
    const b = l.bowl!;
    legalBalls += b.legalBalls; runs += b.runs; wickets += b.wickets;
    if (!best || b.wickets > best.w || (b.wickets === best.w && b.runs < best.r)) best = { w: b.wickets, r: b.runs };
  }
  return {
    innings: spells.length,
    legalBalls,
    overs: oversFromLegal(legalBalls),
    runs, wickets,
    best: best ? `${best.w}/${best.r}` : '-',
    economy: legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0,
    average: wickets > 0 ? Number((runs / wickets).toFixed(1)) : null,
  };
}

/** Lines for one player of one team, newest match last. */
export const linesFor = (lines: InningsLine[], team: string, player: string): InningsLine[] =>
  lines.filter((l) => l.team === team && l.player === player);

/** Last `limit` matches of a player, newest first, one entry per match. */
export function recentForm(playerLines: InningsLine[], limit = 6): PlayerForm[] {
  const byMatch = new Map<string, PlayerForm>();
  for (const l of playerLines) {
    const entry = byMatch.get(l.matchId) ?? { matchId: l.matchId, opponent: l.opponent, format: l.format, bat: null, bowl: null };
    if (l.bat && (l.bat.balls > 0 || l.bat.out)) entry.bat = `${l.bat.runs}${l.bat.out ? '' : '*'} (${l.bat.balls})`;
    if (l.bowl && l.bowl.legalBalls > 0) entry.bowl = `${l.bowl.wickets}/${l.bowl.runs} (${oversFromLegal(l.bowl.legalBalls)})`;
    byMatch.set(l.matchId, entry);
  }
  return [...byMatch.values()].filter((e) => e.bat || e.bowl).reverse().slice(0, limit);
}

export interface Leader {
  team: string;
  player: string;
  value: number;
  detail: string;
}

/** Top run-scorers and wicket-takers across the given lines. */
export function leaders(lines: InningsLine[], limit = 10): { batters: Array<Leader & BattingTotals>; bowlers: Array<Leader & BowlingTotals> } {
  const keys = new Map<string, InningsLine[]>();
  for (const l of lines) {
    const k = `${l.team}|${l.player}`;
    const list = keys.get(k);
    if (list) list.push(l);
    else keys.set(k, [l]);
  }
  const batters: Array<Leader & BattingTotals> = [];
  const bowlers: Array<Leader & BowlingTotals> = [];
  for (const [k, list] of keys) {
    const [team, player] = k.split('|');
    const bat = battingTotals(list);
    if (bat.innings > 0) batters.push({ team, player, value: bat.runs, detail: `${bat.innings} inns, HS ${bat.highScore}`, ...bat });
    const bowl = bowlingTotals(list);
    if (bowl.innings > 0) bowlers.push({ team, player, value: bowl.wickets, detail: `${bowl.overs} ov, best ${bowl.best}`, ...bowl });
  }
  batters.sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);
  bowlers.sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  return { batters: batters.slice(0, limit), bowlers: bowlers.slice(0, limit) };
}
