import type { MatchInfo } from '../../types';
import { oversOf, resultLine, shortResult, stateOf, whenLabel, winnerOf, type MatchState } from '../../utils/matchMeta';
import { teamBrand } from '../../utils/teams';
import { TeamMark } from '../tournament/TeamMark';

interface ScoresStripProps {
  matches: MatchInfo[];
  activeId: string | null;
  onOpen: (matchId: string) => void;
}

/** The strip is a glance, not an index: the live match, what is next and the latest results. */
const UPCOMING_SHOWN = 2;
const RESULTS_SHOWN = 6;

/** Score shown on a team's row: live runs for the side batting, stored final scores once finished. */
function scoreFor(m: MatchInfo, side: 'a' | 'b', state: MatchState): string {
  if (state === 'next') return '';
  if (state === 'final') {
    const stored = side === 'a' ? m.score_a : m.score_b;
    if (stored) return stored.replace(/\s*\(.*\)$/, '');
  }
  const innings = m.scorecard.innings;
  if (side === 'a') return innings === 1 ? `${m.scorecard.runs}/${m.scorecard.wickets}` : m.target ? String(m.target - 1) : '';
  return innings === 2 ? `${m.scorecard.runs}/${m.scorecard.wickets}` : '';
}

/** One quiet line under the scores. */
function footerOf(m: MatchInfo, state: MatchState): string {
  if (state === 'next') return m.scheduled_at ? whenLabel(m.scheduled_at) : 'Starts soon';
  if (state === 'final') return shortResult(resultLine(m) || m.result_text);
  if (state === 'break') return 'Innings break';
  const { runs, legalBalls, innings, overs } = m.scorecard;
  if (innings === 2 && m.target) {
    return `Need ${Math.max(0, m.target - runs)} off ${Math.max(0, oversOf(m) * 6 - legalBalls)}`;
  }
  return `${overs} ov`;
}

export function ScoresStrip({ matches, activeId, onOpen }: ScoresStripProps) {
  if (matches.length === 0) return null;
  const live = matches.filter((m) => ['live', 'break'].includes(stateOf(m)));
  const next = matches.filter((m) => stateOf(m) === 'next').slice(0, UPCOMING_SHOWN);
  // The list is newest first, so the first completed entries are the latest results.
  const done = matches.filter((m) => stateOf(m) === 'final').slice(0, RESULTS_SHOWN);
  const shown = [...live, ...next, ...done];

  return (
    <nav aria-label="Matches" className="kb-strip">
      <div className="kb-no-scrollbar mx-auto flex max-w-[1100px] xl:max-w-[1280px] snap-x snap-proximity overflow-x-auto pb-1 pr-3 sm:px-3">
        {shown.map((m) => {
          const state = stateOf(m);
          const winner = state === 'final' ? winnerOf(m) : null;
          const footer = footerOf(m, state);
          return (
            <button
              key={m.id}
              type="button"
              data-active={m.id === activeId}
              onClick={() => onOpen(m.id)}
              className="kb-strip-tile shrink-0 snap-start"
              aria-label={`${teamBrand(m.team_a).name} versus ${teamBrand(m.team_b).name}. ${footer}`}
            >
              {(['a', 'b'] as const).map((side) => {
                const code = side === 'a' ? m.team_a : m.team_b;
                const lost = winner !== null && winner !== side;
                return (
                  <span key={side} className="flex items-center justify-between gap-3 py-[3px]">
                    <span className="flex items-center gap-2">
                      <TeamMark code={code} size="xs" />
                      <span className={`text-[13px] ${lost ? 'font-medium text-[var(--kb-muted)]' : 'font-semibold'}`}>
                        {teamBrand(code).short}
                        {teamBrand(code).women && <span className="ml-0.5 text-[10px] text-[var(--kb-muted)]">W</span>}
                      </span>
                    </span>
                    <span className={`tabular-score text-[14px] ${lost ? 'text-[var(--kb-muted)]' : 'font-bold'}`}>
                      {scoreFor(m, side, state)}
                    </span>
                  </span>
                );
              })}
              <span className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--kb-muted)]">
                {state === 'live' && (
                  <span className="kb-live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />
                )}
                <span className={`truncate ${state === 'live' ? 'font-semibold text-[var(--kb-text)]' : ''}`}>{footer}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
