import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { api } from '../../api';
import type { ArchivePage } from '../../types';
import { storyTime } from './NewsFeed';

const PAGE_SIZE = 10;

interface ArchivesPageProps {
  onOpenMatch: (matchId: string) => void;
}

/** Every completed match, newest first, ten per page. */
export function ArchivesPage({ onOpenMatch }: ArchivesPageProps) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ArchivePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .getArchives(page, PAGE_SIZE)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load archives'));
    return () => {
      cancelled = true;
    };
  }, [page]);

  if (error) {
    return (
      <p role="alert" className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        {error}
      </p>
    );
  }
  if (!data) return <div className="kb-skeleton h-56 !rounded-[14px]" />;
  if (data.total === 0) {
    return (
      <p className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        Completed matches are saved here automatically.
      </p>
    );
  }

  return (
    <div>
      <p className="kb-eyebrow mb-3">{data.total} saved</p>
      <ul>
        {data.entries.map((e) => (
          <li key={e.matchId}>
            <button type="button" onClick={() => onOpenMatch(e.matchId)} className="kb-index-row group w-full px-3 py-4 text-left">
              <span className="min-w-0">
                <span className="kb-eyebrow">{storyTime(e.at)}</span>
                <span className="mt-1 block text-lg font-extrabold tracking-tight">{e.result}</span>
                <span className="mt-0.5 block text-[13px] text-[var(--kb-text-2)]">
                  {e.teamA} {e.scoreA} · {e.teamB} {e.scoreB}
                  {e.topBatter && ` · ${e.topBatter.name} ${e.topBatter.runs} (${e.topBatter.balls})`}
                  {e.topBowler && ` · ${e.topBowler.name} ${e.topBowler.wickets}/${e.topBowler.runs}`}
                </span>
              </span>
              <ArrowUpRight className="kb-arrow hidden h-5 w-5 sm:block" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <nav aria-label="Archive pages" className="mt-6 flex items-center justify-between gap-3">
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="kb-btn kb-btn-secondary disabled:opacity-40">
          Newer
        </button>
        <span className="kb-eyebrow">
          Page {data.page} of {data.totalPages}
        </span>
        <button
          type="button"
          disabled={page >= data.totalPages}
          onClick={() => setPage((p) => p + 1)}
          className="kb-btn kb-btn-secondary disabled:opacity-40"
        >
          Older
        </button>
      </nav>
    </div>
  );
}
