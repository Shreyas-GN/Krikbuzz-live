import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/index.js';
import type { AppEnv } from '../src/core/auth.js';
import { createTestD1 } from './helpers/testdb.js';
import { seedTournament } from '../src/tournament/tournament.js';
import { fallbackBallCommentary } from '../src/integrations/ai.js';

let env: AppEnv;
const get = (path: string) => Promise.resolve(app.fetch(new Request(`http://test${path}`), env));
const json = async <T = Record<string, any>>(path: string) => (await (await get(path)).json()) as T;

beforeAll(async () => {
  const DB = await createTestD1();
  await seedTournament(DB, fallbackBallCommentary);
  env = { DB, JWT_SECRET: 'test-secret-with-at-least-16-chars', ROOMS: { get: () => ({ stats: () => ({ connectedClients: 0 }) }) } } as unknown as AppEnv;
}, 30_000);

describe('tournament API', () => {
  it('lists competitions and teams', async () => {
    const { competitions } = await json('/api/competitions');
    expect(competitions.map((c: { id: string }) => c.id)).toEqual(['m-t20', 'w-t20', 'm-odi', 'w-odi']);
    const { teams } = await json('/api/teams');
    expect(teams).toHaveLength(11);
    expect(teams.filter((t: { gender: string }) => t.gender === 'women')).toHaveLength(5);
  });

  it('serves matches with format, length, result and a single live fixture; list entries are light', async () => {
    const { matches } = await json('/api/matches');
    const tournament = matches.filter((m: { series: string | null }) => m.series);
    expect(tournament).toHaveLength(50);
    expect(tournament.filter((m: { status: string }) => m.status === 'live')).toHaveLength(1);
    const done = tournament.find((m: { status: string }) => m.status === 'completed');
    expect(done.result_text).toMatch(/won by|Tied/);
    expect([20, 50]).toContain(done.overs);
    expect(done.scorecard.battingCard).toEqual([]);
    const live = tournament.find((m: { status: string }) => m.status === 'live');
    expect(live.scorecard.legalBalls).toBe(0);
  });

  it('returns a full scorecard for a single match', async () => {
    const { matches } = await json('/api/matches');
    const done = matches.find((m: { status: string; series: string | null }) => m.status === 'completed' && m.series);
    const { match } = await json(`/api/matches/${done.id}`);
    expect(match.scorecard.battingCard.length).toBeGreaterThan(0);
  });

  it('builds a points table per competition from completed matches only', async () => {
    const table = await json('/api/series?competition=m-t20');
    expect(table.competition.id).toBe('m-t20');
    const played = table.standings.reduce((n: number, s: { played: number }) => n + s.played, 0);
    expect(played).toBe(table.matchesCount * 2);
    for (const s of table.standings) expect(s.points).toBe(s.won * 2 + s.tied);
    const sorted = [...table.standings].sort((a: any, b: any) => b.points - a.points || b.nrr - a.nrr);
    expect(table.standings.map((s: any) => s.team)).toEqual(sorted.map((s: any) => s.team));
    expect((await get('/api/series?competition=nope')).status).toBe(404);
  });

  it('serves a squad with tournament numbers, results and standing', async () => {
    const data = await json('/api/teams/IND');
    expect(data.squad).toHaveLength(15);
    expect(data.squad.filter((p: { inXI: boolean }) => p.inXI)).toHaveLength(11);
    expect(data.squad.filter((p: { captain: boolean }) => p.captain)).toHaveLength(1);
    expect(data.standings.length).toBeGreaterThan(0);
    const totalRuns = data.squad.reduce((n: number, p: any) => n + p.batting.runs, 0);
    expect(totalRuns).toBeGreaterThan(0);
    expect((await get('/api/teams/XYZ')).status).toBe(404);
  });

  it('serves a player page whose format lines add up to the overall line', async () => {
    const team = await json('/api/teams/IND');
    const star = [...team.squad].sort((a: any, b: any) => b.batting.runs - a.batting.runs)[0];
    const data = await json(`/api/teams/IND/players/${star.slug}`);
    expect(data.player.name).toBe(star.name);
    const sum = data.formats.T20.batting.runs + data.formats.ODI.batting.runs;
    expect(sum).toBe(data.overall.batting.runs);
    expect(data.overall.batting.runs).toBe(star.batting.runs);
    expect((await get('/api/teams/IND/players/nobody')).status).toBe(404);
  });

  it('ranks competition leaders by runs and wickets', async () => {
    const data = await json('/api/players?competition=m-odi');
    const runs = data.topBatters.map((b: { runs: number }) => b.runs);
    expect(runs).toEqual([...runs].sort((a: number, b: number) => b - a));
    const wkts = data.topBowlers.map((b: { wickets: number }) => b.wickets);
    expect(wkts).toEqual([...wkts].sort((a: number, b: number) => b - a));
    // Every leader links to a player page.
    const top = data.topBatters[0];
    expect(top.slug).toBeTruthy();
    expect((await get(`/api/teams/${top.team}/players/${top.slug}`)).status).toBe(200);
  });
});
