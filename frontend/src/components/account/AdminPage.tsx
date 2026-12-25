import { useCallback, useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import type { AdminStats } from '../../types';

interface AdminPageProps {
  token: string | null;
  isAdmin: boolean;
  matchId: string;
}

const REFRESH_MS = 5_000;

/** Operator view: real database totals and live socket counts, plus a manual ball. Admin role only. */
export function AdminPage({ token, isAdmin, matchId }: AdminPageProps) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setStats(await api.getAdminStats(token));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin stats');
    }
  }, [token]);

  useEffect(() => {
    if (!isAdmin) return;
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [isAdmin, load]);

  async function simulate() {
    if (!token) return;
    setBusy(true);
    try {
      await api.simulateBall(matchId, token);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <p role="alert" className="border-b border-[var(--kb-border-soft)] py-6 text-sm text-[var(--kb-muted)]">
        Admin access required. Sign in with an admin account.
      </p>
    );
  }

  const totals = stats
    ? [
        ['Users', stats.totals.users],
        ['Predictions', stats.totals.predictions],
        ['Chat messages', stats.totals.chatMessages],
        ['Balls bowled', stats.totals.balls],
        ['Matches', stats.totals.matches],
        ['Connected fans', stats.connectedClients],
      ]
    : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void simulate()} disabled={busy} className="kb-btn kb-btn-primary">
          <Play className="h-4 w-4" aria-hidden="true" />
          Bowl one ball ({matchId})
        </button>
        <button type="button" onClick={() => void load()} className="kb-btn kb-btn-secondary">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[var(--kb-red)]">
          {error}
        </p>
      )}

      {!stats && !error && <div className="kb-skeleton h-40 !rounded-[14px]" />}

      {stats && (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {totals.map(([label, value]) => (
              <div key={label} className="border-b border-[var(--kb-border-soft)] pb-3">
                <dt className="kb-eyebrow">{label}</dt>
                <dd className="font-score text-4xl">{value}</dd>
              </div>
            ))}
          </dl>

          <section aria-label="Match rooms">
            <h2 className="kb-eyebrow mb-2">Rooms</h2>
            <ul>
              {stats.rooms.map((r) => (
                <li key={r.matchId} className="flex justify-between border-b border-[var(--kb-border-soft)] py-3 text-sm">
                  <span className="font-bold">{r.matchId}</span>
                  <span className="text-[var(--kb-text-2)]">
                    {r.status} · {r.connectedClients} connected
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <p className="kb-eyebrow">Updated {new Date(stats.generatedAt).toLocaleTimeString()}</p>
        </>
      )}
    </div>
  );
}
