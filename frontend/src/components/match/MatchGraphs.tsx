import type { Momentum } from '../../types';
import type { InningsBreakdown } from '../../utils/matchStats';

interface MatchGraphsProps {
  innings1: InningsBreakdown;
  innings2: InningsBreakdown | null;
  momentum?: Momentum;
}

/** Runs-per-over and momentum charts for both innings (plain SVG, no chart library). */
export function MatchGraphs({ innings1, innings2, momentum }: MatchGraphsProps) {
  const maxOverRuns = Math.max(
    12,
    ...innings1.overProgression.map((o) => o.runs),
    ...(innings2?.overProgression.map((o) => o.runs) ?? [])
  );

  const maxCumulative = Math.max(
    20,
    ...(innings1.overProgression.map((o) => o.cumulativeRuns)),
    ...(innings2?.overProgression.map((o) => o.cumulativeRuns) ?? [])
  );

  const totalOvers = Math.max(
    5,
    innings1.overProgression.length,
    innings2?.overProgression.length ?? 0
  );

  const svgW = 360;
  const svgH = 130;
  const padX = 24;
  const padY = 14;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  function toPoints(items: Array<{ overNum: number; cumulativeRuns: number }>) {
    if (items.length === 0) return '';
    const pts = [`${padX},${svgH - padY}`];
    for (const item of items) {
      const x = padX + (item.overNum / totalOvers) * plotW;
      const y = svgH - padY - (item.cumulativeRuns / maxCumulative) * plotH;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }

  const inn1Points = toPoints(innings1.overProgression);
  const inn2Points = innings2 ? toPoints(innings2.overProgression) : '';

  return (
    <div className="space-y-5 p-5">
      {/* Win / Momentum Meter */}
      {momentum && (
        <div className="glass-subpanel rounded-xl p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-display font-bold text-[var(--kb-text)]">
              {momentum.battingTeam}{' '}
              <span className="tabular-score text-[var(--kb-green)]">{momentum.batting}%</span>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--kb-muted)]">
              Live Momentum
            </span>
            <span className="font-display font-bold text-[var(--kb-text)]">
              <span className="tabular-score text-[var(--kb-amber)]">{momentum.bowling}%</span>{' '}
              {momentum.bowlingTeam}
            </span>
          </div>
          <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-xl bg-[var(--kb-surface-hover)]">
            <div
              className="h-full bg-[var(--kb-green)] transition-all duration-500"
              style={{ width: `${momentum.batting}%` }}
            />
            <div
              className="h-full bg-[var(--kb-amber)] transition-all duration-500"
              style={{ width: `${momentum.bowling}%` }}
            />
          </div>
        </div>
      )}

      {/* Worm Chart (Cumulative Runs) */}
      <div className="glass-subpanel rounded-xl p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--kb-text)]">
            Run Progression (Worm)
          </h3>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--kb-text-2)]">
              <span className="h-2 w-2 rounded-full bg-[var(--kb-green)]" />
              {innings1.battingTeam} (Inn 1)
            </span>
            {innings2 && (
              <span className="inline-flex items-center gap-1.5 text-[var(--kb-text-2)]">
                <span className="h-2 w-2 rounded-full bg-[var(--kb-amber)]" />
                {innings2.battingTeam} (Inn 2)
              </span>
            )}
          </div>
        </div>

        {innings1.overProgression.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--kb-muted)]">
            Progression graph updates as overs are bowled.
          </p>
        ) : (
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full overflow-visible">
            {[0.25, 0.5, 0.75, 1].map((frac) => {
              const y = svgH - padY - frac * plotH;
              return (
                <line
                  key={frac}
                  x1={padX}
                  y1={y}
                  x2={svgW - padX}
                  y2={y}
                  stroke="var(--kb-border-soft)"
                  strokeDasharray="3 3"
                />
              );
            })}
            <line
              x1={padX}
              y1={svgH - padY}
              x2={svgW - padX}
              y2={svgH - padY}
              stroke="var(--kb-border)"
            />

            {inn1Points && (
              <polyline
                fill="none"
                stroke="var(--kb-green)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={inn1Points}
              />
            )}
            {inn2Points && (
              <polyline
                fill="none"
                stroke="var(--kb-amber)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={inn2Points}
              />
            )}

            {Array.from({ length: totalOvers }).map((_, idx) => {
              const ov = idx + 1;
              const x = padX + (ov / totalOvers) * plotW;
              return (
                <text
                  key={ov}
                  x={x}
                  y={svgH - 1}
                  textAnchor="middle"
                  fill="var(--kb-muted)"
                  fontSize="9"
                >
                  Ov {ov}
                </text>
              );
            })}
          </svg>
        )}
      </div>

      {/* Manhattan Chart (Runs per Over) */}
      <div className="glass-subpanel rounded-xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--kb-text)]">
            Manhattan (Runs / Over)
          </h3>
          <span className="text-[11px] text-[var(--kb-muted)]">
            {innings2 ? `${innings2.battingTeam} vs ${innings1.battingTeam}` : innings1.battingTeam}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-2 pt-2">
          {Array.from({ length: totalOvers }).map((_, idx) => {
            const ovNum = idx + 1;
            const o1 = innings1.overProgression.find((o) => o.overNum === ovNum);
            const o2 = innings2?.overProgression.find((o) => o.overNum === ovNum);
            const h1 = o1 ? Math.max(8, Math.round((o1.runs / maxOverRuns) * 76)) : 0;
            const h2 = o2 ? Math.max(8, Math.round((o2.runs / maxOverRuns) * 76)) : 0;

            return (
              <div key={ovNum} className="flex flex-col items-center gap-1.5">
                <div className="flex h-20 items-end gap-1">
                  {o1 ? (
                    <div className="flex flex-col items-center gap-0.5">
                      <span className="font-display tabular-score text-[10px] font-semibold text-[var(--kb-green)]">
                        {o1.runs}
                      </span>
                      <div
                        className="w-3.5 rounded-t-md bg-[var(--kb-green)]/85 transition-all duration-300"
                        style={{ height: `${h1}px` }}
                      />
                    </div>
                  ) : (
                    <div className="h-1 w-3.5 rounded bg-[var(--kb-surface-hover)]" />
                  )}

                  {innings2 &&
                    (o2 ? (
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="font-display tabular-score text-[10px] font-semibold text-[var(--kb-green)]">
                          {o2.runs}
                        </span>
                        <div
                          className={`w-3.5 rounded-t-md transition-all duration-300 ${
                            o2.wickets > 0 ? 'bg-[var(--kb-red)]' : 'bg-[var(--kb-green)]'
                          }`}
                          style={{ height: `${h2}px` }}
                        />
                      </div>
                    ) : (
                      <div className="h-1 w-3.5 rounded bg-[var(--kb-surface-hover)]" />
                    ))}
                </div>
                <span className="font-display tabular-score text-[10px] text-[var(--kb-muted)]">
                  Ov {ovNum}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

