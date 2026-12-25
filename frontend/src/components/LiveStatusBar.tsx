import type { Scorecard } from '../types';

interface LiveStatusBarProps {
  scorecard: Scorecard | null;
  battingTeam: string;
  maxOvers: number;
}

/** Floating "where are we" bar: current over, balls left and innings progress. */
export function LiveStatusBar({ scorecard, battingTeam, maxOvers }: LiveStatusBarProps) {
  if (!scorecard) return null;
  const maxBalls = maxOvers * 6;
  const left = Math.max(0, maxBalls - scorecard.legalBalls);
  const pct = Math.min(100, Math.round((scorecard.legalBalls / maxBalls) * 100));
  const inOver = scorecard.thisOver?.length ?? 0;
  const over = scorecard.thisOverNum ?? scorecard.currentOver ?? 1;

  return (
    <div
      role="status"
      aria-label="Innings progress"
      className="kb-status pointer-events-none fixed left-1/2 z-30 w-[min(560px,calc(100%-24px))] -translate-x-1/2 px-5 pb-3.5 pt-3 text-center bottom-[88px] lg:bottom-5"
    >
      <p className="text-[15px] font-bold">
        Over {over} · {inOver} {inOver === 1 ? 'ball' : 'balls'}
      </p>
      <p className="text-[13px] font-semibold text-[var(--kb-muted)]">
        {battingTeam} batting · {left} {left === 1 ? 'ball' : 'balls'} left
      </p>
      <div className="kb-prog mt-2.5">
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
