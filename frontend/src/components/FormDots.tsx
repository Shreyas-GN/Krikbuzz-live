const TONE = { W: 'bg-[var(--kb-text)] text-[var(--kb-bg)]', L: 'bg-[var(--kb-surface-hover)] text-[var(--kb-muted)]', T: 'bg-[var(--kb-surface-hover)] text-[var(--kb-text-2)]' } as const;

/** Last results, oldest first: W filled, L and T quiet. */
export function FormDots({ form }: { form: Array<'W' | 'L' | 'T'> | undefined }) {
  if (!form || form.length === 0) return <span className="text-[var(--kb-muted)]">–</span>;
  return (
    <span className="inline-flex gap-1" aria-label={`Last ${form.length}: ${form.join(' ')}`}>
      {form.map((r, i) => (
        <span key={i} className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold ${TONE[r]}`}>
          {r}
        </span>
      ))}
    </span>
  );
}
