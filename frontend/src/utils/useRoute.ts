import { useCallback, useEffect, useRef, useState } from 'react';

/** Sub-views of one match. The first is the default and is omitted from the URL. */
const MATCH_TABS = [
  'overview',
  'commentary',
  'scorecard',
  'statistics',
  'overs',
  'predict',
  'leaderboard',
  'chat',
] as const;
export type MatchTab = (typeof MATCH_TABS)[number];

type Route =
  | { page: 'matches' }
  | { page: 'match'; matchId: string; tab: MatchTab }
  | { page: 'series' }
  | { page: 'leaderboard' }
  | { page: 'real' }
  | { page: 'news' }
  | { page: 'archives' }
  | { page: 'admin' };

export const matchPath = (matchId: string, tab: MatchTab = 'overview') =>
  tab === 'overview' ? `/match/${encodeURIComponent(matchId)}` : `/match/${encodeURIComponent(matchId)}/${tab}`;

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean);
  if (parts[0] === 'match' && parts[1]) {
    const tab = MATCH_TABS.find((t) => t === parts[2]) ?? 'overview';
    return { page: 'match', matchId: decodeURIComponent(parts[1]), tab };
  }
  if (parts[0] === 'series') return { page: 'series' };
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
