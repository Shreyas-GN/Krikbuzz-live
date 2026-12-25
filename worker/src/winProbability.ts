/**
 * Heuristic live win probability for a limited-overs match. Pure and shared by
 * the client and the tests; it is a model estimate, not a bookmaker price.
 *
 * Model: expected scoring from here = balls left x scoring rate x wicket
 * resource factor. The chasing side wins when that beats the runs it needs;
 * the side batting first is judged by projected total against a par score.
 */

const BALLS_PER_OVER = 6;
const WICKETS_PER_INNINGS = 10;
/** Runs per ball an average fresh batting side scores in this format (about 8.4 an over). */
const BASE_RUNS_PER_BALL = 1.4;
/** Balls faced at which the live run rate carries the same weight as the base rate, as a share of the innings. */
const RATE_BLEND_SHARE = 0.25;
const MIN_RATE_BLEND_BALLS = 12;
/** Wicket resource exponent: each wicket lost cuts remaining scoring power more than linearly. */
const WICKET_RESOURCE_EXPONENT = 1.2;
/** Run spread per sqrt(ball) of remaining uncertainty. */
const RUNS_SD_PER_SQRT_BALL = 1.7;
/** Spread of a first-innings total around par for a 30-ball innings; scales with the square root of length. */
const FIRST_INNINGS_SD_30_BALLS = 11;
/** Keeps an undecided match away from a false 0 or 100. */
const MIN_PROB = 0.03;
const MAX_PROB = 0.97;

export interface WinProbabilityInput {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  /** Runs the chasing side needs to win (first-innings total + 1); null in the first innings. */
  target: number | null;
  maxOvers: number;
  /** Runs per ball of a typical fresh batting side in this format; defaults to 1.4 (the 5-over demo). */
  parRunsPerBall?: number;
}

export interface WinProbability {
  /** Probability (0-100) that the team batting first, team A, wins. */
  teamA: number;
  teamB: number;
}

const logistic = (x: number): number => 1 / (1 + Math.exp(-x));
const clamp = (p: number): number => Math.min(MAX_PROB, Math.max(MIN_PROB, p));

function expectedRuns(ballsLeft: number, wickets: number, runs: number, ballsFaced: number, base: number, maxBalls: number): number {
  const blendBalls = Math.max(MIN_RATE_BLEND_BALLS, maxBalls * RATE_BLEND_SHARE);
  const blend = ballsFaced / (ballsFaced + blendBalls);
  const liveRate = ballsFaced > 0 ? runs / ballsFaced : base;
  const rate = base * (1 - blend) + liveRate * blend;
  const resources = Math.pow(Math.max(0, 1 - wickets / WICKETS_PER_INNINGS), WICKET_RESOURCE_EXPONENT);
  return ballsLeft * rate * resources;
}

/** Probability the chasing side (team B) wins. */
function chaseProbability(input: WinProbabilityInput, maxBalls: number, target: number, base: number): number {
  const need = target - input.runs;
  if (need <= 0) return 1;
  const ballsLeft = maxBalls - input.legalBalls;
  if (ballsLeft <= 0 || input.wickets >= WICKETS_PER_INNINGS) return 0;
  const expected = expectedRuns(ballsLeft, input.wickets, input.runs, input.legalBalls, base, maxBalls);
  const sd = RUNS_SD_PER_SQRT_BALL * Math.sqrt(ballsLeft);
  return clamp(logistic((expected - need) / sd));
}

/** Probability the first-innings side wins, from its projected total against par. */
function firstInningsProbability(input: WinProbabilityInput, maxBalls: number, base: number): number {
  const ballsLeft = Math.max(0, maxBalls - input.legalBalls);
  const projected = input.runs + expectedRuns(ballsLeft, input.wickets, input.runs, input.legalBalls, base, maxBalls);
  const par = base * maxBalls;
  const sd = FIRST_INNINGS_SD_30_BALLS * Math.sqrt(maxBalls / 30);
  return clamp(logistic((projected - par) / sd));
}

export function winProbability(input: WinProbabilityInput): WinProbability {
  const maxBalls = input.maxOvers * BALLS_PER_OVER;
  const base = input.parRunsPerBall ?? BASE_RUNS_PER_BALL;
  const teamAWins =
    input.innings === 2 && input.target !== null
      ? 1 - chaseProbability(input, maxBalls, input.target, base)
      : firstInningsProbability(input, maxBalls, base);
  const teamA = Math.round(teamAWins * 100);
  return { teamA, teamB: 100 - teamA };
}
