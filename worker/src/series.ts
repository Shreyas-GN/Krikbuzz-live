import type { Db } from './db.js';
/**
 * Series points table. Win = 2 points, tie = 1, and net run rate (NRR) breaks ties.
 * Only completed matches count towards played/won/lost, but every ball counts towards NRR.
 */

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
}

const emptyStanding = (team: string): TeamStanding => ({
  team, played: 0, won: 0, lost: 0, tied: 0, points: 0,
  runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0, nrr: 0,
});

export async function buildSeries(db: Db) {
  const { results: matches } = await db.prepare(
    'SELECT id, title, team_a, team_b, status, current_innings, target FROM matches ORDER BY created_at DESC'
  ).all<{
    id: string;
    title: string;
    team_a: string;
    team_b: string;
    status: string;
    current_innings: number;
    target: number | null;
  }>();

  const { results: allBalls } = await db.prepare(
    'SELECT match_id, innings, runs, extras, extra_type, is_wicket FROM balls'
  ).all<{
    match_id: string;
    innings: number;
    runs: number;
    extras: number;
    extra_type: string | null;
    is_wicket: number;
  }>();

  const standingsMap = new Map<string, TeamStanding>();
  const ensureTeam = (team: string) => {
    let row = standingsMap.get(team);
    if (!row) {
      row = emptyStanding(team);
      standingsMap.set(team, row);
    }
    return row;
  };

  for (const m of matches) {
    const a = ensureTeam(m.team_a);
    const b = ensureTeam(m.team_b);

    const inn1 = allBalls.filter((x) => x.match_id === m.id && x.innings === 1);
    const inn2 = allBalls.filter((x) => x.match_id === m.id && x.innings === 2);

    const r1 = inn1.reduce((acc, x) => acc + x.runs + x.extras, 0);
    const b1 = inn1.filter((x) => !x.extra_type).length;
    const r2 = inn2.reduce((acc, x) => acc + x.runs + x.extras, 0);
    const b2 = inn2.filter((x) => !x.extra_type).length;

    a.runsFor += r1;
    a.ballsFor += b1;
    a.runsAgainst += r2;
    a.ballsAgainst += b2;

    b.runsFor += r2;
    b.ballsFor += b2;
    b.runsAgainst += r1;
    b.ballsAgainst += b1;

    if (m.status === 'completed') {
      a.played += 1;
      b.played += 1;
      const target = m.target ?? r1 + 1;
      if (r2 >= target) {
        b.won += 1;
        b.points += 2;
        a.lost += 1;
      } else if (r2 === target - 1) {
        a.tied += 1;
        b.tied += 1;
        a.points += 1;
        b.points += 1;
      } else {
        a.won += 1;
        a.points += 2;
        b.lost += 1;
      }
    }
  }

  const standings = Array.from(standingsMap.values())
    .map((s) => {
      const rrFor = s.ballsFor > 0 ? s.runsFor / (s.ballsFor / 6) : 0;
      const rrAgainst = s.ballsAgainst > 0 ? s.runsAgainst / (s.ballsAgainst / 6) : 0;
      return {
        ...s,
        nrr: Number((rrFor - rrAgainst).toFixed(2)),
      };
    })
    .sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won);

  return {
    seriesName: 'Krikbuzz T20 International Series',
    standings,
    matchesCount: matches.length,
  };
}
