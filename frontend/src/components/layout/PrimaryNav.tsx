import { useSlider } from '../../utils/useSlider';
import { NAV_ITEMS, sectionFor, type NavSection } from './BottomNavigation';

interface PrimaryNavProps {
  active: NavSection;
  onChange: (section: NavSection) => void;
}

/** Desktop nav: a glass capsule with a pill that slides to the current section. */
export function PrimaryNav({ active, onChange }: PrimaryNavProps) {
  const current = sectionFor(active);
  const groupRef = useSlider<HTMLDivElement>(current);
  return (
    <nav aria-label="Primary navigation" className="hidden justify-self-start lg:block">
      <div ref={groupRef} className="kb-navgroup">
        <span className="kb-slider-pill" aria-hidden="true" />
        {NAV_ITEMS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-current={current === key ? 'page' : undefined}
            className="kb-nav-link inline-flex items-center gap-2"
          >
            {label}
            {key === 'match' && <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" />}
          </button>
        ))}
      </div>
    </nav>
  );
}
