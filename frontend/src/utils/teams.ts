/**
 * Team identity for display. Mirrors server/src/tournament/squads.ts (code, short name, name, colour) so the
 * UI can render a team before any request returns; the full squads still come from /api/teams/:code.
 */
export interface TeamBrand {
  code: string;
  short: string;
  name: string;
  women: boolean;
  color: string;
}

const T = (code: string, short: string, name: string, women: boolean, color: string): TeamBrand => ({
  code,
  short,
  name,
  women,
  color,
});

export const TEAM_BRANDS: Record<string, TeamBrand> = Object.fromEntries(
  [
    T('IND', 'IND', 'India', false, '#2f6bff'),
    T('AUS', 'AUS', 'Australia', false, '#f2b705'),
    T('ENG', 'ENG', 'England', false, '#d4213d'),
    T('NZ', 'NZ', 'New Zealand', false, '#8a9199'),
    T('PAK', 'PAK', 'Pakistan', false, '#2e8b57'),
    T('SA', 'SA', 'South Africa', false, '#0f9d7a'),
    T('INDW', 'IND', 'India Women', true, '#2f6bff'),
    T('AUSW', 'AUS', 'Australia Women', true, '#f2b705'),
    T('ENGW', 'ENG', 'England Women', true, '#d4213d'),
    T('NZW', 'NZ', 'New Zealand Women', true, '#8a9199'),
    T('SAW', 'SA', 'South Africa Women', true, '#0f9d7a'),
  ].map((t) => [t.code, t])
);

const FALLBACK: Omit<TeamBrand, 'code'> = { short: '', name: '', women: false, color: '#3b4252' };

export const teamBrand = (code: string): TeamBrand => {
  const known = TEAM_BRANDS[code];
  if (known) return known;
  return { ...FALLBACK, code, short: code.toUpperCase().slice(0, 3), name: code };
};

export const teamName = (code: string): string => teamBrand(code).name;
export const teamShort = (code: string): string => teamBrand(code).short;

/** Black or white text, whichever reads better on the team colour. */
export function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#111114' : '#ffffff';
}
