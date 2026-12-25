import { useEffect } from 'react';
import type { MatchTab } from '../../utils/useRoute';
import { useSlider } from '../../utils/useSlider';

const TABS: Array<{ key: MatchTab; label: string }> = [
  { key: 'overview', label: 'Summary' },
  { key: 'commentary', label: 'Play-by-Play' },
  { key: 'scorecard', label: 'Box Score' },
  { key: 'squads', label: 'Squads' },
  { key: 'overs', label: 'Overs' },
  { key: 'statistics', label: 'Stats' },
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
  const listRef = useSlider<HTMLDivElement>(active);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [active]);

  return (
    <div className="kb-tabbar sticky top-[76px] z-20 border-b border-[var(--kb-border-soft)] px-4 sm:px-5">
      <div
        ref={listRef}
        role="tablist"
        aria-label="Match sections"
        className="kb-slide kb-no-scrollbar mx-auto flex max-w-[1100px] xl:max-w-[1280px] gap-6 overflow-x-auto"
      >
        <span className="kb-slider" aria-hidden="true" />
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
