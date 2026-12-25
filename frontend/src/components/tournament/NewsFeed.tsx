import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { api } from '../../api';
import type { NewsStory } from '../../types';

const KIND_LABEL: Record<NewsStory['kind'], string> = {
  result: 'Result',
  performance: 'Performance',
  live: 'Live',
};

/** Stories are written by the server from recorded balls; "at" is SQLite UTC without a zone marker. */
export function storyTime(at: string): string {
  const date = new Date(`${at.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

interface NewsFeedProps {
  /** Show only the first N stories (home page teaser). */
  limit?: number;
  onOpenMatch: (matchId: string) => void;
  onOpenAll?: () => void;
}

/** Auto-generated match stories. Every headline is derived from recorded runs, wickets and players. */
export function NewsFeed({ limit, onOpenMatch, onOpenAll }: NewsFeedProps) {
  const [stories, setStories] = useState<NewsStory[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getNews()
      .then((res) => !cancelled && setStories(res.stories))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load news'));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p role="alert" className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        {error}
      </p>
    );
  }
  if (!stories) return <div className="kb-skeleton h-40 !rounded-[14px]" />;
  if (stories.length === 0) {
    return (
      <p className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        Stories appear here as play gets underway.
      </p>
    );
  }

  const shown = limit ? stories.slice(0, limit) : stories;
  return (
    <div>
      <ul>
        {shown.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpenMatch(s.matchId)}
              className="kb-index-row group w-full px-3 py-4 text-left"
            >
              <span className="min-w-0">
                <span className="kb-eyebrow">
                  {KIND_LABEL[s.kind]}
                  {storyTime(s.at) && ` · ${storyTime(s.at)}`}
                </span>
                <span className="mt-1 block text-lg font-extrabold tracking-tight">{s.headline}</span>
                <span className="mt-0.5 block text-[13px] text-[var(--kb-text-2)]">{s.body}</span>
              </span>
              <ArrowUpRight className="kb-arrow hidden h-5 w-5 sm:block" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {limit && stories.length > limit && onOpenAll && (
        <button type="button" onClick={onOpenAll} className="kb-btn kb-btn-secondary mt-4">
          All news
        </button>
      )}
    </div>
  );
}
