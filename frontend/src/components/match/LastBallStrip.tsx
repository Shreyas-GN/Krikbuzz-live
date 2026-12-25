import type { Ball } from '../../types';
import { useNow } from '../../utils/useNow';

interface LastBallStripProps {
  ball: Ball | null;
  /** Client timestamp (ms) when the ball arrived; used for the "Ns ago" label. */
  receivedAt: number | null;
  /** Highlights the strip with an impact animation only for balls that arrived live. */
  animate: boolean;
}

/** Classifies a ball into a display tone and a screen-reader sentence. */
function outcome(ball: Ball): { label: string; tone: 'wicket' | 'six' | 'four' | 'extra' | 'dot' | 'run'; spoken: string } {
  if (ball.is_wicket) return { label: 'W', tone: 'wicket', spoken: `Wicket, ${ball.wicket_type ?? 'out'}` };
  if (ball.extra_type === 'wide') return { label: 'Wd', tone: 'extra', spoken: 'Wide' };
  if (ball.extra_type === 'noball') {
    const total = ball.runs + ball.extras;
    return { label: `${total}Nb`, tone: 'extra', spoken: `No ball, ${total} runs` };
  }
  if (ball.runs === 6) return { label: '6', tone: 'six', spoken: 'Six' };
  if (ball.runs === 4) return { label: '4', tone: 'four', spoken: 'Four' };
  if (ball.runs === 0) return { label: '•', tone: 'dot', spoken: 'Dot ball' };
  return { label: String(ball.runs), tone: 'run', spoken: `${ball.runs} run${ball.runs === 1 ? '' : 's'}` };
}

const TONE_CLASS: Record<ReturnType<typeof outcome>['tone'], string> = {
  wicket: 'bg-[var(--kb-red)] text-white border-[var(--kb-red)]',
  six: 'bg-[var(--kb-amber)] text-[#0A0C06] border-[var(--kb-amber)]',
  four: 'bg-[var(--kb-green)] text-[var(--kb-green-ink)] border-[var(--kb-green)]',
  extra: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text)] border-[var(--kb-border)]',
  dot: 'bg-[var(--kb-surface-tint)] text-[var(--kb-muted)] border-[var(--kb-border)]',
  run: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text)] border-[var(--kb-border)]',
};

/** "just now" / "12s ago" style label; null when no ball has arrived yet. */
function ageLabel(receivedAt: number | null, now: number): string | null {
  if (receivedAt === null) return null;
  const seconds = Math.max(0, Math.round((now - receivedAt) / 1000));
  if (seconds < 3) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

/** Banner for the most recent delivery, announced politely to screen readers. */
export function LastBallStrip({ ball, receivedAt, animate }: LastBallStripProps) {
  const now = useNow(receivedAt !== null);
  if (!ball) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-[var(--kb-border)] px-3 py-2.5 text-xs text-[var(--kb-muted)]">
        Waiting for the first delivery…
      </div>
    );
  }

  const o = outcome(ball);
  const impact = animate && (o.tone === 'wicket' || o.tone === 'six' || o.tone === 'four');
  const age = ageLabel(receivedAt, now);

  return (
    <section
      aria-label="Last ball"
      className="flex items-center gap-3 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface-2)] px-3.5 py-3"
    >
      <span
        key={ball.seq}
        className={`font-display tabular-score flex h-14 min-w-14 shrink-0 items-center justify-center rounded-full border px-2 font-score text-3xl ${TONE_CLASS[o.tone]} ${
          animate ? 'animate-ball-pop' : ''
        } ${impact ? 'animate-impact-ring' : ''}`}
        aria-hidden="true"
      >
        {o.label}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--kb-muted)]">
          <span className="truncate">
            <span className="font-display tabular-score font-semibold text-[var(--kb-text-2)]">
              {ball.over_num - 1}.{ball.ball_in_over}
            </span>{' '}
            · {ball.bowler} to {ball.batsman}
          </span>
          {age && <span className="shrink-0">{age}</span>}
        </div>
        <p className="mt-0.5 text-[13px] leading-snug text-[var(--kb-text)]" aria-live="polite">
          <span className="sr-only">{o.spoken}. </span>
          {ball.commentary ?? <span className="text-[var(--kb-muted)]">No commentary yet</span>}
        </p>
      </div>
    </section>
  );
}
