import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Crown } from 'lucide-react';
import type { LeaderboardEntry, User } from '../../types';

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  currentUser: User | null;
  loading?: boolean;
  error?: string | null;
  /** Show only the top N rows (the viewer's own position is still pinned below). */
  limit?: number;
  /** `widget` is the compact "Top fans" card; `full` is the whole board with a podium. */
  variant?: 'full' | 'widget';
  /** What the big number is. The streak board ranks by longest run of scoring picks. */
  metric?: 'points' | 'streak';
  /** Changes when the data behind the board is swapped wholesale (scope or match), so rank movement resets. */
  movementKey?: string;
  onViewAll?: () => void;
  onRequireAuth?: () => void;
  onPredict?: () => void;
}

const valueOf = (entry: LeaderboardEntry, metric: 'points' | 'streak') =>
  metric === 'streak' ? (entry.streak ?? 0) : entry.points;

/** Competition ranking: equal scores share a rank (1, 1, 3). Entries arrive sorted best first. */
const rankOf = (entries: LeaderboardEntry[], entry: LeaderboardEntry, metric: 'points' | 'streak') =>
  entries.findIndex((e) => valueOf(e, metric) === valueOf(entry, metric)) + 1;

interface Movement {
  /** Places climbed since the previous update (negative: dropped). */
  places: number;
  /** Score gained since the previous update. */
  gained: number;
}

/** Remembers each fan's last rank and score so the board can show who just moved. */
function useMovement(entries: LeaderboardEntry[], metric: 'points' | 'streak', resetKey: string) {
  const previous = useRef<{ key: string; rows: Map<number, { rank: number; value: number }> }>({
    key: resetKey,
    rows: new Map(),
  });
  const [moves, setMoves] = useState<Map<number, Movement>>(new Map());

  useEffect(() => {
    if (previous.current.key !== resetKey) {
      previous.current = { key: resetKey, rows: new Map() };
      setMoves(new Map());
    }
    const rows = new Map<number, { rank: number; value: number }>();
    const next = new Map<number, Movement>();
    for (const entry of entries) {
      const rank = rankOf(entries, entry, metric);
      const value = valueOf(entry, metric);
      rows.set(entry.userId, { rank, value });
      const old = previous.current.rows.get(entry.userId);
      if (old && (old.rank !== rank || old.value !== value)) {
        next.set(entry.userId, { places: old.rank - rank, gained: value - old.value });
      }
    }
    if (previous.current.rows.size > 0 && next.size > 0) setMoves(next);
    previous.current.rows = rows;
  }, [entries, metric, resetKey]);

  return moves;
}

/** A stable muted colour per fan, so avatars stay recognisable between visits. */
function avatarColor(userId: number): string {
  return `hsl(${(userId * 67) % 360} 36% 40%)`;
}

function Avatar({ entry, size }: { entry: LeaderboardEntry; size: 'sm' | 'md' | 'lg' }) {
  return (
    <span className="kb-avatar" data-size={size} style={{ background: avatarColor(entry.userId) }} aria-hidden="true">
      {entry.name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

function MoveBadge({ move }: { move?: Movement }) {
  if (!move || move.places === 0) return null;
  const up = move.places > 0;
  return (
    <span className="kb-move" data-dir={up ? 'up' : 'down'}>
      {up ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />}
      {Math.abs(move.places)}
      <span className="sr-only">{up ? ' places up' : ' places down'}</span>
    </span>
  );
}

/** Community leaderboard: podium, live rank movement, and the viewer's own position pinned in view. */
export function LeaderboardTable({
  entries,
  currentUser,
  loading = false,
  error = null,
  limit,
  variant = 'full',
  metric = 'points',
  movementKey = 'default',
  onViewAll,
  onRequireAuth,
  onPredict,
}: LeaderboardTableProps) {
  const moves = useMovement(entries, metric, movementKey);
  const isWidget = variant === 'widget';
  const unit = metric === 'streak' ? 'in a row' : 'pts';

  const myIndex = currentUser ? entries.findIndex((e) => e.userId === currentUser.id) : -1;
  const me = myIndex >= 0 ? entries[myIndex] : null;
  const myRank = me ? rankOf(entries, me, metric) : null;
  const ahead = me ? [...entries].reverse().find((e) => valueOf(e, metric) > valueOf(me, metric)) : undefined;
  const behind = me ? entries.find((e) => valueOf(e, metric) < valueOf(me, metric)) : undefined;

  const showPodium = !isWidget && entries.length >= 3;
  const podium = showPodium ? entries.slice(0, 3) : [];
  const listed = (showPodium ? entries.slice(3) : entries).slice(0, limit ?? Infinity);

  let positionLine = '';
  if (me && myRank === 1) {
    positionLine = behind ? `You lead by ${valueOf(me, metric) - valueOf(behind, metric)}` : 'You are leading';
  } else if (me && ahead) {
    positionLine = `${valueOf(ahead, metric) - valueOf(me, metric)} to pass ${ahead.name}`;
  }

  const header = (
    <div className="flex items-start justify-between gap-3 px-1 pb-3">
      <div>
        <h2 className="kb-eyebrow flex items-center gap-2 !text-[var(--kb-text)]">
          <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />
          {isWidget ? 'Top fans' : metric === 'streak' ? 'Hot streaks' : 'Leaderboard'}
        </h2>
        {!isWidget && (
          <p className="mt-1 text-[12px] text-[var(--kb-muted)]">
            {metric === 'streak' ? 'Longest run of scoring picks' : 'Updates after every over'}
          </p>
        )}
      </div>
      {isWidget && onViewAll && entries.length > 0 && (
        <button type="button" onClick={onViewAll} className="kb-link-btn">
          View all <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  const body = loading ? (
    <div className="space-y-2.5">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="kb-skeleton h-14" style={{ animationDelay: `${i * 80}ms` }} />
      ))}
    </div>
  ) : error ? (
    <div role="alert" className="py-4 text-xs text-[var(--kb-red)]">
      {error}
    </div>
  ) : entries.length === 0 ? (
    <div className="kb-board-empty">
      <p className="text-xl font-medium leading-tight tracking-[-0.03em]">
        No one is on the board yet.
        <span className="block pt-1 text-[var(--kb-muted)]">Take the first spot.</span>
      </p>
      <p className="mt-2 text-xs text-[var(--kb-muted)]">Predict an over. Right calls climb the board for everyone to see.</p>
      {onPredict && (
        <button type="button" onClick={onPredict} className="kb-btn kb-btn-primary mt-4 min-h-[46px]">
          Predict this over
        </button>
      )}
    </div>
  ) : (
    <>
      {showPodium && (
        <ol className="kb-podium" aria-label="Top three">
          {[podium[1], podium[0], podium[2]].map((entry) => {
            const rank = rankOf(entries, entry, metric);
            const isMe = currentUser?.id === entry.userId;
            return (
              <li key={entry.userId} className="kb-podium-slot" data-rank={rank} data-me={isMe || undefined}>
                {rank === 1 && <Crown className="kb-podium-crown" aria-hidden="true" />}
                <Avatar entry={entry} size={rank === 1 ? 'lg' : 'md'} />
                <span className="kb-podium-name">
                  {isMe ? 'You' : entry.name}
                </span>
                <span key={valueOf(entry, metric)} className="font-score tabular-score kb-podium-score animate-banner-in">
                  {valueOf(entry, metric)}
                </span>
                <span className="kb-podium-step" aria-hidden="true">
                  {rank}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {listed.length > 0 && (
        <ol className="kb-board-list">
          {listed.map((entry, index) => {
            const rank = rankOf(entries, entry, metric);
            const isMe = currentUser?.id === entry.userId;
            const move = moves.get(entry.userId);
            const gained = move && move.gained > 0 ? move.gained : 0;
            return (
              <li
                key={entry.userId}
                className="kb-board-row animate-panel-enter"
                data-me={isMe || undefined}
                data-gain={gained > 0 || undefined}
                style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              >
                <span className="kb-board-rank font-score tabular-score" data-top={rank <= 3 || undefined}>
                  {rank}
                </span>
                <Avatar entry={entry} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-medium">{entry.name}</span>
                    {isMe && <span className="kb-you">You</span>}
                  </span>
                  <span className="block text-[11px] text-[var(--kb-muted)]">
                    {entry.predictionsCount} {entry.predictionsCount === 1 ? 'pick' : 'picks'}
                  </span>
                </span>
                <MoveBadge move={move} />
                <span className="flex items-baseline gap-1.5">
                  {gained > 0 && <span className="kb-gain animate-banner-in">+{gained}</span>}
                  <span key={valueOf(entry, metric)} className="font-score tabular-score animate-banner-in text-[28px] leading-none">
                    {valueOf(entry, metric)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );

  // The viewer's own place, pinned above the bottom navigation so it is always in reach on a phone.
  const position = !loading && !error && (
    <div className="kb-position" data-widget={isWidget || undefined}>
      {me && myRank ? (
        <>
          <span className="font-score tabular-score text-[26px] leading-none">#{myRank}</span>
          <Avatar entry={me} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold">You</span>
            {positionLine && <span className="block truncate text-[11px] text-[var(--kb-text-2)]">{positionLine}</span>}
          </span>
          <span className="text-right">
            <span className="font-score tabular-score block text-[28px] leading-none text-[var(--kb-green)]">
              {valueOf(me, metric)}
            </span>
            <span className="kb-eyebrow !text-[10px]">{unit}</span>
          </span>
        </>
      ) : currentUser ? (
        <>
          <span className="min-w-0 flex-1 text-[13px] text-[var(--kb-text-2)]">Make a pick to join the board.</span>
          {onPredict && (
            <button type="button" onClick={onPredict} className="kb-btn kb-btn-primary min-h-[40px] px-4">
              Predict
            </button>
          )}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-[13px] text-[var(--kb-text-2)]">Sign in to see where you rank.</span>
          {onRequireAuth && (
            <button type="button" onClick={onRequireAuth} className="kb-btn kb-btn-primary min-h-[40px] px-4">
              Sign in
            </button>
          )}
        </>
      )}
    </div>
  );

  return (
    <section aria-label={isWidget ? 'Top fans' : 'Live leaderboard'} className="kb-board" data-variant={variant}>
      {header}
      {body}
      {entries.length > 0 || onPredict || onRequireAuth ? position : null}
    </section>
  );
}
