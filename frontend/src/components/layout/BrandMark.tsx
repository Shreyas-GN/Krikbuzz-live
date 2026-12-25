import { useId } from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * Krikbuzz seam-ball mark. Disc follows the theme accent; the seam is fixed ink so it
 * reads on both the dark (#3ddc97) and light (#0b8f55) accent. Master artwork: brand/logo.
 */
export function BrandMark({ size = 24 }: BrandMarkProps) {
  const clipId = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" className="shrink-0">
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="27" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="27" fill="var(--kb-accent)" />
      <g clipPath={`url(#${clipId})`} fill="none" stroke="#0b0b0e" strokeLinecap="round">
        <path d="M19.4 2 C33 22 33 42 19.4 62" strokeWidth="4.2" />
        <path d="M19.4 2 C33 22 33 42 19.4 62" transform="translate(-5 0)" strokeWidth="2.4" strokeDasharray="0.1 5" />
        <path d="M19.4 2 C33 22 33 42 19.4 62" transform="translate(5 0)" strokeWidth="2.4" strokeDasharray="0.1 5" />
      </g>
    </svg>
  );
}
