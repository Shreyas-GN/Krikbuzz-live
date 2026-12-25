import { describe, it, expect } from 'vitest';
import { winProbability, type WinProbabilityInput } from '../src/winProbability.js';

const base: WinProbabilityInput = { innings: 1, runs: 0, wickets: 0, legalBalls: 0, target: null, maxOvers: 5 };

describe('winProbability', () => {
  it('sums to 100 and is near even before a ball is bowled', () => {
    const p = winProbability(base);
    expect(p.teamA + p.teamB).toBe(100);
    expect(Math.abs(p.teamA - 50)).toBeLessThanOrEqual(5);
  });

  it('favours the first-innings side after a fast start and punishes wickets', () => {
    const fast = winProbability({ ...base, runs: 40, legalBalls: 18 });
    const collapse = winProbability({ ...base, runs: 14, wickets: 5, legalBalls: 18 });
    expect(fast.teamA).toBeGreaterThan(60);
    expect(collapse.teamA).toBeLessThan(40);
  });

  it('favours the chase when it is ahead of the rate and the opposite when behind', () => {
    const ahead = winProbability({ innings: 2, runs: 47, wickets: 1, legalBalls: 18, target: 55, maxOvers: 5 });
    const behind = winProbability({ innings: 2, runs: 10, wickets: 6, legalBalls: 24, target: 55, maxOvers: 5 });
    expect(ahead.teamB).toBeGreaterThan(80);
    expect(behind.teamB).toBeLessThan(10);
  });

  it('is decided when the target is reached, overs run out or all wickets fall', () => {
    expect(winProbability({ innings: 2, runs: 55, wickets: 2, legalBalls: 20, target: 55, maxOvers: 5 }).teamB).toBe(100);
    expect(winProbability({ innings: 2, runs: 40, wickets: 3, legalBalls: 30, target: 55, maxOvers: 5 }).teamB).toBe(0);
    expect(winProbability({ innings: 2, runs: 30, wickets: 10, legalBalls: 20, target: 55, maxOvers: 5 }).teamB).toBe(0);
  });

  it('stays within 0-100 for a first innings with no balls left', () => {
    const p = winProbability({ ...base, runs: 80, wickets: 2, legalBalls: 30 });
    expect(p.teamA).toBeGreaterThan(90);
    expect(p.teamA).toBeLessThanOrEqual(100);
  });
});
