import { useEffect, useState } from 'react';
import { ArrowUpRight, Flame, Trophy, X } from 'lucide-react';
import { bucketLabel } from '../../utils/formats';
import { Confetti } from './Confetti';

export interface OverResult {
  /** Points won for the over: 10 exact, 3 adjacent, 0 miss. */
  points: number;
  innings: number;
  over: number;
  /** The range the fan picked. */
  bucket: string;
  actualRuns: number;
  /** Consecutive scoring picks including this one (0 after a miss). */
  streak: number;
  /** The fan's place on the match leaderboard, when they appear on it. */
  rank: number | null;
  totalPoints: number | null;
}

interface OverResultToastProps {
  result: OverResult;
  onClose: () => void;
  onOpenLeaderboard: () => void;
}

const AUTO_CLOSE_MS = { exact: 9000, close: 6000, miss: 4500 } as const;

/** Counts from 0 to `target` so the points land with a bit of drama. */
function useCountUp(target: number, durationMs = 700) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return undefined;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);
  return value;
}

/**
 * Result card shown when an over the fan predicted gets scored. An exact call gets the full celebration
 * (confetti, count-up, streak, rank); an adjacent one a lighter nudge; a miss stays quiet and points ahead.
 */
export function OverResultToast({ result, onClose, onOpenLeaderboard }: OverResultToastProps) {
  const tier = result.points >= 10 ? 'exact' : result.points > 0 ? 'close' : 'miss';
  const shownPoints = useCountUp(result.points);

  useEffect(() => {
    const timer = setTimeout(onClose, AUTO_CLOSE_MS[tier]);
    return () => clearTimeout(timer);
  }, [tier, onClose]);

  const title = tier === 'exact' ? 'Called it!' : tier === 'close' ? 'So close' : 'Not this time';

  return (
    <>
      {tier === 'exact' && <Confetti />}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(70px+env(safe-area-inset-bottom))] z-[61] flex justify-center px-3 sm:bottom-6">
        <section
          role="status"
          aria-live="polite"
          data-tier={tier}
          className="kb-result animate-modal-in pointer-events-auto relative w-full max-w-[420px] overflow-hidden"
        >
          <button type="button" onClick={onClose} aria-label="Dismiss" className="kb-icon-btn absolute right-2 top-2">
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-4">
            <div className="kb-result-points" aria-hidden="true">
              <span className="font-score tabular-score">{tier === 'miss' ? '0' : `+${shownPoints}`}</span>
              <span className="kb-eyebrow">pts</span>
            </div>
            <div className="min-w-0 flex-1 pr-7">
              <p className="kb-eyebrow">Over {result.over} · Innings {result.innings}</p>
              <h2 className="font-display mt-0.5 text-[22px] font-semibold leading-tight tracking-[-0.02em]">{title}</h2>
              <p className="mt-0.5 text-[13px] leading-snug text-[var(--kb-text-2)]">
                It went for <strong className="text-[var(--kb-text)]">{result.actualRuns} runs</strong>. You picked{' '}
                {bucketLabel(result.bucket)}.
              </p>
            </div>
          </div>

          {(result.streak >= 2 || result.rank) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {result.streak >= 2 && (
                <span className="kb-chip">
                  <Flame className="h-3.5 w-3.5 text-[var(--kb-gold)]" aria-hidden="true" />
                  {result.streak} in a row
                </span>
              )}
              {result.rank && (
                <span className="kb-chip">
                  <Trophy className="h-3.5 w-3.5 text-[var(--kb-gold)]" aria-hidden="true" />#{result.rank}
                  {result.totalPoints !== null && ` · ${result.totalPoints} pts`}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLeaderboard();
            }}
            className="kb-btn kb-btn-secondary mt-3 min-h-[44px] w-full"
          >
            See the leaderboard
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      </div>
    </>
  );
}
