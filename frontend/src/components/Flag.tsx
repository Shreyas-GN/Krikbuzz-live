import type { ReactNode } from 'react';

/** Five-pointed star as an SVG polygon. */
function star(cx: number, cy: number, r: number, fill: string, key?: string | number) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.4;
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
  return <polygon key={key} points={pts} fill={fill} />;
}

/** Union Jack, drawn at 20x20 and placed by the caller. */
const UnionJack = ({ size = 20, x = 0, y = 0 }: { size?: number; x?: number; y?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${size / 20})`}>
    <rect width="20" height="20" fill="#012169" />
    <path d="M0 0L20 20M20 0L0 20" stroke="#fff" strokeWidth="3.5" />
    <path d="M0 0L20 20M20 0L0 20" stroke="#C8102E" strokeWidth="1.4" />
    <path d="M10 0V20M0 10H20" stroke="#fff" strokeWidth="6" />
    <path d="M10 0V20M0 10H20" stroke="#C8102E" strokeWidth="3.4" />
  </g>
);

/**
 * Each flag is composed for a square (circular) crop of the real flag's centre, so details such as
 * the Union Jack canton stay visible. They are simplified drawings, not exact reproductions.
 */
const FLAGS: Record<string, ReactNode> = {
  IND: (
    <>
      <rect width="40" height="14" fill="#FF9933" />
      <rect y="13" width="40" height="14" fill="#fff" />
      <rect y="26" width="40" height="14" fill="#138808" />
      <circle cx="20" cy="20" r="5.2" fill="none" stroke="#000080" strokeWidth="1" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (Math.PI / 4) * i;
        return <line key={i} x1="20" y1="20" x2={20 + 5.2 * Math.cos(a)} y2={20 + 5.2 * Math.sin(a)} stroke="#000080" strokeWidth="0.7" />;
      })}
    </>
  ),
  ENG: (
    <>
      <rect width="40" height="40" fill="#fff" />
      <rect x="16.5" width="7" height="40" fill="#CE1124" />
      <rect y="16.5" width="40" height="7" fill="#CE1124" />
    </>
  ),
  AUS: (
    <>
      <rect width="40" height="40" fill="#012169" />
      <UnionJack size={22} />
      {star(11, 30, 5, '#fff')}
      {star(30, 8, 2.6, '#fff', 'a')}
      {star(35, 19, 2.6, '#fff', 'b')}
      {star(30, 31, 2.6, '#fff', 'c')}
      {star(24, 21, 2.6, '#fff', 'd')}
    </>
  ),
  NZ: (
    <>
      <rect width="40" height="40" fill="#012169" />
      <UnionJack size={22} />
      {[[30, 8], [35, 18], [28, 31], [23, 21]].map(([cx, cy], i) => (
        <g key={i}>
          {star(cx, cy, 3.4, '#fff', 'w')}
          {star(cx, cy, 2.4, '#CC142B', 'r')}
        </g>
      ))}
    </>
  ),
  PAK: (
    <>
      <rect width="40" height="40" fill="#01411C" />
      <rect width="10" height="40" fill="#fff" />
      <circle cx="26" cy="21" r="9" fill="#fff" />
      <circle cx="29.5" cy="18.5" r="8" fill="#01411C" />
      {star(31, 14, 3.2, '#fff')}
    </>
  ),
  SA: (
    <>
      <rect width="40" height="20" fill="#E03C31" />
      <rect y="20" width="40" height="20" fill="#001489" />
      <path d="M-2 2L16 20L42 20M-2 38L16 20" fill="none" stroke="#fff" strokeWidth="12" />
      <path d="M-2 2L16 20L42 20M-2 38L16 20" fill="none" stroke="#007749" strokeWidth="7" />
      <polygon points="0,9 13,20 0,31" fill="#FFB612" />
      <polygon points="0,12.5 9,20 0,27.5" fill="#000" />
    </>
  ),
};

/** Country flag filling its (round) parent; renders nothing if the team has no flag. */
export function Flag({ code }: { code: string }) {
  const art = FLAGS[code.replace(/W$/, '')];
  if (!art) return null;
  return (
    <svg viewBox="0 0 40 40" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true" focusable="false">
      {art}
    </svg>
  );
}

export const hasFlag = (code: string): boolean => code.replace(/W$/, '') in FLAGS;
