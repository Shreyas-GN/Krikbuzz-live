import type { Bucket, MatchFormat, Scorecard } from '../types';

/** Mirrors the server's FORMAT_BUCKETS: label plus the highest run total (inclusive) of each of the first two ranges. */
const FORMATS: Record<MatchFormat, { buckets: [string, string, string]; limits: [number, number] }> = {
  T10: { buckets: ['0-6', '7-11', '12+'], limits: [6, 11] },
  T20: { buckets: ['0-5', '6-10', '11+'], limits: [5, 10] },
  ODI: { buckets: ['0-4', '5-7', '8+'], limits: [4, 7] },
  TEST: { buckets: ['0-2', '3-5', '6+'], limits: [2, 5] },
};

export const bucketsFor = (format: MatchFormat = 'T20'): [string, string, string] => FORMATS[format].buckets;

export function runsToBucket(runs: number, format: MatchFormat = 'T20'): Bucket {
  const { buckets, limits } = FORMATS[format];
  return runs <= limits[0] ? buckets[0] : runs <= limits[1] ? buckets[1] : buckets[2];
}

/** The over a fan can still predict: the current one until its first ball, then the next. */
export function nextPredictionOver(scorecard: Scorecard | null): { innings: number; over: number } {
  const innings = scorecard?.innings ?? 1;
  const started = (scorecard?.thisOver.length ?? 0) > 0;
  const current = scorecard?.currentOver ?? 1;
  return { innings, over: started ? current + 1 : current };
}

/** Display label: ranges use an en dash ("0–5"), open-ended ones are shown as-is. */
export const bucketLabel = (bucket: Bucket): string => bucket.replace('-', '–');
