import { useMemo, useState } from 'react';
import type { Ball, InningsSummary } from '../../types';
import { formatTimeShort } from '../../utils/matchStats';

interface MatchCommentaryProps {
  balls: Ball[];
  loading: boolean;
  inningsSummary?: InningsSummary | null;
  /** Show only the latest N deliveries (a preview), with a link to the full feed. */
  limit?: number;
  onViewAll?: () => void;
}

/** Label and colour classes for a delivery's badge in the commentary feed. */
function getBallBadge(ball: Ball): { label: string; cls: string; edgeCls: string } {
  if (ball.is_wicket) {
    return {
      label: 'W',
      cls: 'bg-[var(--kb-red)] text-white border-transparent',
      edgeCls: 'border-l-2 border-l-[var(--kb-red)]',
    };
  }
  if (ball.runs === 6) {
    return {
      label: '6',
      cls: 'bg-[var(--kb-amber)] text-black border-transparent',
      edgeCls: 'border-l-2 border-l-[var(--kb-amber)]',
    };
  }
  if (ball.runs === 4) {
    return {
      label: '4',
      cls: 'bg-[var(--kb-green)] text-[var(--kb-green-ink)] border-transparent',
      edgeCls: 'border-l-2 border-l-[var(--kb-green)]',
    };
  }
  if (ball.extra_type === 'wide') {
    return {
      label: 'Wd',
      cls: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text-2)] border-[var(--kb-border)]',
      edgeCls: '',
    };
  }
  if (ball.extra_type === 'noball') {
    return {
      label: 'Nb',
      cls: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text-2)] border-[var(--kb-border)]',
      edgeCls: '',
    };
  }
  if (ball.runs === 0) {
    return {
      label: '•',
      cls: 'bg-[var(--kb-surface-tint)] text-[var(--kb-muted)] border-[var(--kb-border-soft)]',
      edgeCls: '',
    };
  }
  return {
    label: String(ball.runs),
    cls: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text)] border-[var(--kb-border)]',
    edgeCls: '',
  };
}

/** Short "bowler to batter, outcome" headline for one delivery. */
function formatDeliveryHeadline(ball: Ball): string {
  const pair = `${ball.bowler} to ${ball.batsman}`;
  if (ball.is_wicket) return `${pair} — OUT (${ball.wicket_type || 'caught'})`;
  if (ball.extra_type === 'wide') return `${pair} — Wide (+${ball.extras})`;
  if (ball.extra_type === 'noball') return `${pair} — No ball (+${ball.extras})`;
  if (ball.runs === 6) return `${pair} — SIX`;
  if (ball.runs === 4) return `${pair} — FOUR`;
  if (ball.runs === 0) return `${pair} — No run`;
  return `${pair} — ${ball.runs} run${ball.runs > 1 ? 's' : ''}`;
}

interface OverGroup {
  key: string;
  innings: number;
  overNum: number;
  totalRuns: number;
  wickets: number;
  balls: Ball[];
}

/** Groups the flat ball list into overs, newest first, for the feed. */
function groupBallsByOver(balls: Ball[]): OverGroup[] {
  const groups = new Map<string, OverGroup>();
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    const key = `${b.innings}-${b.over_num}`;
    let grp = groups.get(key);
    if (!grp) {
      grp = { key, innings: b.innings, overNum: b.over_num, totalRuns: 0, wickets: 0, balls: [] };
      groups.set(key, grp);
    }
    grp.balls.push(b);
    grp.totalRuns += b.runs + b.extras;
    if (b.is_wicket) grp.wickets += 1;
  }
  return Array.from(groups.values());
}

/** Ball-by-ball commentary grouped by over, with innings summaries between innings. */
export function MatchCommentary({ balls, loading, inningsSummary, limit, onViewAll }: MatchCommentaryProps) {
  const [filter, setFilter] = useState<'all' | 'key'>('all');
  const [open, setOpen] = useState<number | null>(null);

  /** Innings score after each delivery, so every row reads as a snapshot of the match. */
  const scoreAfter = useMemo(() => {
    const out = new Map<number, string>();
    let innings = 0;
    let runs = 0;
    let wickets = 0;
    for (const b of balls) {
      if (b.innings !== innings) {
        innings = b.innings;
        runs = 0;
        wickets = 0;
      }
      runs += b.runs + b.extras;
      if (b.is_wicket) wickets += 1;
      out.set(b.seq, `${runs}/${wickets}`);
    }
    return out;
  }, [balls]);

  if (loading) {
    return <div className="kb-skeleton h-56" aria-label="Loading play-by-play" />;
  }

  if (balls.length === 0) {
    return (
      <div className="glass-panel px-5 py-10 text-center">
        <p className="text-sm font-bold text-[var(--kb-text)]">Awaiting first delivery</p>
        <p className="mt-1 text-xs text-[var(--kb-muted)]">Ball-by-ball updates will appear here as play begins.</p>
      </div>
    );
  }

  const latestSeq = balls[balls.length - 1]?.seq;
  const source = limit ? balls.slice(-limit) : balls;
  const filteredBalls =
    filter === 'key' && !limit
      ? source.filter((b) => b.is_wicket || b.runs === 4 || b.runs === 6)
      : source;
  const overGroups = groupBallsByOver(filteredBalls);

  return (
    <section role="feed" aria-label="Play by play commentary">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="kb-eyebrow !text-[var(--kb-text)]">Play-by-Play</h2>
        <div className={`kb-segment inline-flex p-0.5 text-[12px] font-bold ${limit ? 'hidden' : ''}`}>
          {([['all', 'All'], ['key', '4s · 6s · W']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${
                filter === k ? 'bg-[var(--kb-active-pill)] text-[var(--kb-text)]' : 'text-[var(--kb-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {inningsSummary && (
        <div className="glass-panel mb-4 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold">
              Innings {inningsSummary.innings} · {inningsSummary.score} ({inningsSummary.overs} ov)
            </span>
            <span className="kb-eyebrow">Recap</span>
          </div>
          <ul className="mt-2 space-y-1 text-[13px] text-[var(--kb-text-2)]">
            {inningsSummary.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--kb-gold)]" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {filteredBalls.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--kb-muted)]">No boundaries or wickets recorded yet.</p>
      ) : (
        overGroups.map((group) => (
          <div key={group.key} className="mb-5">
            <p className="kb-eyebrow mb-3 flex items-center justify-between normal-case">
              <span className="uppercase">
                Over {group.overNum} · Inn {group.innings}
              </span>
              <span className="font-display tabular-score text-[12px]">
                {group.totalRuns} runs{group.wickets > 0 && <span className="ml-2 text-[var(--kb-red)]">{group.wickets}W</span>}
              </span>
            </p>

            <div className="space-y-2.5">
              {group.balls.map((ball) => {
                const { label, cls } = getBallBadge(ball);
                const isLatest = ball.seq === latestSeq;
                const timeStr = formatTimeShort(ball.created_at);
                const expanded = open === ball.seq;
                return (
                  <article
                    key={ball.seq}
                    className={`glass-panel ${isLatest ? 'animate-row-highlight' : ''}`}
                  >
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : ball.seq)}
                      className="grid w-full grid-cols-[52px_1fr_auto] items-center gap-3.5 px-4 py-3.5 text-left"
                    >
                      <span
                        className={`font-score inline-flex h-[52px] w-[52px] items-center justify-center rounded-2xl text-[28px] ${cls} ${
                          isLatest ? 'animate-ball-in' : ''
                        }`}
                      >
                        {label}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold leading-snug">{formatDeliveryHeadline(ball)}</span>
                        <span className="font-display tabular-score text-xs font-semibold text-[var(--kb-muted)]">
                          Over {ball.over_num - 1}.{ball.ball_in_over}
                        </span>
                      </span>
                      <span className="font-display tabular-score text-right text-xs font-bold text-[var(--kb-muted)]">
                        {scoreAfter.get(ball.seq)}
                      </span>
                    </button>

                    <div
                      className="grid transition-[grid-template-rows] duration-300"
                      style={{ gridTemplateRows: expanded ? '1fr' : '0fr', transitionTimingFunction: 'var(--kb-ease-out)' }}
                    >
                      <div className="overflow-hidden">
                        <div className="border-t border-[var(--kb-border-soft)] text-sm">
                          {ball.commentary && <p className="px-4 pt-3 text-[var(--kb-text-2)]">{ball.commentary}</p>}
                          <div className="flex justify-between px-4 py-2.5 text-[var(--kb-text-2)]">
                            <span>Score after</span>
                            <b className="font-display tabular-score text-[var(--kb-text)]">{scoreAfter.get(ball.seq)}</b>
                          </div>
                          {timeStr && (
                            <div className="flex justify-between border-t border-[var(--kb-border-soft)] px-4 py-2.5 text-[var(--kb-text-2)]">
                              <span>Time</span>
                              <b className="font-display tabular-score text-[var(--kb-text)]">{timeStr}</b>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ))
      )}

      {limit && onViewAll && balls.length > limit && (
        <button type="button" onClick={onViewAll} className="kb-btn kb-btn-secondary w-full">
          Full play-by-play
        </button>
      )}
    </section>
  );
}
