import { useLayoutEffect, useRef, useState } from 'react';
import { NAV_ITEMS, type NavSection } from './BottomNavigation';

interface PrimaryNavProps {
  active: NavSection;
  onChange: (section: NavSection) => void;
}

/** Desktop nav: icon + label links with one capsule that glides to the active item. */
export function PrimaryNav({ active, onChange }: PrimaryNavProps) {
  const refs = useRef<Partial<Record<NavSection, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[active];
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  return (
    <nav aria-label="Primary navigation" className="hidden justify-self-center lg:block">
      <div className="kb-navgroup relative">
        {pill && (
          <span
            aria-hidden="true"
            className="kb-nav-pill squishy-pill-indicator"
            style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
          />
        )}
        {NAV_ITEMS.map(({ key, label, Icon }) => (
          <button
            key={key}
            ref={(el) => {
              refs.current[key] = el;
            }}
            type="button"
            onClick={() => onChange(key)}
            aria-current={active === key ? 'page' : undefined}
            className="kb-nav-link relative z-10 inline-flex items-center gap-2"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
            {key === 'match' && <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" />}
          </button>
        ))}
      </div>
    </nav>
  );
}
