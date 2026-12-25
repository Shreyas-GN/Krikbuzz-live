import type { MatchInfo } from '../types';
import { teamBrand } from './teams';

/** Length of an innings in overs; the legacy demo matches are 5-over games. */
export const oversOf = (m: Pick<MatchInfo, 'overs'> | null | undefined): number => m?.overs ?? 5;

export const maxBallsOf = (m: Pick<MatchInfo, 'overs'> | null | undefined): number => oversOf(m) * 6;

/** "T20I", "ODI", "Women's ODI". */
export function formatLabel(m: Pick<MatchInfo, 'format' | 'gender' | 'series'>): string {
  const base = m.format === 'ODI' ? 'ODI' : m.series ? 'T20I' : 'T20';
  return m.gender === 'women' ? `Women's ${base}` : base;
}

const TIME = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

export function whenLabel(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return (withTime ? TIME : DAY).format(d);
}

export type MatchState = 'live' | 'break' | 'final' | 'next';

export function stateOf(m: Pick<MatchInfo, 'status'>): MatchState {
  if (m.status === 'completed') return 'final';
  if (m.status === 'upcoming') return 'next';
  if (m.status === 'innings_break') return 'break';
  return 'live';
}

/** Which side won, from the stored result text ("India won by 5 wickets"). */
export function winnerOf(m: Pick<MatchInfo, 'result_text' | 'team_a' | 'team_b'>): 'a' | 'b' | null {
  const text = m.result_text;
  if (!text) return null;
  if (text.startsWith(`${m.team_a} won`)) return 'a';
  if (text.startsWith(`${m.team_b} won`)) return 'b';
  return null;
}

/** Result sentence with the team code swapped for the team's name: "India Women won by 5 wickets". */
export function resultLine(m: Pick<MatchInfo, 'result_text' | 'team_a' | 'team_b'>): string {
  const text = m.result_text;
  if (!text) return '';
  for (const code of [m.team_a, m.team_b]) {
    if (text.startsWith(`${code} won`)) return text.replace(code, teamBrand(code).name);
  }
  return text;
}

/** "Won by 5 wkts" style short result for the status pill. */
export function shortResult(text: string | null | undefined): string {
  if (!text) return 'Final';
  const m = text.match(/won by (\d+) (runs?|wickets?)/i);
  if (m) return `Won by ${m[1]} ${m[2].toLowerCase().startsWith('w') ? (m[1] === '1' ? 'wkt' : 'wkts') : m[2]}`;
  return /tied/i.test(text) ? 'Tied' : 'Final';
}
