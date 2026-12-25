import type { Db } from '../core/db.js';
import { competitionById } from './tournament.js';
/**
 * Competition points table. Win = 2 points, tie = 1, and net run rate (NRR) breaks ties.
 * Only completed matches count. As in the real rules, an innings in which the side was bowled out is
 * charged the full quota of overs when working out its run rate.
 */

const BALLS_PER_OVER = 6;
const WICKETS_PER_SIDE = 10;
const FORM_LENGTH = 5;

export type FormResult = 'W' | 'L' | 'T';

interface TeamStanding {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
  nrr: number;
  form: FormResult[];
}

const emptyStanding = (team: string): TeamStanding => ({
  team, played: 0, won: 0, lost: 0, tied: 0, points: 0,
  runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0, nrr: 0, form: [],
});

interface MatchRow {
  id: string;
  team_a: string;
  team_b: string;
  target: number | null;
  overs: number;
}

interface InningsAgg {
  match_id: string;
  innings: number;
  runs: number;
  legal: number;
  wickets: number;
}

export async function buildSeries(db: Db, competition?: string) {
  const { results: matches } = await db
    .prepare(
      `SELECT id, team_a, team_b, target, overs FROM matches
       WHERE status = 'completed' ${competition ? 'AND series = ?' : ''} ORDER BY rowid ASC`
    )
    .bind(...(competition ? [competition] : []))
    .all<MatchRow>();

  const { results: aggs } = await db
    .prepare(
      `SELECT b.match_id AS match_id, b.innings AS innings,
              SUM(b.runs + b.extras) AS runs,
              SUM(CASE WHEN b.extra_type IS NULL THEN 1 ELSE 0 END) AS legal,
              SUM(b.is_wicket) AS wickets
       FROM balls b JOIN matches m ON m.id = b.match_id
       WHERE m.status = 'completed' ${competition ? 'AND m.series = ?' : ''}
       GROUP BY b.match_id, b.innings`
    )
    .bind(...(competition ? [competition] : []))
    .all<InningsAgg>();
  const inningsOf = new Map(aggs.map((a) => [`${a.match_id}:${a.innings}`, a]));

  const standingsMap = new Map<string, TeamStanding>();
  const ensureTeam = (team: string) => {
    let row = standingsMap.get(team);
    if (!row) {
      row = emptyStanding(team);
      standingsMap.set(team, row);
    }
    return row;
  };

  // Balls charged for run-rate: the full quota when the side was bowled out.
  const chargedBalls = (agg: InningsAgg | undefined, overs: number) =>
    !agg ? 0 : agg.wickets >= WICKETS_PER_SIDE ? overs * BALLS_PER_OVER : agg.legal;

  for (const m of matches) {
    const a = ensureTeam(m.team_a);
    const b = ensureTeam(m.team_b);
    const inn1 = inningsOf.get(`${m.id}:1`);
    const inn2 = inningsOf.get(`${m.id}:2`);
    const r1 = inn1?.runs ?? 0;
    const r2 = inn2?.runs ?? 0;
    const b1 = chargedBalls(inn1, m.overs);
    const b2 = chargedBalls(inn2, m.overs);

    a.runsFor += r1; a.ballsFor += b1; a.runsAgainst += r2; a.ballsAgainst += b2;
    b.runsFor += r2; b.ballsFor += b2; b.runsAgainst += r1; b.ballsAgainst += b1;

    a.played += 1;
    b.played += 1;
    const target = m.target ?? r1 + 1;
    if (r2 >= target) {
      b.won += 1; b.points += 2; a.lost += 1;
      b.form.push('W'); a.form.push('L');
    } else if (r2 === target - 1) {
      a.tied += 1; b.tied += 1; a.points += 1; b.points += 1;
      a.form.push('T'); b.form.push('T');
    } else {
      a.won += 1; a.points += 2; b.lost += 1;
      a.form.push('W'); b.form.push('L');
    }
  }

  const standings = Array.from(standingsMap.values())
    .map((s) => {
      const rrFor = s.ballsFor > 0 ? s.runsFor / (s.ballsFor / BALLS_PER_OVER) : 0;
      const rrAgainst = s.ballsAgainst > 0 ? s.runsAgainst / (s.ballsAgainst / BALLS_PER_OVER) : 0;
      return { ...s, nrr: Number((rrFor - rrAgainst).toFixed(2)), form: s.form.slice(-FORM_LENGTH) };
    })
    .sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won);

  const comp = competition ? competitionById(competition) : undefined;
  return {
    seriesName: comp?.name ?? 'Krikbuzz T20 International Series',
    competition: comp ? { id: comp.id, name: comp.name, format: comp.format, gender: comp.gender } : null,
    standings,
    matchesCount: matches.length,
  };
}
