import { useCallback, useEffect, useRef, useState } from 'react';

/** Sub-views of one match. The first is the default and is omitted from the URL. */
const MATCH_TABS = [
  'overview',
  'commentary',
  'scorecard',
  'squads',
  'statistics',
  'overs',
  'predict',
  'leaderboard',
  'chat',
] as const;
export type MatchTab = (typeof MATCH_TABS)[number];

export const TEAM_TABS = ['schedule', 'standings', 'stats', 'squad'] as const;
export type TeamTab = (typeof TEAM_TABS)[number];

type Route =
  | { page: 'matches' }
  | { page: 'match'; matchId: string; tab: MatchTab }
  | { page: 'series'; competition: string | null }
  | { page: 'teams' }
  | { page: 'team'; code: string; tab: TeamTab }
  | { page: 'player'; code: string; slug: string }
  | { page: 'leaderboard' }
  | { page: 'real' }
  | { page: 'news' }
  | { page: 'archives' }
  | { page: 'admin' };

export const matchPath = (matchId: string, tab: MatchTab = 'overview') =>
  tab === 'overview' ? `/match/${encodeURIComponent(matchId)}` : `/match/${encodeURIComponent(matchId)}/${tab}`;

export const teamPath = (code: string, tab: TeamTab = 'schedule') =>
  tab === 'schedule' ? `/team/${encodeURIComponent(code)}` : `/team/${encodeURIComponent(code)}/${tab}`;
export const playerPath = (code: string, slug: string) =>
  `/player/${encodeURIComponent(code)}/${encodeURIComponent(slug)}`;
export const standingsPath = (competition?: string | null) =>
  competition ? `/series/${encodeURIComponent(competition)}` : '/series';

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean);
  if (parts[0] === 'match' && parts[1] && parts[1] !== 'demo') {
    const tab = MATCH_TABS.find((t) => t === parts[2]) ?? 'overview';
    return { page: 'match', matchId: decodeURIComponent(parts[1]), tab };
  }
  if (parts[0] === 'series') return { page: 'series', competition: parts[1] ? decodeURIComponent(parts[1]) : null };
  if (parts[0] === 'teams') return { page: 'teams' };
  if (parts[0] === 'team' && parts[1]) {
    const tab = TEAM_TABS.find((t) => t === parts[2]) ?? 'schedule';
    return { page: 'team', code: decodeURIComponent(parts[1]), tab };
  }
  if (parts[0] === 'player' && parts[1] && parts[2]) {
    return { page: 'player', code: decodeURIComponent(parts[1]), slug: decodeURIComponent(parts[2]) };
  }
  if (parts[0] === 'leaderboard') return { page: 'leaderboard' };
  if (parts[0] === 'real') return { page: 'real' };
  if (parts[0] === 'news') return { page: 'news' };
  if (parts[0] === 'archives') return { page: 'archives' };
  if (parts[0] === 'admin') return { page: 'admin' };
  return { page: 'matches' };
}

/**
 * Minimal hash router: every view has a shareable URL and the browser back button works,
 * without adding a routing dependency or server-side rewrites.
 */
export function useRoute(): [Route, (path: string) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const previous = useRef(route);

  useEffect(() => {
    const onChange = () => {
      const next = parseRoute(window.location.hash);
      const prev = previous.current;
      previous.current = next;
      setRoute(next);
      // Switching tabs inside one match keeps the reader's place; any other navigation starts at the top.
      const sameMatch = prev.page === 'match' && next.page === 'match' && prev.matchId === next.matchId;
      if (!sameMatch) window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((path: string) => {
    window.location.hash = path;
  }, []);

  return [route, navigate];
}
