import { Activity, Globe, Home, Newspaper, Table2, Trophy, Users } from 'lucide-react';

export type NavSection =
  | 'matches'
  | 'match'
  | 'series'
  | 'teams'
  | 'team'
  | 'player'
  | 'leaderboard'
  | 'real'
  | 'news'
  | 'archives'
  | 'admin';

interface NavProps {
  active: NavSection;
  onChange: (section: NavSection) => void;
}

/** Single source of truth for the primary sections. `mobile` items also appear in the bottom tab bar. */
export const NAV_ITEMS: Array<{ key: NavSection; label: string; Icon: typeof Activity; mobile: boolean }> = [
  { key: 'matches', label: 'Home', Icon: Home, mobile: true },
  { key: 'match', label: 'Live', Icon: Activity, mobile: true },
  { key: 'series', label: 'Standings', Icon: Table2, mobile: true },
  { key: 'teams', label: 'Teams', Icon: Users, mobile: true },
  { key: 'news', label: 'News', Icon: Newspaper, mobile: true },
  { key: 'real', label: 'Real', Icon: Globe, mobile: false },
  { key: 'leaderboard', label: 'Ranks', Icon: Trophy, mobile: false },
];

/** Team and player pages belong to the Teams tab. */
const SECTION_OF: Partial<Record<NavSection, NavSection>> = { team: 'teams', player: 'teams', archives: 'matches' };
export const sectionFor = (page: NavSection): NavSection => SECTION_OF[page] ?? page;

/** Mobile tab bar: floating glass capsule, icon over label, a pill slides to the active tab; Live carries a pulse dot. */
export function BottomNavigation({ active, onChange }: NavProps) {
  const current = sectionFor(active);
  const items = NAV_ITEMS.filter((i) => i.mobile);
  const index = items.findIndex((i) => i.key === current);
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="kb-dock inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom))] z-40 flex lg:hidden"
      style={{ ['--i' as string]: Math.max(index, 0), ['--n' as string]: items.length }}
    >
      {index >= 0 && <span className="kb-dock-pill" aria-hidden="true" />}
      {items.map(({ key, label, Icon }) => {
        const isActive = current === key;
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
              {key === 'match' && !isActive && (
                <span className="kb-live-dot absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-[var(--kb-red)]" />
              )}
            </span>
            <span className="kb-dock-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
