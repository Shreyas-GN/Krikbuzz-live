import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { CompetitionTable, LeaderBatter, LeaderBowler, TeamStandingRow } from '../../types';
import { teamBrand } from '../../utils/teams';
import { CompetitionChips, COMPETITION_CHIPS } from './CompetitionChips';
import { FormDots } from './FormDots';
import { StatTable } from '../ui/StatTable';
import { TeamMark } from './TeamMark';
import { Tabs } from '../ui/Tabs';

type View = 'table' | 'batting' | 'bowling';
const VIEWS: ReadonlyArray<{ key: View; label: string }> = [
  { key: 'table', label: 'Standings' },
  { key: 'batting', label: 'Batting' },
  { key: 'bowling', label: 'Bowling' },
];

interface StandingsPageProps {
  competition: string | null;
  onCompetition: (id: string) => void;
  onOpenTeam: (code: string) => void;
  onOpenPlayer: (team: string, slug: string) => void;
}

const DEFAULT_COMPETITION = COMPETITION_CHIPS[1].id as string;

/** Points table plus batting and bowling leaders for one competition. */
export function StandingsPage({ competition, onCompetition, onOpenTeam, onOpenPlayer }: StandingsPageProps) {
  const active = competition ?? DEFAULT_COMPETITION;
  const [view, setView] = useState<View>('table');
  const [table, setTable] = useState<CompetitionTable | null>(null);
  const [players, setPlayers] = useState<{ topBatters: LeaderBatter[]; topBowlers: LeaderBowler[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTable(null);
    setPlayers(null);
    setError(null);
    Promise.all([api.getSeries(active), api.getPlayers(active)])
      .then(([t, p]) => {
        if (cancelled) return;
        setTable(t);
        setPlayers(p);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load standings'));
    return () => {
      cancelled = true;
    };
  }, [active]);

  const teamCell = (code: string) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <TeamMark code={code} size="xs" />
      <span className="truncate font-semibold">{teamBrand(code).name}</span>
    </span>
  );

  const playerCell = (name: string, team?: string) => (
    <span className="flex min-w-0 items-center gap-2.5">
      {team && <TeamMark code={team} size="xs" />}
      <span className="truncate font-semibold">{name}</span>
    </span>
  );

  return (
    <div className="space-y-5">
      <CompetitionChips value={active} onChange={(id) => id && onCompetition(id)} includeAll={false} />
      <Tabs tabs={VIEWS} active={view} onChange={setView} label="Standings view" />

      {error && (
        <p role="alert" className="text-sm text-[var(--kb-red)]">
          {error}
        </p>
      )}
      {!error && !table && <div className="kb-skeleton h-64" />}

      {table && view === 'table' && (
        <>
          <p className="text-[13px] text-[var(--kb-muted)]">
            {table.seriesName} · {table.matchesCount} {table.matchesCount === 1 ? 'match' : 'matches'} played · win 2 pts, tie 1
          </p>
          <StatTable<TeamStandingRow>
            caption={`${table.seriesName} points table`}
            rows={table.standings}
            rowKey={(r) => r.team}
            onRowClick={(r) => onOpenTeam(r.team)}
            lead={{ label: 'Team', render: (r, i) => <span className="flex items-center gap-3"><span className="w-4 text-[var(--kb-muted)]">{i + 1}</span>{teamCell(r.team)}</span> }}
            columns={[
              { key: 'played', label: 'P', value: (r) => r.played, render: (r) => r.played },
              { key: 'won', label: 'W', value: (r) => r.won, render: (r) => r.won },
              { key: 'lost', label: 'L', value: (r) => r.lost, render: (r) => r.lost },
              { key: 'tied', label: 'T', value: (r) => r.tied, render: (r) => r.tied },
              { key: 'nrr', label: 'NRR', title: 'Net run rate', value: (r) => r.nrr, render: (r) => (r.nrr > 0 ? '+' : '') + r.nrr.toFixed(3) },
              { key: 'points', label: 'Pts', value: (r) => r.points, render: (r) => <strong>{r.points}</strong> },
              { key: 'form', label: 'Form', render: (r) => <FormDots form={r.form} /> },
            ]}
          />
        </>
      )}

      {players && view === 'batting' && (
        <StatTable<LeaderBatter>
          caption="Top run-scorers"
          rows={players.topBatters}
          rowKey={(r) => `${r.team}-${r.name}`}
          defaultSort="runs"
          onRowClick={(r) => r.team && r.slug && onOpenPlayer(r.team, r.slug)}
          empty="No innings played yet."
          lead={{ label: 'Player', render: (r) => playerCell(r.name, r.team) }}
          columns={[
            { key: 'inns', label: 'Inns', value: (r) => r.innings ?? null, render: (r) => r.innings ?? '–' },
            { key: 'runs', label: 'Runs', value: (r) => r.runs, render: (r) => r.runs },
            { key: 'hs', label: 'HS', render: (r) => r.highScore ?? '–' },
            { key: 'avg', label: 'Avg', value: (r) => r.average ?? null, render: (r) => r.average?.toFixed(1) ?? '–' },
            { key: 'sr', label: 'SR', value: (r) => r.strikeRate, render: (r) => r.strikeRate.toFixed(1) },
            { key: 'fours', label: '4s', value: (r) => r.fours, render: (r) => r.fours },
            { key: 'sixes', label: '6s', value: (r) => r.sixes, render: (r) => r.sixes },
          ]}
        />
      )}

      {players && view === 'bowling' && (
        <StatTable<LeaderBowler>
          caption="Top wicket-takers"
          rows={players.topBowlers}
          rowKey={(r) => `${r.team}-${r.name}`}
          defaultSort="wkts"
          ascending={['econ']}
          onRowClick={(r) => r.team && r.slug && onOpenPlayer(r.team, r.slug)}
          empty="No wickets yet."
          lead={{ label: 'Player', render: (r) => playerCell(r.name, r.team) }}
          columns={[
            { key: 'inns', label: 'Inns', value: (r) => r.innings ?? null, render: (r) => r.innings ?? '–' },
            { key: 'ov', label: 'Ov', value: (r) => r.legalBalls, render: (r) => r.overs },
            { key: 'wkts', label: 'Wkts', value: (r) => r.wickets, render: (r) => r.wickets },
            { key: 'best', label: 'Best', render: (r) => r.best ?? '–' },
            { key: 'econ', label: 'Econ', value: (r) => r.economy, render: (r) => r.economy.toFixed(2) },
          ]}
        />
      )}
    </div>
  );
}
