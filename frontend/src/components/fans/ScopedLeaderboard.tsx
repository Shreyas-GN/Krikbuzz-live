import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { LeaderboardEntry, LeaderboardScope, User } from '../../types';
import { LeaderboardTable } from './LeaderboardTable';

const SCOPES: Array<{ value: LeaderboardScope; label: string; hint: string }> = [
  { value: 'match', label: 'This match', hint: 'Points from this match only' },
  { value: 'overall', label: 'Overall', hint: 'Points across every match' },
  { value: 'streak', label: 'Best streak', hint: 'Longest run of consecutive scoring predictions' },
];

interface ScopedLeaderboardProps {
  matchId: string;
  currentUser: User | null;
  onRequireAuth?: () => void;
  onPredict?: () => void;
}

/** Leaderboard page body: scope tabs over the same table. Streak scope shows the streak in the "Points" slot's hint. */
export function ScopedLeaderboard({ matchId, currentUser, onRequireAuth, onPredict }: ScopedLeaderboardProps) {
  const [scope, setScope] = useState<LeaderboardScope>('match');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getLeaderboard(matchId, scope)
      .then((res) => {
        if (cancelled) return;
        setEntries(res.leaderboard);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load standings');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, scope]);

  const active = SCOPES.find((s) => s.value === scope)!;

  return (
    <div>
      <div role="tablist" aria-label="Leaderboard scope" className="mb-3 grid grid-cols-3 gap-2">
        {SCOPES.map((s) => (
          <button
            key={s.value}
            type="button"
            role="tab"
            aria-selected={scope === s.value}
            onClick={() => setScope(s.value)}
            className={`kb-btn min-h-[44px] px-2 ${scope === s.value ? 'kb-btn-primary' : 'kb-btn-secondary'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="mb-3 text-[12px] text-[var(--kb-muted)]">
        {active.hint}
        {scope === 'streak' && entries.length > 0 && ` · leader: ${entries[0].streak ?? 0} in a row`}
      </p>
      <LeaderboardTable
        entries={entries}
        currentUser={currentUser}
        loading={loading}
        error={error}
        metric={scope === 'streak' ? 'streak' : 'points'}
        movementKey={`${matchId}:${scope}`}
        onRequireAuth={onRequireAuth}
        onPredict={onPredict}
      />
    </div>
  );
}
