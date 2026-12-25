import { ChevronRight } from 'lucide-react';
import { TEAM_BRANDS } from '../../utils/teams';
import { TeamMark } from './TeamMark';

interface TeamsPageProps {
  onOpenTeam: (code: string) => void;
}

const GROUPS: Array<{ title: string; women: boolean }> = [
  { title: "Men's teams", women: false },
  { title: "Women's teams", women: true },
];

/** Every side in the tournament, men and women, as ruled rows. */
export function TeamsPage({ onOpenTeam }: TeamsPageProps) {
  const teams = Object.values(TEAM_BRANDS);
  return (
    <div className="grid gap-10 sm:grid-cols-2">
      {GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">{g.title}</h2>
          <ul className="border-t border-[var(--kb-border-soft)]">
            {teams
              .filter((t) => t.women === g.women)
              .map((t) => (
                <li key={t.code}>
                  <button type="button" onClick={() => onOpenTeam(t.code)} className="kb-index-row grid-cols-[auto_1fr_16px] gap-x-3 px-1 py-3">
                    <TeamMark code={t.code} size="sm" />
                    <span className="text-[16px] font-semibold">{t.name}</span>
                    <ChevronRight className="h-4 w-4 text-[var(--kb-muted)]" aria-hidden="true" />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
