interface MomentumSparklineProps {
  trail: number[];
  battingTeam: string;
}

const WIDTH = 100;
const HEIGHT = 28;

/** Tiny SVG line of recent over run totals, coloured by the batting team. */
export function MomentumSparkline({ trail, battingTeam }: MomentumSparklineProps) {
  if (trail.length < 2) return null;

  const current = trail[trail.length - 1];
  const delta = current - trail[Math.max(0, trail.length - 7)];
  const trend = delta > 2 ? 'rising' : delta < -2 ? 'falling' : 'steady';
  const points = trail
    .map((v, i) => `${((i / (trail.length - 1)) * WIDTH).toFixed(2)},${(HEIGHT - (v / 100) * HEIGHT).toFixed(2)}`)
    .join(' ');

  return (
    <div className="mt-3 flex items-center gap-3">
      <div className="shrink-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--kb-muted)]">Momentum</p>
        <p className="font-display tabular-score text-sm font-bold text-[var(--kb-text)]">
          {battingTeam} {current}%
        </p>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${battingTeam} momentum ${current} percent, ${trend} over the last six balls`}
        className="h-8 min-w-0 flex-1"
      >
        <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} stroke="var(--kb-border)" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        <polyline
          points={points}
          fill="none"
          stroke={current >= 50 ? 'var(--kb-green)' : 'var(--kb-amber)'}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="hidden text-[10px] text-[var(--kb-muted)] sm:block">model estimate</span>
    </div>
  );
}
