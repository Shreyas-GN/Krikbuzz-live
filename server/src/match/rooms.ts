/**
 * Live match rooms for a single long-running Node process. One `Room` per match owns:
 *  - the WebSocket fan-out (gap-free reconnect replay, per-socket ordering),
 *  - the ball simulator loop,
 *  - fan chat (rate limit + moderation).
 * Every step that writes to the database is serialised per room, so a manual "simulate" can never race
 * the timer and bowl the same sequence number twice.
 */
import type { WebSocket } from 'ws';
import type { Db } from '../core/db.js';
import { ballIntervalFor, DEMO_BALL_INTERVAL_MS, DEMO_MATCH_ID, DEMO_RESTART_DELAY_MS } from './formats.js';
import { extendFixtures } from '../tournament/tournament.js';
import {
  computeScorecardD1,
  emitNextBallD1,
  leaderboardD1,
  loadMatchRow,
  scoreOverPredictionsD1,
  type BallRecord,
  type InningsSummary,
  type MatchFormat,
  type Scorecard,
} from './matchLogic.js';
import {
  fallbackBallCommentary,
  generateBallCommentary,
  hasAi,
  moderateChatMessage,
  polishInningsHighlights,
  type AiKeys,
} from '../integrations/ai.js';

interface BufferedMessage {
  payload: string;
  seq?: number;
}

interface SocketState {
  lastSentSeq: number;
  isAlive: boolean;
}

/**
 * Gap between simulated deliveries. 20 s reads like a real match and gives fans a full over
 * (about two minutes) to make a pick; BALL_INTERVAL_MS overrides it (1 s to 30 s), e.g. 2700
 * for a fast demo.
 */
const BALL_INTERVAL_OVERRIDE_MS = (() => {
  const raw = Number(process.env.BALL_INTERVAL_MS);
  return Number.isFinite(raw) && raw >= 1000 && raw <= 30_000 ? Math.round(raw) : null;
})();
/** Gap between deliveries: BALL_INTERVAL_MS if set, otherwise the format's own pace (T20 20 s, ODI 10 s). */
export const ballIntervalMs = (format: string): number => BALL_INTERVAL_OVERRIDE_MS ?? ballIntervalFor(format);
/** The demo match ignores BALL_INTERVAL_MS: its pace is part of the public contract. */
export const deliveryDelayMs = (matchId: string, format: string): number =>
  matchId === DEMO_MATCH_ID ? DEMO_BALL_INTERVAL_MS : ballIntervalMs(format);
const POST_MATCH_COOLDOWN_MS = 20_000;
/** Delay before retrying the simulator after a failed step (database outage, quota). */
const ERROR_BACKOFF_MS = 15_000;
/** An over never spans more deliveries than this, so over totals only need to read this far back. */
const OVER_SEQ_WINDOW = 40;
const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_MESSAGES = 5;
const MAX_REPLAY_BALLS = 1000;
/** A client that cannot keep up (socket buffer above this) is dropped instead of growing server memory. */
const MAX_SOCKET_BUFFER_BYTES = 1_000_000;
const HEARTBEAT_MS = 30_000;
const WATCHDOG_MS = 60_000;
/** Live match ids used when no tournament is running (tests and a database without a calendar). */
const LEGACY_LIVE_MATCH_ID = DEMO_MATCH_ID;
const SIMULATED_MATCH_IDS = new Set(['demo', 'eng-nz', 'pak-sa']);

/** Boundaries and wickets get an LLM rewrite; routine deliveries keep the template line. */
function isNotableBall(ball: BallRecord): boolean {
  return ball.is_wicket === 1 || ball.runs >= 4;
}

const logError = (event: string, detail: Record<string, unknown>) =>
  console.error(JSON.stringify({ level: 'error', event, ...detail }));

export interface StepResult {
  ball: BallRecord | null;
  scorecard: Scorecard;
  overCompleted: boolean;
  matchCompleted: boolean;
  inningsSummary: InningsSummary | null;
  format: MatchFormat;
}

export interface ChatInput {
  userId: number;
  userName: string;
  text: string;
}

/** The slice of rooms the HTTP layer needs; also what tests stub. */
export interface RoomHub {
  get(matchId: string): MatchRoomApi;
}

export interface MatchRoomApi {
  simulate(): Promise<StepResult>;
  stats(): { connectedClients: number };
  postChat(input: ChatInput): Promise<{ status: number; body: unknown }>;
}

export class Room implements MatchRoomApi {
  private readonly sockets = new Map<WebSocket, SocketState>();
  /** Sockets still replaying history: live messages queue here so order is preserved. */
  private readonly replaying = new Map<WebSocket, BufferedMessage[]>();
  private readonly chatTimestamps = new Map<number, number[]>();
  private timer: NodeJS.Timeout | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    readonly matchId: string,
    private readonly db: Db,
    private readonly ai: AiKeys,
    private readonly hub: Registry
  ) {}

  /* ---------------------------- fan-out ---------------------------- */

  /** Sends to every live socket in order; a ball is skipped for a socket that already received its seq. */
  broadcast(payload: string, seq?: number): void {
    for (const [ws, state] of this.sockets) {
      const queue = this.replaying.get(ws);
      if (queue) {
        queue.push({ payload, seq });
        continue;
      }
      if (seq !== undefined) {
        if (seq <= state.lastSentSeq) continue;
        state.lastSentSeq = seq;
      }
      this.safeSend(ws, payload);
    }
  }

  private safeSend(ws: WebSocket, payload: string): void {
    try {
      if (ws.bufferedAmount > MAX_SOCKET_BUFFER_BYTES) {
        ws.terminate();
        this.drop(ws);
        return;
      }
      ws.send(payload);
    } catch {
      // Closed or broken socket: the close handler removes it.
    }
  }

  private drop(ws: WebSocket): void {
    this.sockets.delete(ws);
    this.replaying.delete(ws);
    this.hub.release(this.matchId);
  }

  stats(): { connectedClients: number } {
    return { connectedClients: this.sockets.size };
  }

  get socketCount(): number {
    return this.sockets.size;
  }

  /** Heartbeat sweep: a socket that missed the previous ping is dead and is terminated. */
  sweepDeadSockets(): void {
    for (const [ws, state] of this.sockets) {
      if (!state.isAlive) {
        ws.terminate();
        this.drop(ws);
        continue;
      }
      state.isAlive = false;
      try {
        ws.ping();
      } catch {
        // Socket already closing.
      }
    }
  }

  /* ---------------------------- sockets ---------------------------- */

  async attach(ws: WebSocket, since: number): Promise<void> {
    const matchId = this.matchId;
    const db = this.db;

    const [match, missed, snapshot, summaryRow] = await Promise.all([
      loadMatchRow(db, matchId),
      db
        .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
        .bind(matchId, since, MAX_REPLAY_BALLS)
        .all<BallRecord>(),
      computeScorecardD1(db, matchId),
      db.prepare('SELECT innings_summary FROM matches WHERE id = ?').bind(matchId).first<{ innings_summary: string | null }>(),
    ]);
    if (!match) {
      ws.close(1008, 'Match not found');
      this.hub.release(matchId);
      return;
    }
    if (ws.readyState !== ws.OPEN) return;

    // Register the socket and start queueing live messages for it before any further await, so a ball
    // broadcast during replay can neither overtake nor be lost.
    const state: SocketState = { lastSentSeq: since, isAlive: true };
    const queue: BufferedMessage[] = [];
    this.sockets.set(ws, state);
    this.replaying.set(ws, queue);

    ws.on('pong', () => {
      state.isAlive = true;
    });
    ws.on('message', (data) => {
      // Application-level heartbeat from the web client.
      if (data.toString() === 'ping') this.safeSend(ws, 'pong');
    });
    ws.on('close', () => this.drop(ws));
    ws.on('error', () => this.drop(ws));

    try {
      const send = (payload: string) => ws.send(payload);

      // A cursor older than the current fixture means the client holds a previous loop's data.
      if (since > 0 && since < match.seq_floor) send(JSON.stringify({ type: 'match_reset' }));

      const sendBalls = (balls: BallRecord[]) => {
        for (const ball of balls) {
          if (ball.seq <= state.lastSentSeq) continue;
          send(JSON.stringify({ type: 'ball', ...ball }));
          state.lastSentSeq = ball.seq;
        }
      };
      sendBalls(missed.results);

      // Catch up on anything inserted while the first batch was in flight.
      const { results: late } = await db
        .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
        .bind(matchId, state.lastSentSeq, MAX_REPLAY_BALLS)
        .all<BallRecord>();
      sendBalls(late);

      send(JSON.stringify({ type: 'snapshot', scorecard: snapshot }));
      if (summaryRow?.innings_summary) {
        try {
          send(JSON.stringify({ type: 'innings_summary', ...(JSON.parse(summaryRow.innings_summary) as InningsSummary) }));
        } catch {
          // Ignore a corrupt stored summary.
        }
      }

      // Flush queued live messages and go live. No awaits from here on, so nothing can interleave.
      for (const item of queue) {
        if (item.seq !== undefined) {
          if (item.seq <= state.lastSentSeq) continue;
          state.lastSentSeq = item.seq;
        }
        send(item.payload);
      }
      this.replaying.delete(ws);
    } catch (err) {
      this.drop(ws);
      try {
        ws.close(1011, 'replay failed');
      } catch {
        // Already closed.
      }
      logError('ws_replay_failed', { matchId, err: String(err) });
      return;
    }

    this.ensureRunning();
  }

  /* ---------------------------- simulator ---------------------------- */

  shouldKeepRunning(): boolean {
    if (this.hub.isLive(this.matchId)) return true;
    // Secondary fixtures only burn database writes while someone is watching.
    return SIMULATED_MATCH_IDS.has(this.matchId) && this.sockets.size > 0;
  }

  get isIdle(): boolean {
    return this.sockets.size === 0 && !this.timer && !this.shouldKeepRunning();
  }

  /** Starts the simulator loop if it should be running and is not. Safe to call repeatedly. */
  ensureRunning(delayMs = 100): void {
    if (this.timer || !this.shouldKeepRunning()) return;
    this.schedule(delayMs);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => void this.tick(), delayMs);
    this.timer.unref?.();
  }

  private async tick(): Promise<void> {
    this.timer = null;
    const isDemo = this.matchId === DEMO_MATCH_ID;
    let nextDelay = deliveryDelayMs(this.matchId, 'T20');
    try {
      const res = await this.step();
      const cooldown = isDemo ? DEMO_RESTART_DELAY_MS : POST_MATCH_COOLDOWN_MS;
      nextDelay = res.matchCompleted ? cooldown : deliveryDelayMs(this.matchId, res.format);
    } catch (err) {
      logError('sim_step_failed', { matchId: this.matchId, err: String(err) });
      // Failing writes must not be retried every ball: back off, keep serving reads.
      nextDelay = ERROR_BACKOFF_MS;
    }
    if (this.shouldKeepRunning()) this.schedule(nextDelay);
    else this.hub.release(this.matchId);
  }

  /** Admin "bowl one ball"; serialised with the timer so sequence numbers never collide. */
  simulate(): Promise<StepResult> {
    return this.step();
  }

  private step(): Promise<StepResult> {
    const run = this.chain.then(() => this.stepSimulation());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private background(task: Promise<unknown>, event: string): void {
    task.catch((err) => logError(event, { matchId: this.matchId, err: String(err) }));
  }

  private async stepSimulation(): Promise<StepResult> {
    const matchId = this.matchId;
    const result = await emitNextBallD1(this.db, matchId, fallbackBallCommentary, { onNoUpcoming: extendFixtures });
    const { ball, scorecard, overCompleted, matchReset, matchCompleted, activatedMatchId, inningsSummary, format, tournament } = result;

    if (matchReset) this.broadcast(JSON.stringify({ type: 'match_reset' }));

    if (matchCompleted) {
      this.broadcast(JSON.stringify({ type: 'match_completed', status: 'completed', scorecard, inningsSummary, activatedMatchId }));
      if (inningsSummary) this.broadcast(JSON.stringify({ type: 'innings_summary', ...inningsSummary }));
      if (tournament) this.hub.setLive(matchId, false);
      if (activatedMatchId) {
        if (tournament) this.hub.setLive(activatedMatchId, true);
        this.hub.get(activatedMatchId).ensureRunning(tournament ? POST_MATCH_COOLDOWN_MS : 100);
      }
      return { ball: null, scorecard, overCompleted: false, matchCompleted: true, inningsSummary, format };
    }

    if (ball) {
      this.broadcast(JSON.stringify({ type: 'ball', live: true, ...ball, scorecard }), ball.seq);
      if (hasAi(this.ai) && isNotableBall(ball)) this.scheduleCommentary(ball);
    }

    if (overCompleted && ball) {
      const scored = await scoreOverPredictionsD1(this.db, matchId, ball.innings, ball.over_num, ball.seq - OVER_SEQ_WINDOW);
      const leaderboard = await leaderboardD1(this.db, matchId);
      this.broadcast(
        JSON.stringify({ type: 'leaderboard_update', innings: ball.innings, over: ball.over_num, ...scored, leaderboard })
      );
    }

    if (inningsSummary) {
      this.broadcast(JSON.stringify({ type: 'innings_summary', ...inningsSummary }));
      this.scheduleSummaryPolish(inningsSummary, !matchReset);
    }

    return { ball, scorecard, overCompleted, matchCompleted: false, inningsSummary, format };
  }

  private scheduleCommentary(ball: BallRecord): void {
    this.background(
      generateBallCommentary(ball, this.ai).then(async (commentary) => {
        await this.db
          .prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?')
          .bind(commentary, ball.match_id, ball.seq)
          .run();
        this.broadcast(JSON.stringify({ type: 'commentary', seq: ball.seq, commentary }));
      }),
      'commentary_failed'
    );
  }

  private scheduleSummaryPolish(summary: InningsSummary, persist: boolean): void {
    this.background(
      polishInningsHighlights(summary.highlights, this.ai).then(async (highlights) => {
        if (!highlights) return;
        const polished = { ...summary, highlights };
        if (persist) {
          await this.db
            .prepare('UPDATE matches SET innings_summary = ? WHERE id = ? AND current_innings = 2')
            .bind(JSON.stringify(polished), this.matchId)
            .run();
        }
        this.broadcast(JSON.stringify({ type: 'innings_summary', ...polished }));
      }),
      'summary_polish_failed'
    );
  }

  /* ----------------------------- chat ------------------------------ */

  async postChat(input: ChatInput): Promise<{ status: number; body: unknown }> {
    const now = Date.now();
    const recent = (this.chatTimestamps.get(input.userId) ?? []).filter((ts) => now - ts < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_MAX_MESSAGES) {
      this.chatTimestamps.set(input.userId, recent);
      return { status: 429, body: { error: 'Rate limit exceeded: max 5 messages per 10 seconds' } };
    }
    recent.push(now);
    this.chatTimestamps.set(input.userId, recent);

    const mod = await moderateChatMessage(input.text, this.ai);
    if (!mod.allowed) {
      return { status: 422, body: { error: mod.reason || 'Message blocked by AI moderation' } };
    }

    const insert = await this.db
      .prepare('INSERT INTO chat_messages (match_id, user_id, user_name, text) VALUES (?, ?, ?, ?)')
      .bind(this.matchId, input.userId, input.userName, input.text)
      .run();
    const message = await this.db
      .prepare('SELECT id, match_id, user_id, user_name, text, created_at FROM chat_messages WHERE id = ?')
      .bind(insert.meta.last_row_id)
      .first<Record<string, unknown>>();

    this.broadcast(JSON.stringify({ type: 'chat', message }));
    return { status: 201, body: { message } };
  }
}

/** Matches get a room on first use; an idle room (no sockets, simulator not required) is discarded. */
export class Registry implements RoomHub {
  private readonly rooms = new Map<string, Room>();
  private heartbeat: NodeJS.Timeout | null = null;
  private watchdog: NodeJS.Timeout | null = null;

  /** Matches whose simulator must run even with nobody watching: exactly one at a time in a tournament. */
  private readonly liveIds: Set<string>;

  constructor(
    private readonly db: Db,
    private readonly ai: AiKeys,
    liveMatchIds: string[] = [LEGACY_LIVE_MATCH_ID]
  ) {
    this.liveIds = new Set(liveMatchIds);
  }

  isLive(matchId: string): boolean {
    return this.liveIds.has(matchId);
  }

  setLive(matchId: string, live: boolean): void {
    if (live) this.liveIds.add(matchId);
    else this.liveIds.delete(matchId);
  }

  get(matchId: string): Room {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Room(matchId, this.db, this.ai, this);
      this.rooms.set(matchId, room);
    }
    return room;
  }

  release(matchId: string): void {
    const room = this.rooms.get(matchId);
    if (room?.isIdle) this.rooms.delete(matchId);
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /** Boots the always-live match and the heartbeat and watchdog timers. */
  start(): void {
    for (const id of this.liveIds) this.get(id).ensureRunning();
    this.heartbeat = setInterval(() => {
      for (const room of this.rooms.values()) room.sweepDeadSockets();
    }, HEARTBEAT_MS);
    // Safety net: if a loop ever died without rescheduling, bring it back.
    this.watchdog = setInterval(() => {
      for (const room of this.rooms.values()) room.ensureRunning();
      for (const id of this.liveIds) this.get(id).ensureRunning();
    }, WATCHDOG_MS);
    this.heartbeat.unref?.();
    this.watchdog.unref?.();
  }

  stop(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.watchdog) clearInterval(this.watchdog);
    for (const room of this.rooms.values()) room.stop();
  }
}
