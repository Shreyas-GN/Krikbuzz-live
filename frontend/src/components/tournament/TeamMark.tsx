import { inkFor, teamBrand } from '../../utils/teams';
import { Flag, hasFlag } from './Flag';

interface TeamMarkProps {
  code: string;
  active?: boolean;
  size?: 'xs' | 'sm' | 'lg';
}

/** Round badge in the team's colour showing its short code; women's sides carry a small W. */
export function TeamMark({ code, active = false, size = 'sm' }: TeamMarkProps) {
  const brand = teamBrand(code);
  const flagged = hasFlag(code);
  const dimension =
    size === 'lg' ? 'h-14 w-14 text-base' : size === 'xs' ? 'h-5 w-5 text-[7px]' : 'h-9 w-9 text-[11px]';

  return (
    <span
      aria-hidden="true"
      className={`font-display relative inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-wide ${dimension} ${
        active ? 'ring-2 ring-[var(--kb-text)] ring-offset-2 ring-offset-[var(--kb-bg)]' : ''
      }`}
      style={{ backgroundColor: brand.color, color: inkFor(brand.color) }}
    >
      {flagged ? (
        <span className="h-full w-full overflow-hidden rounded-full ring-1 ring-inset ring-[var(--kb-border)]">
          <Flag code={code} />
        </span>
      ) : (
        brand.short
      )}
      {brand.women && size !== 'xs' && (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-[14px] w-[14px] items-center justify-center rounded-full bg-[var(--kb-bg)] text-[8px] font-extrabold text-[var(--kb-text)] ring-1 ring-[var(--kb-border)]">
          W
        </span>
      )}
    </span>
  );
}
