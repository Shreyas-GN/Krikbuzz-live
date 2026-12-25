import { describe, it, expect } from 'vitest';
import { createTestD1 } from './helpers/testdb.js';
import { emitNextBallD1, simulateMatch, type MatchRow } from '../src/match/matchLogic.js';
import { fallbackBallCommentary } from '../src/integrations/ai.js';
import { COMPETITIONS, extendFixtures, fixturesForLeg, resolveLiveMatch, seedTournament } from '../src/tournament/tournament.js';
import { TEAMS, attackOf, playingXI } from '../src/tournament/squads.js';
import { oversFor } from '../src/match/formats.js';

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const row = (format: 'T20' | 'ODI', gender: 'men' | 'women', a: string, b: string): MatchRow => ({
  id: 'sim',
  current_innings: 1,
  status: 'live',
  team_a: a,
  team_b: b,
  target: null,
  seq_floor: 0,
  overs: oversFor(format),
  format,
  gender,
  series: 'test',
});

describe('squads', () => {
  it('every team has 15 players, a unique scoreboard name each, one captain and a five-bowler attack', () => {
    for (const team of TEAMS) {
      expect(team.squad).toHaveLength(15);
      expect(new Set(team.squad.map((p) => p.short)).size).toBe(15);
      expect(team.squad.filter((p) => p.captain)).toHaveLength(1);
      expect(playingXI(team)).toHaveLength(11);
      expect(attackOf(team)).toHaveLength(5);
      expect(playingXI(team).some((p) => p.keeper)).toBe(true);
    }
  });
});

describe('fixture calendar', () => {
  it('is a full round robin per competition with no team playing itself', () => {
    const fixtures = fixturesForLeg(0);
    for (const c of COMPETITIONS) {
      const mine = fixtures.filter((f) => f.competition.id === c.id);
      expect(mine).toHaveLength((c.teams.length * (c.teams.length - 1)) / 2);
      const pairs = new Set(mine.map((f) => [f.teamA, f.teamB].sort().join('-')));
      expect(pairs.size).toBe(mine.length);
      expect(mine.every((f) => f.teamA !== f.teamB)).toBe(true);
    }
  });
});

describe('format realism', () => {
  const average = (format: 'T20' | 'ODI', gender: 'men' | 'women', a: string, b: string) => {
    const rand = mulberry32(7);
    let total = 0;
    let innings = 0;
    let wickets = 0;
    for (let i = 0; i < 60; i += 1) {
      const played = simulateMatch(row(format, gender, a, b), () => null, rand);
      for (const n of [1, 2]) {
        const balls = played.balls.filter((x) => x.innings === n);
        total += balls.reduce((s, x) => s + x.runs + x.extras, 0);
        wickets += balls.filter((x) => x.is_wicket).length;
        innings += 1;
      }
    }
    return { avgScore: total / innings, avgWickets: wickets / innings };
  };

  it('men T20 scores about 160 for 6, men ODI about 270', () => {
    const t20 = average('T20', 'men', 'IND', 'AUS');
    const odi = average('ODI', 'men', 'IND', 'AUS');
    expect(t20.avgScore).toBeGreaterThan(140);
    expect(t20.avgScore).toBeLessThan(185);
    expect(odi.avgScore).toBeGreaterThan(235);
    expect(odi.avgScore).toBeLessThan(310);
    expect(odi.avgWickets).toBeGreaterThan(6);
  });

  it("women's scores sit below men's in the same format", () => {
    const men = average('T20', 'men', 'IND', 'AUS');
    const women = average('T20', 'women', 'INDW', 'AUSW');
    expect(women.avgScore).toBeLessThan(men.avgScore);
    expect(women.avgScore).toBeGreaterThan(100);
  });

  it('a simulated match is internally consistent', () => {
    const played = simulateMatch(row('T20', 'men', 'IND', 'AUS'), fallbackBallCommentary, mulberry32(3));
    const seqs = played.balls.map((b) => b.seq);
    expect(seqs).toEqual([...seqs].sort((x, y) => x - y));
    expect(new Set(seqs).size).toBe(seqs.length);
    const legal1 = played.balls.filter((b) => b.innings === 1 && !b.extra_type).length;
    expect(legal1).toBeLessThanOrEqual(120);
    expect(played.resultText).toMatch(/won by|Tied/);
    expect(played.balls.every((b) => b.commentary)).toBe(true);
  });
});

describe('seeded tournament', () => {
  it('starts with results, exactly one live match, and the rest upcoming', async () => {
    const db = await createTestD1();
    await seedTournament(db, () => null, new Date(), mulberry32(11));
    const { results } = await db.prepare('SELECT status, COUNT(*) AS n FROM matches WHERE series IS NOT NULL GROUP BY status').all<{ status: string; n: number }>();
    const by = Object.fromEntries(results.map((r) => [r.status, r.n]));
    expect(by.live).toBe(1);
    expect(by.completed).toBe(16);
    expect(by.upcoming).toBe(33);
    expect(await resolveLiveMatch(db)).toBeTruthy();

    const done = await db.prepare("SELECT result_text, score_a, score_b, scheduled_at FROM matches WHERE status = 'completed' AND series IS NOT NULL LIMIT 1").first<Record<string, string>>();
    expect(done?.result_text).toMatch(/won by|Tied/);
    expect(done?.score_a).toMatch(/^\d+\/\d+ \(/);
    expect(done?.scheduled_at).toBeTruthy();
  }, 30_000);

  it('seeding twice changes nothing', async () => {
    const db = await createTestD1();
    await seedTournament(db, () => null, new Date(), mulberry32(11));
    const before = await db.prepare('SELECT COUNT(*) AS n FROM balls').first<{ n: number }>();
    await seedTournament(db, () => null, new Date(), mulberry32(12));
    const after = await db.prepare('SELECT COUNT(*) AS n FROM balls').first<{ n: number }>();
    expect(after?.n).toBe(before?.n);
  }, 30_000);

  it('plays the live match to the end, completes it once and hands over to exactly one next match', async () => {
    const db = await createTestD1();
    await seedTournament(db, () => null, new Date(), mulberry32(5));
    const liveId = (await resolveLiveMatch(db)) as string;
    let activated: string | null = null;
    for (let i = 0; i < 2000 && !activated; i += 1) {
      const r = await emitNextBallD1(db, liveId, () => null, { onNoUpcoming: extendFixtures });
      if (r.matchCompleted) activated = r.activatedMatchId;
    }
    expect(activated).toBeTruthy();
    expect(activated).not.toBe(liveId);
    const live = await db.prepare("SELECT COUNT(*) AS n FROM matches WHERE series IS NOT NULL AND status = 'live'").first<{ n: number }>();
    expect(live?.n).toBe(1);
    const finished = await db.prepare('SELECT status, result_text FROM matches WHERE id = ?').bind(liveId).first<{ status: string; result_text: string }>();
    expect(finished?.status).toBe('completed');
    expect(finished?.result_text).toBeTruthy();

    // A finished tournament match never replays.
    const again = await emitNextBallD1(db, liveId, () => null);
    expect(again.ball).toBeNull();
    expect(again.matchReset).toBe(false);
  }, 60_000);

  it('adds a new leg of fixtures when the calendar runs dry', async () => {
    const db = await createTestD1();
    await seedTournament(db, () => null, new Date(), mulberry32(2));
    await db.prepare("UPDATE matches SET status = 'completed' WHERE status IN ('upcoming', 'live') AND series IS NOT NULL").run();
    await extendFixtures(db);
    const upcoming = await db.prepare("SELECT COUNT(*) AS n FROM matches WHERE status = 'upcoming'").first<{ n: number }>();
    expect(upcoming?.n).toBe(50);
    const ids = await db.prepare('SELECT COUNT(DISTINCT id) AS n, COUNT(*) AS total FROM matches').first<{ n: number; total: number }>();
    expect(ids?.n).toBe(ids?.total);
  }, 30_000);
});
