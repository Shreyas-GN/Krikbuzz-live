import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { MatchInfo, TeamPage } from '../../types';
import { teamBrand } from '../../utils/teams';
import { TeamMark } from '../tournament/TeamMark';

const ROLE: Record<string, string> = { BAT: 'Batter', WK: 'Keeper', AR: 'All-rounder', BOWL: 'Bowler' };

interface MatchSquadsProps {
  match: MatchInfo;
  onOpenPlayer: (team: string, slug: string) => void;
  onOpenTeam: (code: string) => void;
}

/** Both sides' playing XIs, in batting order, with reserves underneath. */
export function MatchSquads({ match, onOpenPlayer, onOpenTeam }: MatchSquadsProps) {
  const [teams, setTeams] = useState<TeamPage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTeams(null);
    setError(null);
    Promise.all([api.getTeam(match.team_a), api.getTeam(match.team_b)])
      .then((t) => !cancelled && setTeams(t))
      .catch(() => !cancelled && setError('Squads are not available for this match.'));
    return () => {
      cancelled = true;
    };
  }, [match.team_a, match.team_b]);

  if (error) return <p className="text-sm text-[var(--kb-muted)]">{error}</p>;
  if (!teams) return <div className="kb-skeleton h-64" />;

  return (
    <div className="grid gap-10 md:grid-cols-2">
      {teams.map((t) => {
        const xi = t.squad.filter((p) => p.inXI);
        const bench = t.squad.filter((p) => !p.inXI);
        return (
          <section key={t.team.code} aria-label={`${teamBrand(t.team.code).name} squad`}>
            <button type="button" onClick={() => onOpenTeam(t.team.code)} className="mb-3 flex items-center gap-3 text-left">
              <TeamMark code={t.team.code} size="sm" />
              <span className="text-[17px] font-semibold">{teamBrand(t.team.code).name}</span>
            </button>
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Playing XI</h3>
            <ol className="border-t border-[var(--kb-border-soft)]">
              {xi.map((p, i) => (
                <li key={p.slug}>
                  <button type="button" onClick={() => onOpenPlayer(t.team.code, p.slug)} className="kb-index-row grid-cols-[22px_1fr_auto] gap-x-2 px-1 py-2.5">
                    <span className="text-[12px] tabular-score text-[var(--kb-muted)]">{i + 1}</span>
                    <span className="truncate text-[15px] font-medium">
                      {p.name}
                      {p.captain && <span className="ml-2 text-[12px] font-bold text-[var(--kb-text-2)]">(c)</span>}
                      {p.keeper && <span className="ml-1 text-[12px] font-bold text-[var(--kb-text-2)]">†</span>}
                    </span>
                    <span className="text-[12px] text-[var(--kb-muted)]">{ROLE[p.role]}</span>
                  </button>
                </li>
              ))}
            </ol>
            {bench.length > 0 && (
              <p className="mt-3 text-[12px] leading-relaxed text-[var(--kb-muted)]">
                <span className="font-semibold text-[var(--kb-text-2)]">Reserves: </span>
                {bench.map((p) => p.name).join(', ')}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
