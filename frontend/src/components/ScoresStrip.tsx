import type { MatchInfo } from '../types';
import { MAX_OVERS } from './LiveScoreboard';
import { TeamMark } from './TeamMark';

interface ScoresStripProps {
  matches: MatchInfo[];
  activeId: string | null;
  onOpen: (matchId: string) => void;
}

type MatchState = 'live' | 'final' | 'next';

/** Reduces a match to the three states the strip cares about. */
function statusOf(m: MatchInfo): MatchState {
  if (m.status === 'completed') return 'final';
  if (m.status === 'upcoming') return 'next';
  return 'live';
}

const STATE_LABEL: Record<MatchState, string> = { live: 'Live', final: 'Final', next: 'Next' };
const MAX_BALLS = MAX_OVERS * 6;

/** What the second team row says: waiting to bat, or the target being chased. */
function chaserNote(m: MatchInfo): string {
  return m.scorecard.innings === 2 && m.target ? `Target ${m.target}` : 'to bat';
}

/** One line under the scores: who is batting and at what rate, or what the chase needs. */
function footerOf(m: MatchInfo, state: MatchState, batting: string): string {
  if (state === 'next') return `${m.format ?? 'T20'} · starts soon`;
  if (state === 'final') return 'Full time';
  const { runs, legalBalls, runRate, innings } = m.scorecard;
  if (innings === 2 && m.target) {
    const need = Math.max(0, m.target - runs);
    const left = Math.max(0, MAX_BALLS - legalBalls);
    return `${batting} need ${need} off ${left}`;
  }
  return `${batting} batting · CRR ${runRate.toFixed(1)}`;
}

/** Horizontal strip of every fixture: compact two-row score, status footer, always one tap from any page. */
export function ScoresStrip({ matches, activeId, onOpen }: ScoresStripProps) {
  if (matches.length === 0) return null;
  const ordered = [...matches].sort((a, b) => {
    const rank = { live: 0, next: 1, final: 2 };
    return rank[statusOf(a)] - rank[statusOf(b)];
  });

  return (
    <nav aria-label="All matches" className="kb-strip">
      <div className="kb-no-scrollbar mx-auto flex max-w-[1320px] snap-x snap-proximity overflow-x-auto pr-2">
        {ordered.map((m) => {
          const state = statusOf(m);
          const batting = m.scorecard.innings === 2 ? m.team_b : m.team_a;
          const progress = Math.min(100, (m.scorecard.legalBalls / MAX_BALLS) * 100);
          const footer = footerOf(m, state, batting);

          return (
            <button
              key={m.id}
              type="button"
              data-active={m.id === activeId}
              onClick={() => onOpen(m.id)}
              className="kb-strip-tile shrink-0 snap-start"
              aria-label={`${m.team_a} versus ${m.team_b}, ${STATE_LABEL[state].toLowerCase()}. ${footer}`}
            >
              <span className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  {state === 'live' && (
                    <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />
                  )}
                  <span className={state === 'live' ? 'text-[var(--kb-red)]' : 'text-[var(--kb-muted)]'}>
                    {STATE_LABEL[state]}
                  </span>
                </span>
                <span className="tabular-score font-medium normal-case text-[var(--kb-muted)]">
                  {state === 'live' ? `${m.scorecard.overs} ov` : state === 'next' ? (m.format ?? 'T20') : ''}
                </span>
              </span>

              {[m.team_a, m.team_b].map((team) => {
                const isBatting = state !== 'next' && team === batting;
                return (
                  <span key={team} className="mt-1.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <TeamMark code={team} size="xs" />
                      <span
                        className={`text-[14px] ${
                          isBatting ? 'font-bold text-[var(--kb-text)]' : 'font-medium text-[var(--kb-muted)]'
                        }`}
                      >
                        {team}
                      </span>
                    </span>
                    {isBatting ? (
                      <span className="font-score tabular-score text-[22px] leading-none text-[var(--kb-text)]">
                        {m.scorecard.runs}
                        <span className="text-[13px] text-[var(--kb-muted)]">/{m.scorecard.wickets}</span>
                      </span>
                    ) : (
                      <span className="tabular-score text-[11px] font-medium text-[var(--kb-muted)]">
                        {state === 'next' ? '' : chaserNote(m)}
                      </span>
                    )}
                  </span>
                );
              })}

              <span className="mt-2 block border-t border-[var(--kb-border-soft)] pt-1.5 text-[11px] text-[var(--kb-text-2)]">
                {footer}
              </span>
              {state === 'live' && (
                <span className="kb-strip-progress" aria-hidden="true">
                  <span style={{ width: `${progress}%` }} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
