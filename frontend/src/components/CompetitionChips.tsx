export const COMPETITION_CHIPS: Array<{ id: string | null; label: string }> = [
  { id: null, label: 'All' },
  { id: 'm-t20', label: "Men's T20" },
  { id: 'w-t20', label: "Women's T20" },
  { id: 'm-odi', label: "Men's ODI" },
  { id: 'w-odi', label: "Women's ODI" },
];

interface CompetitionChipsProps {
  value: string | null;
  onChange: (id: string | null) => void;
  includeAll?: boolean;
}

/** Competition filter: horizontal chips that scroll on small screens. */
export function CompetitionChips({ value, onChange, includeAll = true }: CompetitionChipsProps) {
  return (
    <div role="group" aria-label="Competition" className="kb-no-scrollbar -mx-3.5 flex gap-2 overflow-x-auto px-3.5 sm:mx-0 sm:px-0">
      {COMPETITION_CHIPS.filter((c) => includeAll || c.id).map((c) => (
        <button key={c.label} type="button" className="kb-chip" aria-pressed={value === c.id} onClick={() => onChange(c.id)}>
          {c.label}
        </button>
      ))}
    </div>
  );
}
