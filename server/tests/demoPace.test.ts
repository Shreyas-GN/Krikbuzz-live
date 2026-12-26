import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { fallbackBallCommentary } from '../src/integrations/ai.js';
import { emitNextBallD1 } from '../src/match/matchLogic.js';
import { DEMO_BALL_INTERVAL_MS, DEMO_MATCH_ID } from '../src/match/formats.js';
import { deliveryDelayMs, Registry } from '../src/match/rooms.js';
import { demoteStrayLiveMatches, ensureDemoMatch, resolveLiveMatch, seedTournament } from '../src/tournament/tournament.js';
import { createTestD1 } from './helpers/testdb.js';

/** The demo match bowls a ball every 6 s; the observed gap may exceed that by database write latency. */
const DEMO_MAX_GAP_MS = 8_000;

class FakeSocket extends EventEmitter {
  OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  arrivals: { seq: number; at: number }[] = [];
  resets = 0;
  send(payload: string) {
    const msg = JSON.parse(payload) as { type: string; seq?: number };
    if (msg.type === 'match_reset') this.resets += 1;
    if (msg.type === 'ball' && typeof msg.seq === 'number') this.arrivals.push({ seq: msg.seq, at: Date.now() });
  }
  ping() {}
  close() {
    this.readyState = 3;
  }
  terminate() {
    this.readyState = 3;
  }
  asWs() {
    return this as unknown as WebSocket;
  }
}

describe('demo match pace', () => {
  it('is paced at 6 s regardless of BALL_INTERVAL_MS, faster than tournament matches', () => {
    expect(DEMO_BALL_INTERVAL_MS).toBe(6_000);
    expect(deliveryDelayMs(DEMO_MATCH_ID, 'T20')).toBe(DEMO_BALL_INTERVAL_MS);
    expect(deliveryDelayMs('some-tournament-match', 'T20')).toBeGreaterThan(DEMO_BALL_INTERVAL_MS);
  });

  it('keeps a demo match after the tournament retires legacy fixtures, and recreates a missing one', async () => {
    const db = await createTestD1();
    await seedTournament(db, fallbackBallCommentary);
    const kept = await db.prepare('SELECT id, status FROM matches WHERE id = ?').bind(DEMO_MATCH_ID).first<{ id: string; status: string }>();
    expect(kept?.status).toBe('live');

    await db.prepare('DELETE FROM balls WHERE match_id = ?').bind(DEMO_MATCH_ID).run();
    await db.prepare('DELETE FROM matches WHERE id = ?').bind(DEMO_MATCH_ID).run();
    await ensureDemoMatch(db);
    await ensureDemoMatch(db); // idempotent
    const count = await db.prepare('SELECT COUNT(*) AS n FROM matches WHERE id = ?').bind(DEMO_MATCH_ID).first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it('delivers a ball to a connected fan every 6 s, with consecutive seq numbers', async () => {
    const db = await createTestD1();
    await seedTournament(db, fallbackBallCommentary);
    const registry = new Registry(db, {}, [DEMO_MATCH_ID]);
    const fan = new FakeSocket();
    await registry.get(DEMO_MATCH_ID).attach(fan.asWs(), 0);
    registry.start();
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    registry.stop();

    expect(fan.arrivals.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < fan.arrivals.length; i += 1) {
      expect(fan.arrivals[i].seq).toBe(fan.arrivals[i - 1].seq + 1);
      expect(fan.arrivals[i].at - fan.arrivals[i - 1].at).toBeLessThan(DEMO_MAX_GAP_MS);
    }
  }, 40_000);

  it('keeps the pace across the end of a match and the restart of the loop', async () => {
    const db = await createTestD1();
    await seedTournament(db, fallbackBallCommentary);
    // Bowl to the very end of the demo's second innings, so the registry meets the finish and the replay.
    let lastSeq = 0;
    for (let i = 0; i < 300; i += 1) {
      const r = await emitNextBallD1(db, DEMO_MATCH_ID, fallbackBallCommentary);
      if (r.ball) lastSeq = r.ball.seq;
      const target = (await db.prepare('SELECT target FROM matches WHERE id = ?').bind(DEMO_MATCH_ID).first<{ target: number | null }>())?.target;
      const sc = r.scorecard;
      const over = sc.innings === 2 && (sc.legalBalls >= 30 || sc.wickets >= 10 || (target !== null && sc.runs >= (target ?? 0)));
      if (over) break;
    }
    const registry = new Registry(db, {}, [DEMO_MATCH_ID]);
    const fan = new FakeSocket();
    await registry.get(DEMO_MATCH_ID).attach(fan.asWs(), lastSeq);
    registry.start();
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    registry.stop();

    expect(fan.resets).toBe(1);
    expect(fan.arrivals.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < fan.arrivals.length; i += 1) {
      expect(fan.arrivals[i].seq).toBeGreaterThan(fan.arrivals[i - 1].seq);
      expect(fan.arrivals[i].at - fan.arrivals[i - 1].at).toBeLessThan(DEMO_MAX_GAP_MS);
    }
  }, 40_000);
});

describe('tournament fixtures stay upcoming while the demo loops', () => {
  it('finishing the demo match does not activate a tournament fixture', async () => {
    const db = await createTestD1();
    await seedTournament(db, fallbackBallCommentary);
    const liveId = await resolveLiveMatch(db);
    const liveBefore = await db.prepare("SELECT COUNT(*) AS n FROM matches WHERE series IS NOT NULL AND status = 'live'").first<{ n: number }>();
    expect(liveBefore?.n).toBe(1);

    let completed = false;
    for (let i = 0; i < 400 && !completed; i += 1) {
      const r = await emitNextBallD1(db, DEMO_MATCH_ID, fallbackBallCommentary);
      completed = r.matchCompleted;
      if (completed) expect(r.activatedMatchId).toBeNull();
    }
    expect(completed).toBe(true);
    const liveAfter = await db.prepare("SELECT id FROM matches WHERE series IS NOT NULL AND status = 'live'").all<{ id: string }>();
    expect(liveAfter.results.map((m) => m.id)).toEqual([liveId]);
  }, 40_000);

  it('returns stray live tournament matches to upcoming and keeps the running one', async () => {
    const db = await createTestD1();
    await seedTournament(db, fallbackBallCommentary);
    const liveId = await resolveLiveMatch(db);
    await db.prepare("UPDATE matches SET status = 'live' WHERE series IS NOT NULL AND status = 'upcoming' AND id IN (SELECT id FROM matches WHERE status = 'upcoming' LIMIT 3)").run();
    expect(await demoteStrayLiveMatches(db, liveId)).toBe(3);
    expect(await demoteStrayLiveMatches(db, liveId)).toBe(0); // idempotent
    const live = await db.prepare("SELECT id FROM matches WHERE series IS NOT NULL AND status = 'live'").all<{ id: string }>();
    expect(live.results.map((m) => m.id)).toEqual([liveId]);
  });
});
