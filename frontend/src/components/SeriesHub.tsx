import { useEffect, useState } from 'react';
import { api } from '../api';
import type { PlayerBatterLeader, PlayerBowlerLeader, SeriesStanding } from '../types';
import { TeamMark } from './TeamMark';

/** Series page: points table and top performers. */
export function SeriesHub() {
  const [seriesName, setSeriesName] = useState('Krikbuzz T20 International Series');
  const [standings, setStandings] = useState<SeriesStanding[]>([]);
  const [topBatters, setTopBatters] = useState<PlayerBatterLeader[]>([]);
  const [topBowlers, setTopBowlers] = useState<PlayerBowlerLeader[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [seriesRes, playersRes] = await Promise.all([api.getSeries(), api.getPlayers()]);
        if (cancelled) return;
        setSeriesName(seriesRes.seriesName);
        setStandings(seriesRes.standings);
        setTopBatters(playersRes.topBatters);
        setTopBowlers(playersRes.topBowlers);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load series data');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const maxPoints = standings.reduce((max, row) => Math.max(max, row.points), 0);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="kb-skeleton h-56 !rounded-[14px]" />
        <div className="kb-skeleton h-56 !rounded-[14px]" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="glass-panel p-6 text-xs text-[var(--kb-red)]">
        {error}
      </div>
    );
  }

  return (
    <div className="kb-stagger space-y-6">
      {/* Series Points Table */}
      <section aria-label="Series Points Table" className="glass-panel overflow-hidden">
        <div className="border-b border-[var(--kb-border-soft)] bg-[var(--kb-surface-tint)] px-5 py-3.5">
          <h2 className="kb-eyebrow flex items-center gap-1.5 !text-[var(--kb-text)]">
            <span>{seriesName} · Points Table</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--kb-muted)]">
            Updated from completed and ongoing matches
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--kb-border-soft)] kb-th">
                <th className="py-3 pl-5 pr-2 font-semibold">#</th>
                <th className="px-2 py-3 font-semibold">Team</th>
                <th className="px-2 py-3 text-right font-semibold">P</th>
                <th className="px-2 py-3 text-right font-semibold">W</th>
                <th className="px-2 py-3 text-right font-semibold">L</th>
                <th className="px-2 py-3 text-right font-semibold">NRR</th>
                <th className="py-3 pl-2 pr-5 text-right font-semibold">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kb-border-soft)]">
              {standings.map((row, idx) => (
                <tr key={row.team} className="kb-row transition-colors hover:bg-[var(--kb-surface-tint)]">
                  <td className="font-display tabular-score py-3 pl-5 pr-2 text-[var(--kb-muted)]">
                    {idx + 1}
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="scale-75 -my-2">
                        <TeamMark code={row.team} />
                      </div>
                      <span className="font-display font-semibold text-[var(--kb-text)]">{row.team}</span>
                    </div>
                    <div className="kb-meter mt-1.5 ml-[38px] max-w-[120px]" aria-hidden="true">
                      <span style={{ width: `${maxPoints > 0 ? Math.round((row.points / maxPoints) * 100) : 0}%` }} />
                    </div>
                  </td>
                  <td className="font-display tabular-score px-2 py-3 text-right text-[var(--kb-text-2)]">
                    {row.played}
                  </td>
                  <td className="font-display tabular-score px-2 py-3 text-right text-[var(--kb-text-2)]">
                    {row.won}
                  </td>
                  <td className="font-display tabular-score px-2 py-3 text-right text-[var(--kb-text-2)]">
                    {row.lost}
                  </td>
                  <td
                    className={`font-display tabular-score px-2 py-3 text-right font-semibold ${
                      row.nrr >= 0 ? 'text-[var(--kb-green)]' : 'text-[var(--kb-red)]'
                    }`}
                  >
                    {row.nrr >= 0 ? `+${row.nrr.toFixed(2)}` : row.nrr.toFixed(2)}
                  </td>
                  <td className="font-display tabular-score py-3 pl-2 pr-5 text-right font-bold text-[var(--kb-text)]">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Player Statistics Leaders */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section aria-label="Top Run Scorers" className="glass-panel overflow-hidden">
          <div className="border-b border-[var(--kb-border-soft)] bg-[var(--kb-surface-tint)] px-5 py-3">
            <h3 className="kb-eyebrow flex items-center gap-1.5 !text-[var(--kb-text)]">
              <span>Top Run Scorers</span>
            </h3>
          </div>
          {topBatters.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[var(--kb-muted)]">
              No batting records yet.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--kb-border-soft)] kb-th">
                  <th className="py-2.5 pl-5 pr-2 font-semibold">Batter</th>
                  <th className="px-2 py-2.5 text-right font-semibold">R</th>
                  <th className="px-2 py-2.5 text-right font-semibold">B</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-semibold">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kb-border-soft)]">
                {topBatters.map((b) => (
                  <tr key={b.name} className="kb-row transition-colors hover:bg-[var(--kb-surface-tint)]">
                    <td className="py-2.5 pl-5 pr-2 font-medium text-[var(--kb-text)]">{b.name}</td>
                    <td className="font-display tabular-score px-2 py-2.5 text-right font-bold text-[var(--kb-green)]">
                      {b.runs}
                    </td>
                    <td className="font-display tabular-score px-2 py-2.5 text-right text-[var(--kb-text-2)]">
                      {b.balls}
                    </td>
                    <td className="font-display tabular-score py-2.5 pl-2 pr-5 text-right text-[var(--kb-text-2)]">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-label="Top Wicket Takers" className="glass-panel overflow-hidden">
          <div className="border-b border-[var(--kb-border-soft)] bg-[var(--kb-surface-tint)] px-5 py-3">
            <h3 className="kb-eyebrow flex items-center gap-1.5 !text-[var(--kb-text)]">
              <span>Top Wicket Takers</span>
            </h3>
          </div>
          {topBowlers.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-[var(--kb-muted)]">
              No bowling records yet.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--kb-border-soft)] kb-th">
                  <th className="py-2.5 pl-5 pr-2 font-semibold">Bowler</th>
                  <th className="px-2 py-2.5 text-right font-semibold">W</th>
                  <th className="px-2 py-2.5 text-right font-semibold">O</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-semibold">ECON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kb-border-soft)]">
                {topBowlers.map((bw) => (
                  <tr key={bw.name} className="kb-row transition-colors hover:bg-[var(--kb-surface-tint)]">
                    <td className="py-2.5 pl-5 pr-2 font-medium text-[var(--kb-text)]">{bw.name}</td>
                    <td className="font-display tabular-score px-2 py-2.5 text-right font-bold text-[var(--kb-red)]">
                      {bw.wickets}
                    </td>
                    <td className="font-display tabular-score px-2 py-2.5 text-right text-[var(--kb-text-2)]">
                      {bw.overs}
                    </td>
                    <td className="font-display tabular-score py-2.5 pl-2 pr-5 text-right text-[var(--kb-text-2)]">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

