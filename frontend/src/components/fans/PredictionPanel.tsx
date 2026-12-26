import { useState } from 'react';
import { Check, Lock } from 'lucide-react';
import type { Bucket, MatchFormat, PickDistribution, Prediction, Scorecard, User } from '../../types';
import { RunsDial } from './RunsDial';
import { bucketLabel, bucketsFor, nextPredictionOver, runsToBucket } from '../../utils/formats';
import type { OverProgressionItem } from '../../utils/matchStats';

interface PredictionPanelProps {
  scorecard: Scorecard | null;
  format?: MatchFormat;
  recentOvers?: OverProgressionItem[];
  user: User | null;
  predictions: Prediction[];
  onPredict: (innings: number, over: number, bucket: Bucket) => Promise<void>;
  onRequireAuth: () => void;
  compact?: boolean;
  /** Home-page variant: the highlighted call to action, with fan percentages on each range. */
  featured?: boolean;
  /** How fans have split for the over being predicted; null until loaded. */
  fanShare?: PickDistribution | null;
}

/** Lets a signed-in fan predict the runs bucket for an upcoming over. */
export function PredictionPanel({
  scorecard,
  format = 'T20',
  recentOvers = [],
  user,
  predictions,
  onPredict,
  onRequireAuth,
  compact = false,
  featured = false,
  fanShare = null,
}: PredictionPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<Bucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  const { innings, over: targetOver } = nextPredictionOver(scorecard);
  const fansOnThisOver = fanShare && fanShare.innings === innings && fanShare.over === targetOver ? fanShare : null;
  const fanPercent = (bucket: string) =>
    fansOnThisOver && fansOnThisOver.total > 0
      ? Math.round(((fansOnThisOver.counts[bucket] ?? 0) / fansOnThisOver.total) * 100)
      : 0;

  const existingPrediction = predictions.find(
    (p) => p.innings === innings && p.over_num === targetOver
  );

  const pastPredictions = predictions.filter(
    (p) => !(p.innings === innings && p.over_num === targetOver)
  );

  const lastThree = recentOvers.slice(-3);
  // Share of the last three overs that landed in each range: context for the pick, not odds.
  const buckets = bucketsFor(format).map((value) => ({ value, label: bucketLabel(value) }));
  const formShare: Record<Bucket, number> = Object.fromEntries(buckets.map((b) => [b.value, 0]));
  for (const ov of lastThree) {
    formShare[runsToBucket(ov.runs, format)] += Math.round(100 / lastThree.length);
  }

  async function handleSubmit() {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!selectedBucket || existingPrediction || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await onPredict(innings, targetOver, selectedBucket);
      setJustSubmitted(true);
      setSelectedBucket(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock prediction');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section
        aria-label="Over Prediction"
        className={`glass-panel relative overflow-hidden p-5 ${featured ? 'kb-predict-featured' : ''}`}
      >
        <div className="flex items-center justify-between">
          <span className="kb-eyebrow">
            Over {targetOver} · Innings {innings}
          </span>
          {existingPrediction ? (
            <span className="font-display inline-flex items-center gap-1 rounded-[4px] bg-[var(--kb-surface-2)] px-2 py-1 text-[11px] font-semibold uppercase text-[var(--kb-green)]">
              <Lock className="animate-lock-pop h-3 w-3" aria-hidden="true" />
              Locked
            </span>
          ) : (
            <span className="font-display inline-flex items-center gap-1.5 rounded-[4px] bg-[var(--kb-surface-2)] px-2 py-1 text-[11px] font-semibold uppercase text-[var(--kb-amber)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--kb-amber)]" aria-hidden="true" />
              Open
            </span>
          )}
        </div>

        <h2 className="mt-3 text-balance text-[22px] font-medium leading-[1.1] tracking-[-0.03em] text-[var(--kb-text)]">
          {featured ? `Predict over ${targetOver}` : `How many runs will over ${targetOver} produce?`}
        </h2>
        <p className="mt-1 text-xs text-[var(--kb-muted)]">
          {featured ? `How many runs will it produce? ` : ''}10 pts for the exact range, 3 pts for the next one over. Locks when its first ball is bowled.
        </p>
        {fansOnThisOver && (
          <p className="mt-1 text-xs font-semibold text-[var(--kb-text-2)]" aria-live="polite">
            {fansOnThisOver.total === 0
              ? 'No picks yet: be the first.'
              : `${fansOnThisOver.total} ${fansOnThisOver.total === 1 ? 'fan has' : 'fans have'} picked this over.`}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[var(--kb-red)]/35 bg-[var(--kb-red)]/10 px-3 py-2 text-xs text-[var(--kb-red)]"
          >
            {error}
          </div>
        )}

        <RunsDial
          format={format}
          bucket={existingPrediction?.bucket ?? selectedBucket}
          disabled={Boolean(existingPrediction) || submitting}
          recentRuns={lastThree.map((o) => o.runs)}
          onChange={(bucket) => {
            setError(null);
            setJustSubmitted(false);
            setSelectedBucket(bucket);
          }}
        />

        <div
          className={featured ? 'mt-3 grid grid-cols-3 gap-2' : 'mt-3 space-y-2'}
          role="radiogroup"
          aria-label="Select run range"
        >
          {buckets.map((b) => {
            const isLockedChoice = existingPrediction?.bucket === b.value;
            const isSelected = isLockedChoice || (!existingPrediction && selectedBucket === b.value);
            const share = fansOnThisOver ? fanPercent(b.value) : formShare[b.value];
            const shareLabel = fansOnThisOver
              ? fansOnThisOver.total > 0
                ? `${share}% of fans`
                : ''
              : lastThree.length > 0
                ? `${share}% of recent`
                : '';

            return (
              <button
                key={b.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={Boolean(existingPrediction) || submitting}
                onClick={() => {
                  setError(null);
                  setJustSubmitted(false);
                  setSelectedBucket(b.value);
                }}
                className={`kb-poll-option flex w-full ${featured ? 'min-h-[76px] flex-col items-start justify-center gap-1 px-3' : 'min-h-[54px] items-center justify-between gap-3 px-4'} text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--kb-text)] disabled:cursor-default ${
                  isSelected
                    ? 'border-[var(--kb-green)] ring-1 ring-[var(--kb-green)]'
                    : 'hover:border-[var(--kb-text-2)]'
                }`}
              >
                <span
                  className="kb-poll-fill"
                  style={{ width: `${share}%`, background: isSelected ? 'var(--kb-glow)' : undefined }}
                  aria-hidden="true"
                />
                <span className="flex items-baseline gap-2.5">
                  <span className="font-score text-3xl text-[var(--kb-text)]">{b.label}</span>
                </span>
                <span className="font-display tabular-score text-xs font-semibold text-[var(--kb-muted)]">
                  {shareLabel}
                  {isSelected && <Check className="animate-lock-pop ml-2 inline h-4 w-4 text-[var(--kb-green)]" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          {existingPrediction ? (
            <p className="flex items-center gap-2 text-sm text-[var(--kb-text-2)]">
              <Check className="h-4 w-4 text-[var(--kb-green)]" aria-hidden="true" />
              {justSubmitted ? 'Locked in:' : 'Your pick:'}{' '}
              <strong className="font-display tabular-score text-[var(--kb-green)]">
                {existingPrediction.bucket} runs
              </strong>
            </p>
          ) : !user ? (
            <button
              type="button"
              onClick={onRequireAuth}
              className="kb-btn kb-btn-primary kb-btn-flat min-h-[48px] w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kb-text)]"
            >
              Sign in to predict over {targetOver}
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedBucket || submitting}
              onClick={() => void handleSubmit()}
              className="kb-btn kb-btn-primary kb-btn-flat min-h-[48px] w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kb-text)] disabled:!bg-[var(--kb-surface-2)] disabled:!text-[var(--kb-muted)]"
            >
              {submitting
                ? 'Locking…'
                : selectedBucket
                  ? `Lock ${selectedBucket} runs`
                  : 'Pick a range'}
            </button>
          )}
        </div>
      </section>

      {!compact && (
        <section
          aria-label="Prediction Results"
          className="glass-panel overflow-hidden"
        >
          <div className="border-b border-[var(--kb-border-soft)] px-4 py-3 sm:px-5">
            <h3 className="kb-eyebrow flex items-center gap-1.5">
              <span>Your Prediction History</span>
            </h3>
          </div>

          {!user ? (
            <p className="px-5 py-7 text-center text-xs text-[var(--kb-muted)]">
              Sign in to track your over-by-over predictions and earned points.
            </p>
          ) : pastPredictions.length === 0 ? (
            <p className="px-5 py-7 text-center text-xs text-[var(--kb-muted)]">
              Completed over results will appear here once scored.
            </p>
          ) : (
            <div className="divide-y divide-[var(--kb-border-soft)]">
              {pastPredictions.map((p) => {
                const scored = p.points_awarded !== null;
                const won = (p.points_awarded ?? 0) > 0;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-4 py-3 text-xs sm:px-5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-display tabular-score font-medium text-[var(--kb-text-2)]">
                        Inn {p.innings} · Ov {p.over_num}
                      </span>
                      <span className="font-display tabular-score rounded border border-[var(--kb-border)] bg-[var(--kb-surface-2)] px-2 py-0.5 font-bold text-[var(--kb-text)]">
                        {p.bucket}
                      </span>
                    </div>

                    <div>
                      {!scored ? (
                        <span className="text-[11px] text-[var(--kb-muted)]">Pending</span>
                      ) : won ? (
                        <span className="font-display tabular-score font-bold text-[var(--kb-green)]">
                          +{p.points_awarded} pts
                        </span>
                      ) : (
                        <span className="font-display tabular-score text-[var(--kb-muted)]">0 pts</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
