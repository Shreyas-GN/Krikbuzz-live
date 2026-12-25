import type { LeaderboardEntry, User } from '../../types';

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  currentUser: User | null;
  loading?: boolean;
  error?: string | null;
  /** Show only the top N rows (the viewer's own rank still appears in the header). */
  limit?: number;
}

/** Top three get a metal tone on the rank numeral; everyone else stays quiet. */
const MEDAL: Record<number, string> = {
  1: 'text-[var(--kb-gold)]',
  2: 'text-[#aeb4bf]',
  3: 'text-[#c98a5a]',
};

/** Ranked prediction leaderboard; highlights the signed-in user's row. */
export function LeaderboardTable({
  entries,
  currentUser,
  loading = false,
  error = null,
  limit,
}: LeaderboardTableProps) {
  const myIndex = currentUser ? entries.findIndex((e) => e.userId === currentUser.id) : -1;
  const myEntry = myIndex >= 0 ? entries[myIndex] : null;

  return (
    <section
      aria-label="Live Leaderboard"
      className="glass-panel overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--kb-border-soft)] px-5 py-4">
        <div>
          <h2 className="kb-eyebrow flex items-center gap-1.5 !text-[var(--kb-text)]">
            <span>Leaderboard</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--kb-muted)]">
            Ranked by total points from completed overs
          </p>
        </div>

        {myEntry && (
          <div className="animate-banner-in rounded-lg bg-[var(--kb-green)]/12 px-3 py-1.5 text-xs">
            <span className="text-[var(--kb-text-2)]">Your Rank: </span>
            <span className="font-display tabular-score font-bold text-[var(--kb-green)]">
              #{myIndex + 1} · {myEntry.points} pts
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-2.5 p-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="kb-skeleton h-11" style={{ animationDelay: `${i * 80}ms` }} />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="p-5 text-xs text-[var(--kb-red)]">
          {error}
        </div>
      ) : entries.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="text-xl font-medium leading-none tracking-[-0.04em] text-[var(--kb-text)]">
            No standings yet.
            <span className="block pt-1.5 text-[var(--kb-muted)]">Be the first on the board.</span>
          </p>
          <p className="mt-1 text-xs text-[var(--kb-muted)]">
            Submit an over prediction to enter the live match leaderboard.
          </p>
        </div>
      ) : (
        <div className="kb-scroll max-h-[560px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[var(--kb-bg)] kb-th">
              <tr className="border-b border-[var(--kb-border-soft)]">
                <th className="w-16 py-3 pl-5 pr-2 font-semibold">Rank</th>
                <th className="px-2 py-3 font-semibold">Player</th>
                <th className="px-2 py-3 text-right font-semibold">Picks</th>
                <th className="py-3 pl-2 pr-5 text-right font-semibold">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kb-border-soft)]">
              {(limit ? entries.slice(0, limit) : entries).map((entry, rowIndex) => {
                // Competition ranking: equal points share a rank (1, 1, 3).
                const rank = entries.findIndex((e) => e.points === entry.points) + 1;
                const isMe = currentUser?.id === entry.userId;
                const rankTone = MEDAL[rank] ?? 'text-[var(--kb-muted)]';

                return (
                  <tr
                    key={entry.userId}
                    style={{ animationDelay: `${Math.min(rowIndex, 12) * 35}ms` }}
                    className={`kb-row animate-panel-enter transition-colors ${isMe ? 'kb-row-me' : ''} ${
                      isMe
                        ? 'bg-[var(--kb-green)]/12'
                        : 'hover:bg-[var(--kb-surface-tint)]'
                    }`}
                  >
                    <td className={`font-score py-3 pl-5 pr-2 text-3xl ${rankTone}`}>
                      {rank}
                    </td>
                    <td className="px-2 py-3.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            isMe
                              ? 'font-semibold text-[var(--kb-green)]'
                              : 'font-medium text-[var(--kb-text)]'
                          }
                        >
                          {entry.name}
                        </span>
                        {isMe && (
                          <span className="rounded-[4px] bg-[var(--kb-green)]/18 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--kb-green)]">
                            You
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="font-display tabular-score px-2 py-3.5 text-right text-[var(--kb-text-2)]">
                      {entry.predictionsCount}
                    </td>
                    <td className="font-score py-3 pl-2 pr-5 text-right text-3xl text-[var(--kb-text)]">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {myEntry && (
            <div className="sticky bottom-0 flex items-center gap-3 border-t border-[var(--kb-border)] bg-[var(--kb-surface-2)] px-5 py-3">
              <span className="kb-eyebrow">Your position</span>
              <span className="font-score ml-auto text-2xl">#{myIndex + 1}</span>
              <span className="font-score w-14 text-right text-2xl text-[var(--kb-green)]">{myEntry.points}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
