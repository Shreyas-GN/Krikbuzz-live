import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { api } from '../../api';
import type { SquadPlayer, TeamPage as TeamPageData, TeamStandingRow } from '../../types';
import { teamBrand } from '../../utils/teams';
import type { TeamTab } from '../../utils/useRoute';
import { FormDots } from './FormDots';
import { MatchRow, rowFromFixture } from '../match/MatchRow';
import { StatTable } from '../ui/StatTable';
import { Tabs } from '../ui/Tabs';
import { TeamMark } from './TeamMark';

const TABS: ReadonlyArray<{ key: TeamTab; label: string }> = [
  { key: 'schedule', label: 'Schedule' },
  { key: 'standings', label: 'Standings' },
  { key: 'stats', label: 'Stats' },
  { key: 'squad', label: 'Squad' },
];

const ROLE_GROUPS: Array<{ role: SquadPlayer['role']; title: string }> = [
  { role: 'BAT', title: 'Batters' },
  { role: 'WK', title: 'Wicketkeepers' },
  { role: 'AR', title: 'All-rounders' },
  { role: 'BOWL', title: 'Bowlers' },
];

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4] ?? 'th'}`;

interface TeamPageProps {
  code: string;
  tab: TeamTab;
  onTab: (tab: TeamTab) => void;
  onBack: () => void;
  onOpenMatch: (id: string) => void;
  onOpenTeam: (code: string) => void;
  onOpenPlayer: (team: string, slug: string) => void;
  onOpenStandings: (competition: string) => void;
}

export function TeamPage({ code, tab, onTab, onBack, onOpenMatch, onOpenTeam, onOpenPlayer, onOpenStandings }: TeamPageProps) {
  const [data, setData] = useState<TeamPageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statView, setStatView] = useState<'batting' | 'bowling'>('batting');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    api
      .getTeam(code)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load team'));
    return () => {
      cancelled = true;
    };
  }, [code]);

  const brand = teamBrand(code);

  return (
    <div>
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--kb-muted)] hover:text-[var(--kb-text)]">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Teams
      </button>

      <header className="flex items-center gap-4 border-t-[3px] pt-5" style={{ borderColor: brand.color }}>
        <TeamMark code={code} size="lg" />
        <div className="min-w-0">
          <h1 className="kb-display text-[32px] sm:text-[40px]">{brand.name}</h1>
          {data && (
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-[var(--kb-text-2)]">
              {data.standings.map((s) => (
                <button key={s.competition.id} type="button" onClick={() => onOpenStandings(s.competition.id)} className="hover:underline">
                  {s.position ? `${ordinal(s.position)} of ${s.size}` : 'Unranked'} · {s.competition.name}
                  {s.row ? ` · ${s.row.won}-${s.row.lost}${s.row.tied ? `-${s.row.tied}` : ''}` : ''}
                </button>
              ))}
            </p>
          )}
        </div>
      </header>

      <div className="mt-6">
        <Tabs tabs={TABS} active={tab} onChange={onTab} label="Team sections" />
      </div>

      <div className="mt-6">
        {error && (
          <p role="alert" className="text-sm text-[var(--kb-red)]">
            {error}
          </p>
        )}
        {!error && !data && <div className="kb-skeleton h-64" />}

        {data && tab === 'schedule' && (
          <div className="space-y-8">
            {data.upcoming.length > 0 && (
              <section aria-label="Upcoming">
                <h2 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Upcoming</h2>
                <ul className="border-t border-[var(--kb-border-soft)]">
                  {data.upcoming.map((f) => (
                    <li key={f.id}>
                      <MatchRow row={rowFromFixture(f)} onOpen={() => onOpenMatch(f.id)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-label="Results">
              <h2 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Results</h2>
              {data.results.length === 0 ? (
                <p className="py-6 text-sm text-[var(--kb-muted)]">No completed matches yet.</p>
              ) : (
                <ul className="border-t border-[var(--kb-border-soft)]">
                  {data.results.map((f) => (
                    <li key={f.id}>
                      <MatchRow row={rowFromFixture(f)} onOpen={() => onOpenMatch(f.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {data && tab === 'standings' && (
          <div className="space-y-8">
            {data.standings.map((s) => (
              <section key={s.competition.id} aria-label={s.competition.name}>
                <h2 className="mb-2 text-[15px] font-semibold">{s.competition.name}</h2>
                {s.row ? (
                  <StatTable<TeamStandingRow>
                    caption={`${brand.name} in ${s.competition.name}`}
                    rows={[s.row]}
                    rowKey={(r) => r.team}
                    lead={{ label: 'Team', render: () => <span className="font-semibold">{s.position ? ordinal(s.position) : '–'} of {s.size}</span> }}
                    columns={[
                      { key: 'p', label: 'P', render: (r) => r.played },
                      { key: 'w', label: 'W', render: (r) => r.won },
                      { key: 'l', label: 'L', render: (r) => r.lost },
                      { key: 't', label: 'T', render: (r) => r.tied },
                      { key: 'nrr', label: 'NRR', render: (r) => (r.nrr > 0 ? '+' : '') + r.nrr.toFixed(3) },
                      { key: 'pts', label: 'Pts', render: (r) => <strong>{r.points}</strong> },
                      { key: 'form', label: 'Form', render: (r) => <FormDots form={r.form} /> },
                    ]}
                  />
                ) : (
                  <p className="text-sm text-[var(--kb-muted)]">No matches played yet.</p>
                )}
                <button type="button" onClick={() => onOpenStandings(s.competition.id)} className="mt-3 text-[13px] font-semibold text-[var(--kb-text-2)] hover:underline">
                  Full table
                </button>
              </section>
            ))}
          </div>
        )}

        {data && tab === 'stats' && (
          <div className="space-y-4">
            <div role="group" aria-label="Stat type" className="flex gap-2">
              {(['batting', 'bowling'] as const).map((v) => (
                <button key={v} type="button" className="kb-chip" aria-pressed={statView === v} onClick={() => setStatView(v)}>
                  {v === 'batting' ? 'Batting' : 'Bowling'}
                </button>
              ))}
            </div>
            {statView === 'batting' ? (
              <StatTable<SquadPlayer>
                caption={`${brand.name} batting`}
                rows={data.squad.filter((p) => p.batting.innings > 0)}
                rowKey={(p) => p.slug}
                defaultSort="runs"
                onRowClick={(p) => onOpenPlayer(code, p.slug)}
                empty="No innings played yet."
                lead={{ label: 'Player', render: (p) => <span className="font-semibold">{p.name}</span> }}
                columns={[
                  { key: 'inns', label: 'Inns', value: (p) => p.batting.innings, render: (p) => p.batting.innings },
                  { key: 'runs', label: 'Runs', value: (p) => p.batting.runs, render: (p) => p.batting.runs },
                  { key: 'hs', label: 'HS', render: (p) => p.batting.highScore },
                  { key: 'avg', label: 'Avg', value: (p) => p.batting.average, render: (p) => p.batting.average?.toFixed(1) ?? '–' },
                  { key: 'sr', label: 'SR', value: (p) => p.batting.strikeRate, render: (p) => p.batting.strikeRate.toFixed(1) },
                  { key: '4s', label: '4s', value: (p) => p.batting.fours, render: (p) => p.batting.fours },
                  { key: '6s', label: '6s', value: (p) => p.batting.sixes, render: (p) => p.batting.sixes },
                ]}
              />
            ) : (
              <StatTable<SquadPlayer>
                caption={`${brand.name} bowling`}
                rows={data.squad.filter((p) => p.bowling_stats.innings > 0)}
                rowKey={(p) => p.slug}
                defaultSort="wkts"
                ascending={['econ']}
                onRowClick={(p) => onOpenPlayer(code, p.slug)}
                empty="No bowling yet."
                lead={{ label: 'Player', render: (p) => <span className="font-semibold">{p.name}</span> }}
                columns={[
                  { key: 'inns', label: 'Inns', value: (p) => p.bowling_stats.innings, render: (p) => p.bowling_stats.innings },
                  { key: 'ov', label: 'Ov', value: (p) => p.bowling_stats.legalBalls, render: (p) => p.bowling_stats.overs },
                  { key: 'wkts', label: 'Wkts', value: (p) => p.bowling_stats.wickets, render: (p) => p.bowling_stats.wickets },
                  { key: 'best', label: 'Best', render: (p) => p.bowling_stats.best },
                  { key: 'econ', label: 'Econ', value: (p) => p.bowling_stats.economy, render: (p) => p.bowling_stats.economy.toFixed(2) },
                ]}
              />
            )}
          </div>
        )}

        {data && tab === 'squad' && (
          <div className="space-y-8">
            {ROLE_GROUPS.map((g) => {
              const players = data.squad.filter((p) => p.role === g.role);
              if (players.length === 0) return null;
              return (
                <section key={g.role} aria-label={g.title}>
                  <h2 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">{g.title}</h2>
                  <ul className="border-t border-[var(--kb-border-soft)]">
                    {players.map((p) => (
                      <li key={p.slug}>
                        <button type="button" onClick={() => onOpenPlayer(code, p.slug)} className="kb-index-row grid-cols-[1fr_auto] gap-x-3 px-1 py-3">
                          <span className="min-w-0">
                            <span className="block truncate text-[15px] font-semibold">
                              {p.name}
                              {p.captain && <span className="ml-2 text-[12px] font-bold text-[var(--kb-text-2)]">(c)</span>}
                              {p.keeper && <span className="ml-1 text-[12px] font-bold text-[var(--kb-text-2)]">†</span>}
                            </span>
                            <span className="block truncate text-[12px] text-[var(--kb-muted)]">
                              {p.battingHand} bat{p.role !== 'BAT' && p.role !== 'WK' ? ` · ${p.bowlingLabel}` : ''}
                            </span>
                          </span>
                          <span className="flex items-center gap-3 text-[12px] tabular-score text-[var(--kb-text-2)]">
                            {p.batting.innings > 0 && <span>{p.batting.runs} runs</span>}
                            {p.bowling_stats.innings > 0 && <span>{p.bowling_stats.wickets} wkts</span>}
                            {!p.inXI && <span className="kb-pill">Reserve</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            <p className="text-[12px] text-[var(--kb-muted)]">(c) captain · † wicketkeeper. Stats come from matches played on Krikbuzz.</p>
          </div>
        )}
      </div>
    </div>
  );
}
