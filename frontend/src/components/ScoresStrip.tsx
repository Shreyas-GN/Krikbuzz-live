import type { MatchInfo } from '../types';
import { TeamMark } from './TeamMark';

interface ScoresStripProps {
  matches: MatchInfo[];
  activeId: string | null;
  onOpen: (matchId: string) => void;
}

/** Reduces a match to the three states the strip cares about. */
function statusOf(m: MatchInfo): 'live' | 'final' | 'next' {
  if (m.status === 'completed') return 'final';
  if (m.status === 'upcoming') return 'next';
  return 'live';
}

/** Horizontal strip of every fixture with a compact two-row score, always one tap from any page. */
export function ScoresStrip({ matches, activeId, onOpen }: ScoresStripProps) {
  if (matches.length === 0) return null;
  const ordered = [...matches].sort((a, b) => {
    const rank = { live: 0, next: 1, final: 2 };
    return rank[statusOf(a)] - rank[statusOf(b)];
  });

  return (
    <nav aria-label="All matches" className="kb-strip">
      <div className="kb-no-scrollbar mx-auto flex max-w-[1320px] overflow-x-auto">
        {ordered.map((m) => {
          const status = statusOf(m);
          const batting = m.scorecard.innings === 2 ? m.team_b : m.team_a;
          const score = (team: string) =>
            status === 'next'
              ? '–'
              : team === batting
                ? `${m.scorecard.runs}/${m.scorecard.wickets}`
                : m.scorecard.innings === 2 && m.target
                  ? `T ${m.target}`
                  : 'Yet to bat';
          return (
            <button
              key={m.id}
              type="button"
              data-active={m.id === activeId}
              onClick={() => onOpen(m.id)}
              className="kb-strip-tile shrink-0"
              aria-label={`${m.team_a} versus ${m.team_b}, ${status}`}
            >
              <span className="kb-eyebrow flex items-center gap-1.5">
                {status === 'live' && (
                  <span
                    className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]"
                    aria-hidden="true"
                  />
                )}
                <span className={status === 'live' ? '!text-[var(--kb-red)]' : ''}>
                  {status === 'live' ? 'Live' : status === 'final' ? 'Final' : 'Next'}
                </span>
              </span>
              {[m.team_a, m.team_b].map((team) => (
                <span key={team} className="mt-1 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    <TeamMark code={team} size="xs" />
                    <span
                      className={`text-[13px] ${
                        status !== 'next' && team === batting ? 'font-bold' : 'font-medium text-[var(--kb-text-2)]'
                      }`}
                    >
                      {team}
                    </span>
                  </span>
                  <span
                    className={`font-display tabular-score text-[13px] ${
                      team === batting && status !== 'next' ? 'font-bold' : 'text-[var(--kb-muted)]'
                    }`}
                  >
                    {score(team)}
                  </span>
                </span>
              ))}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
