import { Check, Target } from 'lucide-react';
import type { Scorecard } from '../../types';
import { bucketLabel } from '../../utils/formats';

interface LiveStatusBarProps {
  /** Only while a match is live on a page that shows it. */
  visible: boolean;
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
  visible,
  scorecard,
  battingTeam,
  maxOvers,
  predictOver,
  lockedBucket,
  onPredict,
}: LiveStatusBarProps) {
  if (!scorecard || !visible) return null;
  const maxBalls = maxOvers * 6;
  const left = Math.max(0, maxBalls - scorecard.legalBalls);
  const pct = Math.min(100, Math.round((scorecard.legalBalls / maxBalls) * 100));
  const inOver = scorecard.thisOver?.length ?? 0;
  const over = scorecard.thisOverNum ?? scorecard.currentOver ?? 1;

  return (
    <div
      role="region"
      aria-label="Innings progress"
      className="kb-status fixed inset-x-3 bottom-[calc(62px+env(safe-area-inset-bottom))] z-30 lg:inset-x-auto lg:bottom-4 lg:left-1/2 lg:w-[min(1076px,calc(100%-3rem))] lg:-translate-x-1/2"
    >
      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">
            Over {over} · {inOver} {inOver === 1 ? 'ball' : 'balls'} · {battingTeam} batting
          </p>
          <p className="truncate text-[12px] text-[var(--kb-muted)]">
            {left} {left === 1 ? 'ball' : 'balls'} left in the innings
          </p>
          <div className="kb-prog mt-1.5">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      <button
        type="button"
        onClick={onPredict}
        data-locked={lockedBucket !== null}
        className="kb-predict-bar flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kb-text)]"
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
    </div>
  );
}
