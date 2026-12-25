import { ArrowUpRight } from 'lucide-react';
import type { MatchInfo } from '../types';
import { TeamMark } from './TeamMark';

interface MatchesHubProps {
  matches: MatchInfo[];
  onOpenMatch: (matchId: string) => void;
  onOpenArchives?: () => void;
}

/** The home page shows only the latest results; the rest live on the Archives page. */
const RESULTS_ON_HOME = 5;

/** True while the match is in progress. */
function isLive(m: MatchInfo) {
  return m.status !== 'upcoming' && m.status !== 'completed';
}

/** Fixture index: ruled rows grouped by state. Sections without matches are omitted, never padded. */
export function MatchesHub({ matches, onOpenMatch, onOpenArchives }: MatchesHubProps) {
  const live = matches.filter(isLive);
  const upcoming = matches.filter((m) => m.status === 'upcoming');
  const results = matches.filter((m) => m.status === 'completed');

  const section = (title: string, list: MatchInfo[], opts: { live?: boolean; empty?: string; limit?: number }) => {
    const total = list.length;
    if (opts.limit) list = list.slice(0, opts.limit);
    if (list.length === 0 && !opts.empty) return null;
    return (
      <section aria-label={title}>
        <h2 className="kb-section-head mb-3">
          <span className="kb-display flex items-center gap-2 text-3xl">
            {opts.live && <span className="kb-live-dot h-2.5 w-2.5 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />}
            {title}
          </span>
          <span className="kb-eyebrow">{String(total).padStart(2, '0')}</span>
        </h2>
        {list.length === 0 ? (
          <p className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">{opts.empty}</p>
        ) : (
          <ul className="kb-stagger">
            {list.map((m) => (
              <li key={m.id}>
                <IndexRow match={m} onOpen={() => onOpenMatch(m.id)} />
              </li>
            ))}
          </ul>
        )}
        {opts.limit && total > opts.limit && onOpenArchives && (
          <button type="button" onClick={onOpenArchives} className="kb-btn kb-btn-secondary mt-4">
            All {total} results
          </button>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-10">
      {section('Live now', live, { live: true, empty: 'No match is live right now.' })}
      {section('Up next', upcoming, {})}
      {section('Results', results, { limit: RESULTS_ON_HOME })}
    </div>
  );
}

/** One clickable match row inside a MatchesHub group. */
function IndexRow({ match: m, onOpen }: { match: MatchInfo; onOpen: () => void }) {
  const battingTeam = m.scorecard.innings === 2 ? m.team_b : m.team_a;
  const isCompleted = m.status === 'completed';
  const isUpcoming = m.status === 'upcoming';

  const note = isUpcoming
    ? 'Starts after the current fixture'
    : isCompleted
      ? (m.inningsSummary?.highlights?.[0] ?? 'Match complete')
      : `Innings ${m.scorecard.innings} · run rate ${m.scorecard.runRate.toFixed(2)}`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="kb-index-row group grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-3 py-4 sm:grid-cols-[84px_minmax(0,1.3fr)_150px_minmax(0,1.2fr)_28px] sm:px-3"
    >
      <span className="kb-eyebrow order-2 sm:order-none">
        {isCompleted ? 'Final' : isUpcoming ? 'Next' : 'Live'}
      </span>

      <span className="order-1 flex min-w-0 items-center gap-3 sm:order-none">
        <TeamMark code={m.team_a} />
        <span className="text-xl font-extrabold tracking-tight">{m.team_a}</span>
        <span className="kb-eyebrow">vs</span>
        <span className="text-xl font-extrabold tracking-tight">{m.team_b}</span>
        <TeamMark code={m.team_b} />
      </span>

      <span className="font-score order-3 text-4xl sm:order-none sm:text-right">
        {isUpcoming ? (
          <span className="kb-eyebrow">—</span>
        ) : (
          <>
            {m.scorecard.runs}/{m.scorecard.wickets}
            <span className="kb-eyebrow ml-2">
              {battingTeam} {m.scorecard.overs}
            </span>
          </>
        )}
      </span>

      <span className="order-4 truncate text-[13px] text-[var(--kb-text-2)] max-sm:col-span-2 sm:order-none">{note}</span>

      <ArrowUpRight className="kb-arrow hidden h-5 w-5 sm:block" aria-hidden="true" />
    </button>
  );
}
