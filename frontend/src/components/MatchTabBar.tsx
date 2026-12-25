import { useEffect, useRef } from 'react';
import type { MatchTab } from '../utils/useRoute';

const TABS: Array<{ key: MatchTab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'commentary', label: 'Play-by-Play' },
  { key: 'scorecard', label: 'Scorecard' },
  { key: 'statistics', label: 'Statistics' },
  { key: 'overs', label: 'Overs' },
  { key: 'predict', label: 'Predict' },
  { key: 'leaderboard', label: 'Ranks' },
  { key: 'chat', label: 'Fan wire' },
];

interface MatchTabBarProps {
  active: MatchTab;
  onChange: (tab: MatchTab) => void;
}

/** Centred text tabs with a sliding underline; scrolls sideways on small screens. */
export function MatchTabBar({ active, onChange }: MatchTabBarProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [active]);

  return (
    <div className="sticky top-14 z-20 -mx-3.5 border-b border-[var(--kb-border-soft)] bg-[color-mix(in_srgb,var(--kb-bg)_80%,transparent)] px-3.5 backdrop-blur-xl sm:-mx-6 sm:px-6">
      <div
        ref={listRef}
        role="tablist"
        aria-label="Match sections"
        className="kb-no-scrollbar mx-auto flex max-w-[1100px] gap-7 overflow-x-auto sm:justify-center"
      >
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={active === key}
            onClick={() => onChange(key)}
            className="kb-tab"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
