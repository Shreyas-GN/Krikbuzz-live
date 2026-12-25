import { describe, it, expect } from 'vitest';
import {
  buildInningsSummary,
  buildMomentum,
  buildPlayerCards,
  calculatePredictionPoints,
  runsToBucket,
  type BallRecord,
} from '../src/match/matchLogic.js';
import { signToken, verifyToken } from '../src/core/auth.js';
import { moderateChatMessage } from '../src/integrations/ai.js';

function ball(
  seq: number,
  batsman: string,
  bowler: string,
  runs: number,
  extras: number,
  extraType: BallRecord['extra_type'],
  isWicket: number
): BallRecord {
  return {
    id: seq,
    match_id: 'demo',
    seq,
    innings: 1,
    over_num: 1,
    ball_in_over: seq,
    batsman,
    bowler,
    runs,
    extras,
    extra_type: extraType,
    is_wicket: isWicket,
    wicket_type: isWicket ? 'caught' : null,
    commentary: null,
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('Worker Core Logic & Web Crypto Auth', () => {
  it('scores predictions accurately (10 exact, 3 adjacent, 0 far)', () => {
    expect(runsToBucket(3)).toBe('0-5');
    expect(runsToBucket(8)).toBe('6-10');
    expect(runsToBucket(14)).toBe('11+');

    expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
  });

  it('signs and verifies Web Crypto JWT tokens', async () => {
    const secret = 'test-worker-secret-min-16-chars';
    const token = await signToken(
      { id: 7, email: 'fan@example.com', name: 'Test Fan', role: 'fan' },
      secret
    );
    const decoded = await verifyToken(token, secret);
    expect(decoded).toMatchObject({ id: 7, email: 'fan@example.com', role: 'fan' });
  });

  it('builds batter figures, momentum, and a 3-line innings summary from balls only', () => {
    const balls: BallRecord[] = [
      ball(1, 'R. Sharma', 'M. Starc', 4, 0, null, 0),
      ball(2, 'R. Sharma', 'M. Starc', 6, 0, null, 0),
      ball(3, 'R. Sharma', 'M. Starc', 0, 0, null, 1),
    ];
    const cards = buildPlayerCards(balls);
    expect(cards.batting[0]).toMatchObject({ name: 'R. Sharma', runs: 10, balls: 3, fours: 1, sixes: 1, out: true });
    expect(cards.bowling[0]).toMatchObject({ name: 'M. Starc', wickets: 1, runs: 10, legalBalls: 3 });

    const momentum = buildMomentum({
      innings: 1,
      runs: 10,
      wickets: 1,
      legalBalls: 3,
      runRate: 20,
      target: null,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
    });
    expect(momentum.batting + momentum.bowling).toBe(100);
    expect(momentum.batting).toBeGreaterThan(50);

    const summary = buildInningsSummary(1, { runs: 10, wickets: 1, overs: '0.3' }, balls);
    expect(summary.highlights).toHaveLength(3);
    expect(summary.highlights[0]).toContain('R. Sharma 10');
    expect(summary.highlights[1]).toContain('M. Starc 1-10');
    expect(summary.highlights[2]).toContain('over 1 went for 10');
  });

  it('blocks abusive chat messages via moderation', async () => {
    const blocked = await moderateChatMessage('You are fucking terrible');
    expect(blocked.allowed).toBe(false);

    const allowed = await moderateChatMessage('What a cover drive by Kohli!');
    expect(allowed.allowed).toBe(true);
  });
});


describe('format-aware prediction buckets', () => {
  it('maps runs to each format\'s own ranges and scores by position', async () => {
    const { runsToBucket, calculatePredictionPoints, FORMAT_BUCKETS } = await import('../src/match/matchLogic.js');
    expect(runsToBucket(6, 'T10')).toBe('0-6');
    expect(runsToBucket(7, 'T10')).toBe('7-11');
    expect(runsToBucket(12, 'T10')).toBe('12+');
    expect(runsToBucket(4, 'ODI')).toBe('0-4');
    expect(runsToBucket(8, 'ODI')).toBe('8+');
    expect(runsToBucket(2, 'TEST')).toBe('0-2');
    expect(runsToBucket(6, 'TEST')).toBe('6+');
    expect(runsToBucket(6)).toBe('6-10'); // default stays T20

    expect(calculatePredictionPoints('5-7', '5-7', 'ODI')).toBe(10);
    expect(calculatePredictionPoints('0-4', '5-7', 'ODI')).toBe(3);
    expect(calculatePredictionPoints('0-4', '8+', 'ODI')).toBe(0);
    expect(calculatePredictionPoints('0-5', '8+', 'ODI')).toBe(0); // label from another format scores nothing
    for (const buckets of Object.values(FORMAT_BUCKETS)) expect(new Set(buckets).size).toBe(3);
  });
});
