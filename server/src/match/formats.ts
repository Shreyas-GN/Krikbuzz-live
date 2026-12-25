/**
 * Per-format scoring behaviour. One table drives how the simulator bowls, what counts as a par score
 * for the win-probability and momentum models, and how fast a match is played.
 */
import type { Gender } from '../tournament/squads.js';

export type PlayedFormat = 'T20' | 'ODI';

/** Share of deliveries per outcome; whatever is left over is a wicket. */
export interface OutcomeProfile {
  dot: number;
  one: number;
  two: number;
  four: number;
  six: number;
  wide: number;
  noball: number;
}

interface FormatSpec {
  overs: number;
  /** Runs per ball for a typical fresh batting side. */
  parRunsPerBall: Record<Gender, number>;
  profile: Record<Gender, OutcomeProfile>;
  /** Default gap between simulated deliveries, in ms. */
  ballIntervalMs: number;
}

const FORMAT_SPECS: Record<PlayedFormat, FormatSpec> = {
  T20: {
    overs: 20,
    parRunsPerBall: { men: 1.35, women: 1.07 },
    profile: {
      men: { dot: 0.325, one: 0.33, two: 0.08, four: 0.11, six: 0.06, wide: 0.03, noball: 0.01 },
      women: { dot: 0.35, one: 0.34, two: 0.08, four: 0.1, six: 0.02, wide: 0.04, noball: 0.01 },
    },
    ballIntervalMs: 20_000,
  },
  ODI: {
    overs: 50,
    parRunsPerBall: { men: 0.95, women: 0.82 },
    profile: {
      men: { dot: 0.41, one: 0.38, two: 0.07, four: 0.07, six: 0.022, wide: 0.015, noball: 0.004 },
      women: { dot: 0.45, one: 0.38, two: 0.06, four: 0.055, six: 0.008, wide: 0.015, noball: 0.004 },
    },
    ballIntervalMs: 10_000,
  },
};

/** T10 and Test have no spec of their own yet and borrow the closest limited-overs behaviour. */
const specFor = (format: string): FormatSpec => (format === 'ODI' || format === 'TEST' ? FORMAT_SPECS.ODI : FORMAT_SPECS.T20);

export const oversFor = (format: PlayedFormat): number => FORMAT_SPECS[format].overs;
export const outcomeProfile = (format: string, gender: Gender): OutcomeProfile => specFor(format).profile[gender];
export const parRunsPerBall = (format: string, gender: Gender): number => specFor(format).parRunsPerBall[gender];
export const parRunRate = (format: string, gender: Gender): number => parRunsPerBall(format, gender) * 6;
/**
 * The always-live demo match the brief requires: at least one delivery every 3 s, looping forever.
 * The timer reschedules after each database write, so the real gap is this value plus write latency;
 * 2 s leaves a full second of headroom against a slow remote database.
 */
export const DEMO_MATCH_ID = 'demo';
export const DEMO_BALL_INTERVAL_MS = 2_000;
/** Pause between the delivery that ends the demo match and the one that starts the next loop. */
export const DEMO_RESTART_DELAY_MS = 250;

export const ballIntervalFor = (format: string): number => specFor(format).ballIntervalMs;
