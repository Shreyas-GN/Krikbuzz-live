import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { RealFeed, RealMatch } from '../../types';

const GROUPS: Array<{ state: RealMatch['state']; title: string; empty: string }> = [
  { state: 'live', title: 'Live now', empty: 'No real match is live right now.' },
  { state: 'upcoming', title: 'Up next', empty: 'No upcoming fixtures listed.' },
  { state: 'result', title: 'Results', empty: 'No recent results.' },
];

const REFRESH_MS = 5 * 60_000;

/** Real fixtures and scores from the server's CricketData.org proxy. The feed is cached server-side for 20 minutes. */
export function RealCricket() {
  const [feed, setFeed] = useState<RealFeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const next = await api.getRealMatches();
        if (cancelled) return;
        setFeed(next);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load real matches');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (loading) return <div className="kb-skeleton h-56 !rounded-[14px]" />;

  if (!feed) {
    return (
      <p role="alert" className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        {error ?? 'Real match data is unavailable.'}
      </p>
    );
  }

  return (
    <div className="space-y-10">
      {GROUPS.map(({ state, title, empty }) => {
        const list = feed.matches.filter((m) => m.state === state);
        return (
          <section key={state} aria-label={title}>
            <h2 className="kb-section-head mb-3">
              <span className="kb-display text-3xl">{title}</span>
              <span className="kb-eyebrow">{String(list.length).padStart(2, '0')}</span>
            </h2>
            {list.length === 0 ? (
              <p className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">{empty}</p>
            ) : (
              <ul>
                {list.map((m) => (
                  <li key={m.id}>
                    <RealRow match={m} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <p className="kb-eyebrow">
        Data: CricketData.org · updated {new Date(feed.fetchedAt).toLocaleTimeString()}
        {feed.stale && ' · showing the last saved copy'}
      </p>
    </div>
  );
}

function RealRow({ match: m }: { match: RealMatch }) {
  const [a, b] = m.teams;
  const when = m.startsAt && m.state === 'upcoming' ? new Date(m.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-b border-[var(--kb-border-soft)] px-3 py-4">
      <div className="min-w-0 space-y-1">
        {[a, b].map((t) => (
          <div key={t.name} className="flex items-center gap-2">
            {t.logo && <img src={t.logo} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer" className="h-5 w-5 rounded-full" />}
            <span className="truncate text-base font-extrabold tracking-tight">{t.name}</span>
            {t.score && <span className="font-score ml-auto pl-3 text-xl">{t.score}</span>}
          </div>
        ))}
      </div>
      <span className="kb-eyebrow self-start text-right">{m.format || '—'}</span>
      <p className="col-span-2 truncate text-[13px] text-[var(--kb-text-2)]">
        {m.series} · {when ?? m.status}
      </p>
    </div>
  );
}
