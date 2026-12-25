interface TeamMarkProps {
  code: string;
  active?: boolean;
  size?: 'xs' | 'sm' | 'lg';
}

/** Team identity colours used for the scoreboard colour field and crests. */
const TEAM_HEX: Record<string, { main: string; ink: string }> = {
  IND: { main: '#1F56E0', ink: '#FFFFFF' },
  AUS: { main: '#E3AE00', ink: '#16130A' },
  ENG: { main: '#C8102E', ink: '#FFFFFF' },
  PAK: { main: '#0E8A47', ink: '#FFFFFF' },
  SA: { main: '#12806A', ink: '#FFFFFF' },
  NZ: { main: '#2B2F3A', ink: '#FFFFFF' },
};

/** Round badge showing a team's short code. */
export function TeamMark({ code, active = false, size = 'sm' }: TeamMarkProps) {
  const upper = code.toUpperCase().slice(0, 3);
  const palette = TEAM_HEX[upper] ?? { main: '#3B4252', ink: '#FFFFFF' };
  const dimension =
    size === 'lg' ? 'h-14 w-14 text-lg' : size === 'xs' ? 'h-5 w-5 text-[7px]' : 'h-9 w-9 text-[11px]';

  return (
    <span
      aria-hidden="true"
      className={`font-display relative inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-wider ${dimension} ${
        active ? 'ring-2 ring-[var(--kb-text)] ring-offset-2 ring-offset-[var(--kb-bg)]' : ''
      }`}
      style={{ backgroundColor: palette.main, color: palette.ink }}
    >
      {upper}
    </span>
  );
}
