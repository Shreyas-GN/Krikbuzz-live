import { useState } from 'react';
import type { Momentum } from '../../types';
import type { InningsBreakdown } from '../../utils/matchStats';
import { MatchGraphs } from './MatchGraphs';

interface MatchStatsTabsProps {
  innings1: InningsBreakdown;
  innings2: InningsBreakdown | null;
  activeInnings: number;
  momentum?: Momentum;
  strikerName?: string;
  /** Which sections this instance shows; the first is the default. All four when omitted. */
  sections?: StatsTab[];
  ariaLabel?: string;
}

type StatsTab = 'batting' | 'bowling' | 'overs' | 'graphs';

/** Statistics page: batting, bowling, overs and graphs behind a tab switcher. */
export function MatchStatsTabs({
  innings1,
  innings2,
  activeInnings,
  momentum,
  strikerName,
  sections = ['batting', 'bowling', 'overs', 'graphs'],
  ariaLabel = 'Match Statistics',
}: MatchStatsTabsProps) {
  const [tab, setTab] = useState<StatsTab>(sections[0]);
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(activeInnings === 2 ? 2 : 1);

  const viewInnings = selectedInnings === 2 && innings2 ? innings2 : innings1;

  const allTabs: Array<{ key: StatsTab; label: string }> = [
    { key: 'batting', label: 'Batting' },
    { key: 'bowling', label: 'Bowling' },
    { key: 'overs', label: 'Overs' },
    { key: 'graphs', label: 'Graphs' },
  ];
  const tabs = allTabs.filter((t) => sections.includes(t.key));
  const showHeader = tabs.length > 1 || Boolean(innings2 && tab !== 'graphs');

  const maxOverRuns = Math.max(12, ...viewInnings.overProgression.map((o) => o.runs));

  const segBtn = (active: boolean) =>
    `rounded-full px-4 py-2 text-[13px] font-bold transition-colors focus-visible:outline-2 ${
      active ? 'bg-[var(--kb-active-pill)] text-[var(--kb-text)] shadow-[inset_0_0_0_1px_var(--kb-border)]' : 'text-[var(--kb-muted)] hover:text-[var(--kb-text)]'
    }`;
  const th = 'kb-th py-2 font-medium';
  const num = 'font-score tabular-score py-2.5 text-right text-2xl';

  return (
    <section aria-label={ariaLabel}>
      {showHeader && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {tabs.length > 1 ? (
            <div role="tablist" aria-label="Scorecard sections" className="kb-segment inline-flex p-1">
              {tabs.map(({ key, label }) => (
                <button
                  key={key}
                  role="tab"
                  type="button"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={segBtn(tab === key)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}

          {innings2 && tab !== 'graphs' && (
            <div className="kb-segment inline-flex p-1">
              {([1, 2] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={viewInnings.innings === n}
                  onClick={() => setSelectedInnings(n)}
                  className={segBtn(viewInnings.innings === n)}
                >
                  {n === 1 ? innings1.battingTeam : innings2.battingTeam} · {n === 1 ? '1st' : '2nd'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div key={`${tab}-${viewInnings.innings}`} className="animate-panel-enter">
        {tab === 'batting' && (
          <div className="overflow-x-auto">
            {viewInnings.battingCard.length === 0 ? (
              <p className="border-t border-[var(--kb-border-soft)] py-8 text-sm text-[var(--kb-muted)]">
                Batting scorecard updates once deliveries are bowled.
              </p>
            ) : (
              <>
                <table className="kb-zebra w-full border-t border-[var(--kb-border-soft)] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--kb-line)]">
                      <th className={`${th} pl-3 pr-2`}>Batter</th>
                      <th className={`${th} px-2 text-right`}>R</th>
                      <th className={`${th} px-2 text-right`}>B</th>
                      <th className={`${th} hidden px-2 text-right sm:table-cell`}>4s</th>
                      <th className={`${th} hidden px-2 text-right sm:table-cell`}>6s</th>
                      <th className={`${th} pl-2 pr-3 text-right`}>SR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewInnings.battingCard.map((b) => {
                      const isStriker = viewInnings.innings === activeInnings && !b.out && b.name === strikerName;
                      return (
                        <tr key={b.name} className="kb-row">
                          <td className="py-2.5 pl-3 pr-2">
                            <span className={`font-semibold ${b.out ? 'text-[var(--kb-muted)]' : ''}`}>
                              {b.name}
                              {isStriker ? ' *' : ''}
                            </span>
                            <span className="kb-eyebrow ml-2">{b.out ? 'out' : 'not out'}</span>
                          </td>
                          <td className={`${num} px-2`}>{b.runs}</td>
                          <td className="font-display tabular-score px-2 py-2.5 text-right text-[var(--kb-text-2)]">{b.balls}</td>
                          <td className="font-display tabular-score hidden px-2 py-2.5 text-right text-[var(--kb-muted)] sm:table-cell">{b.fours}</td>
                          <td className="font-display tabular-score hidden px-2 py-2.5 text-right text-[var(--kb-muted)] sm:table-cell">{b.sixes}</td>
                          <td className="font-display tabular-score py-2.5 pl-2 pr-3 text-right text-[var(--kb-text-2)]">{b.strikeRate.toFixed(1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="mt-6 grid gap-6 border-t border-[var(--kb-line)] pt-4 md:grid-cols-[200px_1fr]">
                  <div>
                    <p className="kb-eyebrow">Extras</p>
                    <p className="font-score mt-1 text-5xl">{viewInnings.extras.total}</p>
                    <p className="kb-eyebrow mt-1">
                      wd {viewInnings.extras.wides} · nb {viewInnings.extras.noballs}
                    </p>
                  </div>

                  {viewInnings.fallOfWickets.length > 0 && (
                    <div>
                      <p className="kb-eyebrow mb-3">Fall of wickets</p>
                      <div className="relative mx-2 mb-7 h-6" aria-hidden="true">
                        <div className="absolute inset-x-0 top-3 h-0.5 bg-[var(--kb-line)]" />
                        {[0, 1, 2, 3, 4, 5].map((over) => (
                          <span
                            key={over}
                            className="kb-eyebrow absolute top-6 -translate-x-1/2"
                            style={{ left: `${(over / 5) * 100}%` }}
                          >
                            {over}
                          </span>
                        ))}
                        {viewInnings.fallOfWickets.map((f) => (
                          <span
                            key={f.wicketNum}
                            title={`${f.score}-${f.wicketNum} · ${f.batter} · over ${f.over}`}
                            className="font-display absolute top-0.5 flex h-5 w-5 -translate-x-1/2 items-center justify-center bg-[var(--kb-red)] text-[10px] font-bold text-white"
                            style={{ left: `${Math.min(100, (f.legalBalls / 30) * 100)}%` }}
                          >
                            {f.wicketNum}
                          </span>
                        ))}
                      </div>
                      <ol className="divide-y divide-[var(--kb-border-soft)] border-t border-[var(--kb-border-soft)] text-xs">
                        {viewInnings.fallOfWickets.map((f) => (
                          <li key={f.wicketNum} className="font-display tabular-score flex items-baseline gap-3 py-1.5">
                            <strong className="w-14 shrink-0">
                              {f.score}-{f.wicketNum}
                            </strong>
                            <span className="font-medium">{f.batter}</span>
                            <span className="kb-eyebrow ml-auto">
                              {f.over} ov{f.how ? ` · ${f.how}` : ''}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'bowling' && (
          <div className="overflow-x-auto">
            {viewInnings.bowlingCard.length === 0 ? (
              <p className="border-t border-[var(--kb-border-soft)] py-8 text-sm text-[var(--kb-muted)]">
                Bowling figures update once deliveries are bowled.
              </p>
            ) : (
              <table className="kb-zebra w-full border-t border-[var(--kb-border-soft)] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--kb-line)]">
                    <th className={`${th} pl-3 pr-2`}>Bowler</th>
                    <th className={`${th} px-2 text-right`}>O</th>
                    <th className={`${th} px-2 text-right`}>R</th>
                    <th className={`${th} px-2 text-right`}>W</th>
                    <th className={`${th} pl-2 pr-3 text-right`}>Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {viewInnings.bowlingCard.map((bw) => (
                    <tr key={bw.name} className="kb-row">
                      <td className="py-2.5 pl-3 pr-2 font-semibold">{bw.name}</td>
                      <td className="font-display tabular-score px-2 py-2.5 text-right text-[var(--kb-text-2)]">{bw.overs}</td>
                      <td className="font-display tabular-score px-2 py-2.5 text-right text-[var(--kb-text-2)]">{bw.runs}</td>
                      <td className={`${num} px-2 ${bw.wickets > 0 ? 'text-[var(--kb-red)]' : 'text-[var(--kb-muted)]'}`}>{bw.wickets}</td>
                      <td className="font-display tabular-score py-2.5 pl-2 pr-3 text-right text-[var(--kb-text-2)]">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'overs' && (
          <div className="border-t border-[var(--kb-border-soft)] pt-5">
            {viewInnings.overProgression.length > 0 && (
              <dl className="glass-panel mb-6 grid grid-cols-3 divide-x divide-[var(--kb-border-soft)]">
                {[
                  { label: 'Dot balls', value: `${viewInnings.insights.dotBallPct}%` },
                  { label: 'In boundaries', value: `${viewInnings.insights.boundaryPct}%` },
                  { label: 'Best over', value: viewInnings.insights.bestOver ? String(viewInnings.insights.bestOver.runs) : '—' },
                ].map((tile) => (
                  <div key={tile.label} className="px-3 py-3 sm:px-5">
                    <dd className="font-score text-5xl sm:text-6xl">{tile.value}</dd>
                    <dt className="kb-eyebrow mt-1">{tile.label}</dt>
                  </div>
                ))}
              </dl>
            )}
            {viewInnings.overProgression.length === 0 ? (
              <p className="py-2 text-sm text-[var(--kb-muted)]">Over-by-over progression will appear as overs are bowled.</p>
            ) : (
              <div className="flex h-56 items-stretch gap-2 sm:gap-4" role="img" aria-label="Runs per over">
                {viewInnings.overProgression.map((ov) => {
                  const pct = Math.max(6, Math.min(100, Math.round((ov.runs / maxOverRuns) * 100)));
                  return (
                    <div key={ov.overNum} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                      <span className="font-score text-3xl">
                        {ov.runs}
                        {ov.wickets > 0 && <span className="ml-1 align-top text-base text-[var(--kb-red)]">{ov.wickets}W</span>}
                      </span>
                      <div
                        className={`kb-bar w-full rounded-t-lg ${ov.wickets > 0 ? 'bg-[var(--kb-red)]' : 'bg-[var(--kb-gold)]'}`}
                        style={{ height: `${pct * 0.7}%` }}
                      />
                      <span className="kb-eyebrow w-full pt-1 text-center">Ov {ov.overNum}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'graphs' && (
          <MatchGraphs innings1={innings1} innings2={innings2} momentum={momentum} />
        )}
      </div>
    </section>
  );
}
