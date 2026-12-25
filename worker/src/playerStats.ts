/**
 * Pure batting/bowling aggregation, shared by the Worker (scorecard, Ask, player stats) and the web
 * client (scorecard tabs) so both always agree. It must stay free of Cloudflare and DOM types.
 */

/** The delivery fields the aggregation needs; both the DB row and the client `Ball` satisfy it. */
interface DeliveryFacts {
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  extra_type: 'wide' | 'noball' | null;
  is_wicket: number;
  wicket_type: string | null;
}

export interface BatterCard {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
}

export interface BowlerCard {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

/** Formats a legal-ball count as cricket overs, e.g. 14 balls -> "2.2". */
export function oversFromLegal(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

/** Aggregates deliveries into per-batter and per-bowler scorecard rows. */
export function buildPlayerCards(balls: readonly DeliveryFacts[]): { batting: BatterCard[]; bowling: BowlerCard[] } {
  const batters = new Map<string, BatterCard>();
  const bowlers = new Map<string, BowlerCard>();
  const dismissed = new Set<string>();

  for (const ball of balls) {
    let batter = batters.get(ball.batsman);
    if (!batter) {
      batter = { name: ball.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false };
      batters.set(ball.batsman, batter);
    }
    // Wides are not faced by the batter; no-balls are faced and bat runs count.
    if (ball.extra_type !== 'wide') {
      batter.balls += 1;
      batter.runs += ball.runs;
      if (ball.runs === 4) batter.fours += 1;
      if (ball.runs === 6) batter.sixes += 1;
    }
    if (ball.is_wicket) dismissed.add(ball.batsman);

    let bowler = bowlers.get(ball.bowler);
    if (!bowler) {
      bowler = { name: ball.bowler, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0 };
      bowlers.set(ball.bowler, bowler);
    }
    bowler.runs += ball.runs + ball.extras;
    // A run out is not credited to the bowler.
    if (ball.is_wicket && ball.wicket_type !== 'run out') bowler.wickets += 1;
    if (!ball.extra_type) bowler.legalBalls += 1;
  }

  const batting = [...batters.values()].map((batter) => ({
    ...batter,
    out: dismissed.has(batter.name),
    strikeRate: batter.balls > 0 ? Number(((batter.runs / batter.balls) * 100).toFixed(1)) : 0,
  }));

  const bowling = [...bowlers.values()].map((bowler) => ({
    ...bowler,
    overs: oversFromLegal(bowler.legalBalls),
    economy: bowler.legalBalls > 0 ? Number((bowler.runs / (bowler.legalBalls / 6)).toFixed(2)) : 0,
  }));

  return { batting, bowling };
}

export interface InningsInsights {
  /** Share of legal deliveries that produced no runs of any kind, 0-100. */
  dotBallPct: number;
  /** Share of the innings total scored in fours and sixes, 0-100. */
  boundaryPct: number;
  fours: number;
  sixes: number;
  /** Highest-scoring over, or null before any ball. */
  bestOver: { overNum: number; runs: number } | null;
}

/** Summarises one innings: dot-ball %, boundary share, fours/sixes and the best over. */
export function buildInningsInsights(
  balls: ReadonlyArray<DeliveryFacts & { over_num: number }>
): InningsInsights {
  let legal = 0;
  let dots = 0;
  let total = 0;
  let boundaryRuns = 0;
  let fours = 0;
  let sixes = 0;
  const perOver = new Map<number, number>();

  for (const ball of balls) {
    const runs = ball.runs + ball.extras;
    total += runs;
    perOver.set(ball.over_num, (perOver.get(ball.over_num) ?? 0) + runs);
    if (!ball.extra_type) {
      legal += 1;
      if (runs === 0) dots += 1;
    }
    if (ball.extra_type !== 'wide') {
      if (ball.runs === 4) {
        fours += 1;
        boundaryRuns += 4;
      } else if (ball.runs === 6) {
        sixes += 1;
        boundaryRuns += 6;
      }
    }
  }

  let bestOver: InningsInsights['bestOver'] = null;
  for (const [overNum, runs] of perOver) {
    if (!bestOver || runs > bestOver.runs) bestOver = { overNum, runs };
  }

  return {
    dotBallPct: legal > 0 ? Math.round((dots / legal) * 100) : 0,
    boundaryPct: total > 0 ? Math.round((boundaryRuns / total) * 100) : 0,
    fours,
    sixes,
    bestOver,
  };
}
