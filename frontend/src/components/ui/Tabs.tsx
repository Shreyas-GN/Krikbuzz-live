import { useSlider } from '../../utils/useSlider';

interface TabsProps<K extends string> {
  tabs: ReadonlyArray<{ key: K; label: string }>;
  active: K;
  onChange: (key: K) => void;
  label: string;
}

/** Text tabs with a gradient underline that slides to the active one; scrolls sideways on small screens. */
export function Tabs<K extends string>({ tabs, active, onChange, label }: TabsProps<K>) {
  const ref = useSlider<HTMLDivElement>(active);
  return (
    <div ref={ref} role="tablist" aria-label={label} className="kb-slide kb-no-scrollbar flex gap-6 overflow-x-auto border-b border-[var(--kb-border-soft)]">
      <span className="kb-slider" aria-hidden="true" />
      {tabs.map((t) => (
        <button key={t.key} role="tab" type="button" aria-selected={active === t.key} onClick={() => onChange(t.key)} className="kb-tab">
          {t.label}
        </button>
      ))}
    </div>
  );
}
