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

/** Highest run total shown on the prediction dial for each format (the last range is open-ended). */
const DIAL_MAX: Record<MatchFormat, number> = { T10: 20, T20: 24, ODI: 16, TEST: 12 };

export interface DialZone {
  bucket: Bucket;
  /** Lowest and highest run total on the dial that falls in this range (inclusive). */
  from: number;
  to: number;
}

/** The three ranges laid out along a 0..max runs dial, in order. */
export function dialZones(format: MatchFormat = 'T20'): { max: number; zones: DialZone[] } {
  const { buckets, limits } = FORMATS[format];
  const max = DIAL_MAX[format];
  return {
    max,
    zones: [
      { bucket: buckets[0], from: 0, to: limits[0] },
      { bucket: buckets[1], from: limits[0] + 1, to: limits[1] },
      { bucket: buckets[2], from: limits[1] + 1, to: max },
    ],
  };
}

/** The run total a range's button snaps the dial to: the middle of the range. */
export const zoneMidpoint = (zone: DialZone): number => Math.round((zone.from + zone.to) / 2);
