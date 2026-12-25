/**
 * News stories and archive entries derived from stored matches and balls. Nothing here is invented:
 * every headline is a deterministic sentence built from recorded runs, wickets and players, so it
 * always agrees with the scorecard.
 */
import { buildPlayerCards } from '../../../shared/playerStats.js';
import type { BallRecord } from './matchLogic.js';

export interface NewsMatch {
  id: string;
  team_a: string;
  team_b: string;
  status: string;
  target: number | null;
  scorecard: { runs: number; wickets: number; overs: string; innings: number };
}

export type NewsKind = 'result' | 'performance' | 'live';

export interface NewsStory {
  id: string;
  kind: NewsKind;
  headline: string;
  body: string;
  matchId: string;
  /** Time of the match's latest ball, used to order stories. */
  at: string;
}

export interface ArchiveEntry {
  matchId: string;
  teamA: string;
  teamB: string;
  result: string;
  scoreA: string;
  scoreB: string;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number } | null;
  at: string;
}

const WICKETS_IN_SIDE = 10;
/** A batter's innings or a bowler's spell only makes the news past these thresholds. */
const NEWS_MIN_RUNS = 25;
const NEWS_MIN_WICKETS = 3;

interface InningsTotals {
  runs: number;
  wickets: number;
}

function totals(balls: BallRecord[], innings: number): InningsTotals {
  const rows = balls.filter((b) => b.innings === innings);
  return {
    runs: rows.reduce((sum, b) => sum + b.runs + b.extras, 0),
    wickets: rows.reduce((sum, b) => sum + b.is_wicket, 0),
  };
}

/**
 * Winner and margin of a completed match. Team A bats first. A chase that reaches the target wins
 * by the wickets in hand; otherwise the side batting first wins by runs; target - 1 is a tie.
 */
export function describeResult(
  m: Pick<NewsMatch, 'team_a' | 'team_b' | 'target'>,
  balls: BallRecord[]
): { text: string; scoreA: string; scoreB: string } {
  const first = totals(balls, 1);
  const second = totals(balls, 2);
  const target = m.target ?? first.runs + 1;
  const scoreA = `${first.runs}/${first.wickets}`;
  const scoreB = `${second.runs}/${second.wickets}`;

  if (second.runs >= target) {
    // Same floor as the simulator: a successful chase always leaves at least one wicket in hand.
    const left = Math.max(WICKETS_IN_SIDE - second.wickets, 1);
    return { text: `${m.team_b} beat ${m.team_a} by ${left} ${left === 1 ? 'wicket' : 'wickets'}`, scoreA, scoreB };
  }
  if (second.runs === target - 1) {
    return { text: `${m.team_a} and ${m.team_b} tied`, scoreA, scoreB };
  }
  const margin = target - 1 - second.runs;
  return { text: `${m.team_a} beat ${m.team_b} by ${margin} ${margin === 1 ? 'run' : 'runs'}`, scoreA, scoreB };
}

const latestAt = (balls: BallRecord[]): string =>
  balls.reduce((latest, b) => (b.created_at > latest ? b.created_at : latest), '');

function groupByMatch(balls: BallRecord[]): Map<string, BallRecord[]> {
  const map = new Map<string, BallRecord[]>();
  for (const b of balls) {
    const list = map.get(b.match_id);
    if (list) list.push(b);
    else map.set(b.match_id, [b]);
  }
  return map;
}

/** Newest first, at most `limit` stories. */
export function buildNews(matches: NewsMatch[], allBalls: BallRecord[], limit = 30): NewsStory[] {
  const byMatch = groupByMatch(allBalls);
  const stories: NewsStory[] = [];

  for (const m of matches) {
    const balls = byMatch.get(m.id) ?? [];
    if (balls.length === 0) continue;
    const at = latestAt(balls);

    if (m.status === 'completed') {
      const { text, scoreA, scoreB } = describeResult(m, balls);
      stories.push({
        id: `${m.id}:result`,
        kind: 'result',
        headline: text,
        body: `${m.team_a} ${scoreA}, ${m.team_b} ${scoreB}.`,
        matchId: m.id,
        at,
      });
    } else if (m.status !== 'upcoming') {
      stories.push({
        id: `${m.id}:live`,
        kind: 'live',
        headline: `${m.scorecard.innings === 2 ? m.team_b : m.team_a} ${m.scorecard.runs}/${m.scorecard.wickets} after ${m.scorecard.overs} overs`,
        body: `${m.team_a} v ${m.team_b} is in progress.`,
        matchId: m.id,
        at,
      });
    }

    const { batting, bowling } = buildPlayerCards(balls);
    const topBat = [...batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    if (topBat && topBat.runs >= NEWS_MIN_RUNS) {
      stories.push({
        id: `${m.id}:bat`,
        kind: 'performance',
        headline: `${topBat.name} makes ${topBat.runs} off ${topBat.balls}`,
        body: `${topBat.fours} fours and ${topBat.sixes} sixes, strike rate ${topBat.strikeRate.toFixed(1)}.`,
        matchId: m.id,
        at,
      });
    }
    const topBowl = [...bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    if (topBowl && topBowl.wickets >= NEWS_MIN_WICKETS) {
      stories.push({
        id: `${m.id}:bowl`,
        kind: 'performance',
        headline: `${topBowl.name} takes ${topBowl.wickets} for ${topBowl.runs}`,
        body: `${topBowl.overs} overs, economy ${topBowl.economy.toFixed(2)}.`,
        matchId: m.id,
        at,
      });
    }
  }

  return stories.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, limit);
}

/** One archive row per completed match, newest first. */
export function buildArchive(matches: NewsMatch[], allBalls: BallRecord[]): ArchiveEntry[] {
  const byMatch = groupByMatch(allBalls);
  const entries: ArchiveEntry[] = [];
  for (const m of matches) {
    if (m.status !== 'completed') continue;
    const balls = byMatch.get(m.id) ?? [];
    if (balls.length === 0) continue;
    const { text, scoreA, scoreB } = describeResult(m, balls);
    const { batting, bowling } = buildPlayerCards(balls);
    const bat = [...batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    const bowl = [...bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    entries.push({
      matchId: m.id,
      teamA: m.team_a,
      teamB: m.team_b,
      result: text,
      scoreA,
      scoreB,
      topBatter: bat ? { name: bat.name, runs: bat.runs, balls: bat.balls } : null,
      topBowler: bowl && bowl.wickets > 0 ? { name: bowl.name, wickets: bowl.wickets, runs: bowl.runs } : null,
      at: latestAt(balls),
    });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at) || a.matchId.localeCompare(b.matchId));
}
