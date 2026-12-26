import { useMemo, useState } from 'react';
import type { MatchInfo } from '../../types';
import { stateOf } from '../../utils/matchMeta';
import { CompetitionChips } from '../tournament/CompetitionChips';
import { MatchRow, rowFromMatch } from './MatchRow';

interface MatchesHubProps {
  matches: MatchInfo[];
  onOpenMatch: (matchId: string) => void;
  onOpenArchives?: () => void;
  loading?: boolean;
}

const RESULTS_SHOWN = 8;
const UPCOMING_SHOWN = 6;

/**
 * Home fixture list: a competition filter, then Live, Up next and Results.
 * Sections without matches are omitted rather than padded.
 */
export function MatchesHub({ matches, onOpenMatch, onOpenArchives, loading = false }: MatchesHubProps) {
  const [competition, setCompetition] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const groups = useMemo(() => {
    const pool = competition ? matches.filter((m) => m.series === competition) : matches;
    const byNo = (a: MatchInfo, b: MatchInfo) => (a.match_no ?? 0) - (b.match_no ?? 0);
    return {
      live: pool.filter((m) => ['live', 'break'].includes(stateOf(m))),
      next: pool.filter((m) => stateOf(m) === 'next').sort(byNo),
      done: pool.filter((m) => stateOf(m) === 'final'),
    };
  }, [matches, competition]);

  const section = (title: string, list: MatchInfo[], opts: { live?: boolean; limit?: number; more?: () => void; moreLabel?: string }) => {
    if (list.length === 0) return null;
    const shown = opts.limit ? list.slice(0, opts.limit) : list;
    return (
      <section aria-label={title}>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">
          {opts.live && <span className="kb-live-dot h-2 w-2 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />}
          {title}
        </h2>
        <ul className="border-t border-[var(--kb-border-soft)]">
          {shown.map((m) => (
            <li key={m.id}>
              <MatchRow row={rowFromMatch(m)} onOpen={() => onOpenMatch(m.id)} />
            </li>
          ))}
        </ul>
        {opts.more && list.length > shown.length && (
          <button type="button" onClick={opts.more} className="kb-btn kb-btn-secondary mt-3 min-h-[38px]">
            {opts.moreLabel ?? `All ${list.length}`}
          </button>
        )}
      </section>
    );
  };

  const empty = groups.live.length + groups.next.length + groups.done.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h2 className="kb-display text-[28px]">Matches</h2>
      </div>
      <CompetitionChips value={competition} onChange={setCompetition} />
      <div className="space-y-8">
        {section('Live', groups.live, { live: true })}
        {section('Up next', groups.next, { limit: UPCOMING_SHOWN })}
        {section('Results', groups.done, {
          limit: showAll ? undefined : RESULTS_SHOWN,
          more: () => (onOpenArchives && !competition ? onOpenArchives() : setShowAll(true)),
          moreLabel: `All ${groups.done.length} results`,
        })}
        {empty && loading && <p role="status" className="py-8 text-sm text-[var(--kb-muted)]">Loading matches…</p>}
        {empty && !loading && <p className="py-8 text-sm text-[var(--kb-muted)]">No matches in this competition yet.</p>}
      </div>
    </div>
  );
}
