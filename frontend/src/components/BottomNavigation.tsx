import { Activity, Globe, Home, ListChecks, Newspaper, Trophy } from 'lucide-react';

export type NavSection = 'matches' | 'match' | 'series' | 'leaderboard' | 'real' | 'news' | 'archives' | 'admin';

interface NavProps {
  active: NavSection;
  onChange: (section: NavSection) => void;
}

/** Single source of truth for the primary sections, shared by the mobile and desktop navs. */
export const NAV_ITEMS: Array<{ key: NavSection; label: string; Icon: typeof Activity }> = [
  { key: 'matches', label: 'Home', Icon: Home },
  { key: 'match', label: 'Live', Icon: Activity },
  { key: 'news', label: 'News', Icon: Newspaper },
  { key: 'series', label: 'Series', Icon: ListChecks },
  { key: 'real', label: 'Real', Icon: Globe },
  { key: 'leaderboard', label: 'Ranks', Icon: Trophy },
];

/**
 * Mobile floating dock. The active tab grows into a labelled capsule (flex-grow
 * animates the change); inactive tabs collapse to icons and keep their name
 * through aria-label. The Live icon carries a pulse dot.
 */
export function BottomNavigation({ active, onChange }: NavProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="kb-dock fixed bottom-3 left-1/2 z-40 flex w-[min(360px,calc(100%-24px))] -translate-x-1/2 gap-1 p-1.5 lg:hidden"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      {NAV_ITEMS.map(({ key, label, Icon }) => {
        const isActive = active === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-label={label}
            aria-current={isActive ? 'page' : undefined}
            className={`kb-dock-item ${isActive ? 'kb-dock-item-active' : ''}`}
          >
            <span className="relative inline-flex">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {key === 'match' && !isActive && <span className="kb-live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-[var(--kb-red)]" />}
            </span>
            <span className="kb-dock-label" aria-hidden="true">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
