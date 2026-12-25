interface CurrentOverTrackerProps {
  overNum: number;
  deliveries: string[];
}

/** Picks the badge colour for one delivery label (W, 4, 6, wd, ...). */
function getDeliveryClass(label: string): string {
  if (label === 'W') {
    return 'border-[var(--kb-red)]/60 bg-[var(--kb-red)] text-white';
  }
  if (label === '6') {
    return 'border-[var(--kb-amber)]/60 bg-[var(--kb-amber)] text-[#0A0C06]';
  }
  if (label === '4') {
    return 'border-[var(--kb-green)]/60 bg-[var(--kb-green)] text-[var(--kb-green-ink)]';
  }
  if (label.includes('Wd') || label.includes('Nb')) {
    return 'border-[var(--kb-border)] bg-[var(--kb-surface-tint)] text-[var(--kb-text-2)]';
  }
  if (label === '0') {
    return 'border-[var(--kb-border-soft)] bg-[var(--kb-surface-tint)] text-[var(--kb-muted)]';
  }
  return 'border-[var(--kb-border)] bg-[var(--kb-surface-hover)] text-[var(--kb-text)]';
}

/** Row of badges showing every delivery bowled so far in the current over. */
export function CurrentOverTracker({ overNum, deliveries }: CurrentOverTrackerProps) {
  const emptySlots = Math.max(
    0,
    6 - deliveries.filter((d) => !d.includes('Wd') && !d.includes('Nb')).length
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 ">
      <span className="kb-eyebrow">
        Over {overNum}
      </span>

      <div className="flex flex-wrap items-center gap-1.5" aria-label={`Over ${overNum} deliveries`}>
        {deliveries.length === 0 ? (
          <span className="text-xs text-[var(--kb-muted)]">Awaiting first delivery</span>
        ) : (
          deliveries.map((item, idx) => {
            const isNewest = idx === deliveries.length - 1;
            return (
              <span
                key={`${overNum}-${idx}-${item}`}
                className={`font-display tabular-score inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-2 text-sm font-bold transition-transform ${getDeliveryClass(
                  item
                )} ${isNewest ? 'animate-ball-in ring-2 ring-[var(--kb-border)]' : ''}`}
              >
                {item === '0' ? '•' : item}
              </span>
            );
          })
        )}

        {deliveries.length > 0 &&
          Array.from({ length: emptySlots }).map((_, i) => (
            <span
              key={`empty-${i}`}
              aria-hidden="true"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-[var(--kb-border)] bg-[var(--kb-surface-tint)]"
            />
          ))}
      </div>
    </div>
  );
}
