import { describe, expect, it } from 'vitest';
import {
  GEMINI_MODELS,
  extractGeminiText,
  fallbackBallCommentary,
  isGroundedCommentary,
  numbersGrounded,
  violatesBlocklist,
} from '../src/integrations/ai.js';
import { buildScorecard, loadMatchRow, type BallRecord, type MatchRow } from '../src/match/matchLogic.js';
import { buildInningsInsights, buildPlayerCards } from '../../shared/playerStats.js';

function ball(overrides: Partial<BallRecord> = {}): BallRecord {
  return {
    id: 1,
    match_id: 'demo',
    seq: 1,
    innings: 1,
    over_num: 1,
    ball_in_over: 1,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    runs: 1,
    extras: 0,
    extra_type: null,
    is_wicket: 0,
    wicket_type: null,
    commentary: null,
    created_at: '2026-01-01 00:00:00',
    ...overrides,
  };
}

const MATCH: MatchRow = { id: 'demo', current_innings: 1, status: 'live', team_a: 'IND', team_b: 'AUS', target: null, seq_floor: 0 };

describe('chat moderation blocklist', () => {
  it.each(['f*ck this', 'sh1t umpire', 'fuuuuck', 'you are an idiot', 'I will kill you', 'go die', 'n1gger'])(
    'blocks %s',
    (text) => expect(violatesBlocklist(text)).toBe(true)
  );

  it.each(['What a cover drive by Kohli!', 'Kill it, Rohit!', 'That umpire is blind, terrible call', 'Classic Starc yorker', 'assist from the keeper'])(
    'allows %s',
    (text) => expect(violatesBlocklist(text)).toBe(false)
  );
});

describe('commentary grounding', () => {
  it('accepts deterministic commentary for every outcome type', () => {
    const outcomes: Array<Partial<BallRecord>> = [
      { runs: 0 },
      { runs: 1 },
      { runs: 4 },
      { runs: 6 },
      { runs: 0, extras: 1, extra_type: 'wide' },
      { runs: 1, extras: 1, extra_type: 'noball' },
      { runs: 0, is_wicket: 1, wicket_type: 'bowled' },
      { runs: 0, is_wicket: 1, wicket_type: 'run out' },
    ];
    for (const o of outcomes) {
      const b = ball(o);
      expect(isGroundedCommentary(fallbackBallCommentary(b), b)).toBe(true);
    }
  });

  it('rejects invented numbers, phantom wickets and wrong boundary words', () => {
    const single = ball({ runs: 1 });
    expect(isGroundedCommentary('Sharma reaches his fifty with a single!', single)).toBe(true);
    expect(isGroundedCommentary('Sharma moves to 52 with a single', single)).toBe(false);
    expect(isGroundedCommentary('Sharma is caught on the boundary', single)).toBe(false);
    expect(isGroundedCommentary('Cracked for four!', single)).toBe(false);
    expect(isGroundedCommentary('Two lines\nin one', single)).toBe(false);
  });

  it('only accepts LLM answers whose numbers all exist in the knowledge base', () => {
    const facts = JSON.stringify({ runs: 43, balls: 16, strikeRate: 268.8 });
    expect(numbersGrounded('Sharma has 43 off 16 balls.', facts)).toBe(true);
    expect(numbersGrounded('Sharma has 44 off 16 balls.', facts)).toBe(false);
  });
});

describe('scorecard derivation', () => {
  it('does not count wides or no-balls as legal deliveries and keeps a completed over visible', () => {
    const balls = [
      ball({ seq: 1, ball_in_over: 1 }),
      ball({ seq: 2, ball_in_over: 1, runs: 0, extras: 1, extra_type: 'wide' }),
      ball({ seq: 3, ball_in_over: 2, runs: 0, extras: 1, extra_type: 'noball' }),
      ...[2, 3, 4, 5, 6].map((n) => ball({ seq: 2 + n, ball_in_over: n, runs: 0 })),
    ];
    const sc = buildScorecard(MATCH, 1, balls, { maxSeq: 8, lastAt: '2026-01-01 00:00:00' });
    expect(sc.legalBalls).toBe(6);
    expect(sc.overs).toBe('1.0');
    expect(sc.runs).toBe(3);
    expect(sc.thisOverNum).toBe(1);
    expect(sc.thisOver.length).toBe(8);
    expect(sc.momentumTrail).toHaveLength(balls.length);
    expect(sc.momentumTrail[sc.momentumTrail.length - 1]).toBe(sc.momentum.batting);
  });

  it('keeps lastSeq at or above the fixture floor when a new loop has no balls yet', () => {
    const sc = buildScorecard({ ...MATCH, seq_floor: 120 }, 1, [], { maxSeq: 0, lastAt: null });
    expect(sc.lastSeq).toBe(120);
  });
});

describe('shared player stats', () => {
  const d = (o: Partial<BallRecord>) => ball(o);

  it('credits no-balls to the batter, never wides, and not run outs to the bowler', () => {
    const balls = [
      d({ batsman: 'A', bowler: 'X', runs: 4 }),
      d({ batsman: 'A', bowler: 'X', runs: 0, extras: 1, extra_type: 'wide' }),
      d({ batsman: 'A', bowler: 'X', runs: 1, extras: 1, extra_type: 'noball' }),
      d({ batsman: 'A', bowler: 'X', runs: 0, is_wicket: 1, wicket_type: 'run out' }),
    ];
    const { batting, bowling } = buildPlayerCards(balls);
    expect(batting[0]).toMatchObject({ runs: 5, balls: 3, fours: 1, out: true });
    expect(bowling[0]).toMatchObject({ runs: 7, wickets: 0, legalBalls: 2 });
  });

  it('computes innings insights from deliveries', () => {
    const balls = [
      d({ over_num: 1, runs: 0 }),
      d({ over_num: 1, runs: 6 }),
      d({ over_num: 2, runs: 4 }),
      d({ over_num: 2, runs: 0, extras: 1, extra_type: 'wide' }),
    ];
    const i = buildInningsInsights(balls);
    expect(i).toMatchObject({ fours: 1, sixes: 1, dotBallPct: 33, boundaryPct: 91 });
    expect(i.bestOver).toEqual({ overNum: 1, runs: 6 });
    expect(buildInningsInsights([]).bestOver).toBeNull();
  });
});

describe('gemini response parsing', () => {
  it('skips thought parts and rejects truncated generations', () => {
    expect(
      extractGeminiText({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'hidden', thought: true }, { text: ' BLOCK ' }] } }] })
    ).toBe('BLOCK');
    expect(extractGeminiText({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'cut off mid' }] } }] })).toBeNull();
    expect(extractGeminiText({})).toBeNull();
  });

  it('names only models that are not already retired', () => {
    expect(GEMINI_MODELS.some((m) => /2\.0|2\.5/.test(m))).toBe(false);
    expect(GEMINI_MODELS[GEMINI_MODELS.length - 1]).toMatch(/latest$/);
  });

  it('commentary must name the batter or bowler', () => {
    const b = ball({ runs: 4, batsman: 'R. Sharma', bowler: 'M. Starc' });
    expect(isGroundedCommentary('Rohit pulls it away for four', b)).toBe(false);
    expect(isGroundedCommentary('Sharma pulls it away for four', b)).toBe(true);
  });
});

describe('deploys that land before migration 0005', () => {
  const row = { id: 'demo', current_innings: 1, status: 'live', team_a: 'IND', team_b: 'AUS', target: null };

  function stubDb(handlers: Array<() => Promise<unknown>>): D1Database {
    let call = 0;
    return {
      prepare: () => ({ bind: () => ({ first: () => handlers[call++]() }) }),
    } as unknown as D1Database;
  }

  it('falls back to a floor of 0 and legacy 5-over defaults when the newer columns do not exist yet', async () => {
    const db = stubDb([
      () => Promise.reject(new Error('D1_ERROR: no such column: seq_floor: SQLITE_ERROR')),
      () => Promise.resolve(row),
    ]);
    expect(await loadMatchRow(db, 'demo')).toEqual({
      ...row,
      seq_floor: 0,
      overs: 5,
      format: 'T20',
      gender: 'men',
      series: null,
    });
  });

  it('does not swallow unrelated database errors', async () => {
    const db = stubDb([() => Promise.reject(new Error('D1_ERROR: database is locked'))]);
    await expect(loadMatchRow(db, 'demo')).rejects.toThrow(/locked/);
  });
});
