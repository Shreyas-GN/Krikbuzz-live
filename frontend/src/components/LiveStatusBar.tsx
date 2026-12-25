import { Check, Target } from 'lucide-react';
import type { Scorecard } from '../types';
import { bucketLabel } from '../utils/formats';

interface LiveStatusBarProps {
  scorecard: Scorecard | null;
  battingTeam: string;
  maxOvers: number;
  /** Over open for predictions. */
  predictOver: number;
  /** The fan's locked range for that over, or null while it is still open to them. */
  lockedBucket: string | null;
  onPredict: () => void;
}

/** Fixed "where are we" bar: current over, balls left, innings progress and the always-there predict button. */
export function LiveStatusBar({
  scorecard,
  battingTeam,
  maxOvers,
  predictOver,
  lockedBucket,
  onPredict,
}: LiveStatusBarProps) {
  if (!scorecard) return null;
  const maxBalls = maxOvers * 6;
  const left = Math.max(0, maxBalls - scorecard.legalBalls);
  const pct = Math.min(100, Math.round((scorecard.legalBalls / maxBalls) * 100));
  const inOver = scorecard.thisOver?.length ?? 0;
  const over = scorecard.thisOverNum ?? scorecard.currentOver ?? 1;

  return (
    <div
      role="region"
      aria-label="Innings progress"
      className="kb-status pointer-events-none fixed left-1/2 z-30 flex w-[min(560px,calc(100%-24px))] -translate-x-1/2 items-center gap-3 py-3 pl-5 pr-3 bottom-[88px] lg:bottom-5"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold">
          Over {over} · {inOver} {inOver === 1 ? 'ball' : 'balls'}
        </p>
        <p className="truncate text-[13px] font-semibold text-[var(--kb-muted)]">
          {battingTeam} batting · {left} {left === 1 ? 'ball' : 'balls'} left
        </p>
        <div className="kb-prog mt-2">
          <i style={{ width: `${pct}%` }} />
        </div>
      </div>
      <button
        type="button"
        onClick={onPredict}
        data-locked={lockedBucket !== null}
        className="kb-predict-bar pointer-events-auto flex min-h-[48px] shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kb-text)]"
      >
        {lockedBucket !== null ? (
          <>
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>
              Over {predictOver}: {bucketLabel(lockedBucket)}
            </span>
          </>
        ) : (
          <>
            <Target className="h-4 w-4" aria-hidden="true" />
            <span>Predict over {predictOver}</span>
          </>
        )}
      </button>
    </div>
  );
}
