import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { computeScorecardD1, emitNextBallD1, type BallRecord } from '../src/match/matchLogic.js';
import { fallbackBallCommentary } from '../src/integrations/ai.js';
import { Registry } from '../src/match/rooms.js';
import { createTestD1 } from './helpers/testdb.js';

/** The slice of the `ws` socket API the room uses. */
class FakeSocket extends EventEmitter {
  OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: string[] = [];
  closedWith: number | null = null;
  terminated = false;
  pings = 0;
  onFirstSend?: () => void;
  send(payload: string) {
    this.sent.push(payload);
    if (this.sent.length === 1) this.onFirstSend?.();
  }
  ping() {
    this.pings += 1;
  }
  close(code?: number) {
    this.closedWith = code ?? 1000;
    this.readyState = 3;
  }
  terminate() {
    this.terminated = true;
    this.readyState = 3;
  }
  messages() {
    return this.sent.map((s) => JSON.parse(s) as { type: string; seq?: number });
  }
  asWs() {
    return this as unknown as WebSocket;
  }
}

async function setup() {
  const db = await createTestD1();
  await db.prepare("INSERT INTO users (email, password_hash, name) VALUES ('a@b.c', 'x', 'Fan')").run();
  await db.prepare("INSERT INTO users (email, password_hash, name) VALUES ('d@e.f', 'x', 'Fan2')").run();
  const registry = new Registry(db, {});
  return { db, registry, room: registry.get('demo') };
}

describe('Room chat', () => {
  it('allows 5 messages per 10 s per user, then 429; other users are unaffected', async () => {
    const { room } = await setup();
    const chat = (text: string, userId = 1) => room.postChat({ userId, userName: 'Fan', text });

    for (let i = 0; i < 5; i += 1) expect((await chat(`what a shot ${i}`)).status).toBe(201);
    expect((await chat('one too many')).status).toBe(429);
    expect((await chat('different fan', 2)).status).not.toBe(429);
  });

  it('blocks abusive and obfuscated abuse with 422 and stores nothing', async () => {
    const { room, db } = await setup();
    for (const text of ['you are an idiot', 'f*ck this umpire', 'sh1t team', 'kill yourself']) {
      expect((await room.postChat({ userId: 2, userName: 'Fan2', text })).status).toBe(422);
    }
    const count = await db.prepare('SELECT COUNT(*) AS n FROM chat_messages').first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it('broadcasts an accepted message to connected sockets', async () => {
    const { room } = await setup();
    const ws = new FakeSocket();
    await room.attach(ws.asWs(), 0);
    await room.postChat({ userId: 1, userName: 'Fan', text: 'great over' });
    const chat = ws.messages().find((m) => m.type === 'chat') as unknown as { message: { text: string } };
    expect(chat.message.text).toBe('great over');
  });
});

describe('Room WebSocket replay', () => {
  it('replays missed balls in order and never loses, duplicates or reorders a ball broadcast mid-replay', async () => {
    const { db, room } = await setup();
    const bowled: BallRecord[] = [];
    for (let i = 0; i < 8; i += 1) {
      const r = await emitNextBallD1(db, 'demo', fallbackBallCommentary);
      if (r.ball) bowled.push(r.ball);
    }

    const ws = new FakeSocket();
    let injected: BallRecord | null = null;
    let injection: Promise<void> = Promise.resolve();
    // The first message is sent while the replay's catch-up query is still pending: bowl and broadcast a ball then.
    ws.onFirstSend = () => {
      injection = (async () => {
        const r = await emitNextBallD1(db, 'demo', fallbackBallCommentary);
        injected = r.ball;
        if (r.ball) room.broadcast(JSON.stringify({ type: 'ball', live: true, ...r.ball }), r.ball.seq);
      })();
    };

    const since = bowled[2].seq;
    await room.attach(ws.asWs(), since);
    await injection;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(injected).not.toBeNull();
    const ballSeqs = ws.messages().filter((m) => m.type === 'ball').map((m) => m.seq as number);
    const expected = [...bowled.map((b) => b.seq), injected!.seq].filter((seq) => seq > since);
    expect(ballSeqs).toEqual(expected);
    expect(ws.messages().some((m) => m.type === 'snapshot')).toBe(true);
  });

  it('tells a client whose cursor predates the current fixture to reset', async () => {
    const { db, room } = await setup();
    await db.prepare("UPDATE matches SET seq_floor = 100 WHERE id = 'demo'").run();
    const ws = new FakeSocket();
    await room.attach(ws.asWs(), 40);
    expect(ws.messages()[0].type).toBe('match_reset');
  });

  it('closes the socket for an unknown match and does not keep a room for it', async () => {
    const { registry } = await setup();
    const ws = new FakeSocket();
    await registry.get('no-such-match').attach(ws.asWs(), 0);
    expect(ws.closedWith).toBe(1008);
    expect(registry.get('demo')).toBeDefined();
    expect(registry.roomCount).toBe(1); // only 'demo'; the unknown room was released
  });

  it('answers the client heartbeat and removes a socket when it closes', async () => {
    const { room } = await setup();
    const ws = new FakeSocket();
    await room.attach(ws.asWs(), 0);
    ws.emit('message', Buffer.from('ping'));
    expect(ws.sent.at(-1)).toBe('pong');
    expect(room.stats().connectedClients).toBe(1);
    ws.emit('close');
    expect(room.stats().connectedClients).toBe(0);
  });

  it('terminates a socket that missed a heartbeat and a slow consumer', async () => {
    const { room } = await setup();
    const dead = new FakeSocket();
    await room.attach(dead.asWs(), 0);
    room.sweepDeadSockets(); // pings it, marks not alive
    expect(dead.pings).toBe(1);
    room.sweepDeadSockets(); // no pong since -> terminated
    expect(dead.terminated).toBe(true);
    expect(room.stats().connectedClients).toBe(0);

    const slow = new FakeSocket();
    await room.attach(slow.asWs(), 0);
    slow.bufferedAmount = 5_000_000;
    room.broadcast(JSON.stringify({ type: 'chat' }));
    expect(slow.terminated).toBe(true);
  });
});

describe('Room simulator', () => {
  it('serialises concurrent steps so sequence numbers are unique and increasing', async () => {
    const { room, db } = await setup();
    await Promise.all(Array.from({ length: 6 }, () => room.simulate()));
    const { results } = await db.prepare("SELECT seq FROM balls WHERE match_id = 'demo' ORDER BY seq").all<{ seq: number }>();
    const seqs = results.map((r) => r.seq);
    expect(seqs).toHaveLength(6);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(6);
  });

  it('keeps the always-live match running but lets secondary fixtures stop without viewers', async () => {
    const { registry } = await setup();
    expect(registry.get('demo').shouldKeepRunning()).toBe(true);
    expect(registry.get('eng-nz').shouldKeepRunning()).toBe(false);
    const ws = new FakeSocket();
    await registry.get('eng-nz').attach(ws.asWs(), 0);
    expect(registry.get('eng-nz').shouldKeepRunning()).toBe(true);
    registry.stop();
  });
});

describe('innings cache', () => {
  it('serves the same scorecard as a cold read, across innings changes and fixture resets', async () => {
    const db = await createTestD1();
    let resets = 0;
    let lastCard = null as Awaited<ReturnType<typeof emitNextBallD1>>['scorecard'] | null;
    // 5-over innings x 2 plus the reset ball: enough to cross both boundaries.
    for (let i = 0; i < 300 && resets === 0; i += 1) {
      const r = await emitNextBallD1(db, 'demo', fallbackBallCommentary);
      if (r.matchReset) resets += 1;
      if (r.ball) {
        lastCard = r.scorecard;
        const cold = await computeScorecardD1(db, 'demo'); // same process => may hit the cache
        expect(cold.runs).toBe(r.scorecard.runs);
        expect(cold.lastSeq).toBe(r.ball.seq);
      }
    }
    expect(lastCard).not.toBeNull();
  });
});
