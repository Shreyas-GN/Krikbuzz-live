import type { Db } from '../core/db.js';
/**
 * Real cricket fixtures and scores from CricketData.org (cricScore endpoint), kept strictly separate
 * from the simulated Krikbuzz matches. The API key never leaves the Worker.
 *
 * The free plan allows 100 requests/day, so the upstream response is cached in the database for 20 minutes
 * (at most 72 upstream calls/day across all instances) and a failed refresh serves the stale copy.
 */

export const REAL_FEED_TTL_MS = 20 * 60_000;
const CACHE_KEY = 'cricketdata:cricScore';
const UPSTREAM = 'https://api.cricapi.com/v1/cricScore';
const UPSTREAM_TIMEOUT_MS = 6000;
const MAX_MATCHES = 60;

export type RealMatchState = 'live' | 'upcoming' | 'result';

export interface RealTeam {
  name: string;
  code: string | null;
  score: string;
  logo: string | null;
}

export interface RealMatch {
  id: string;
  series: string;
  format: string;
  state: RealMatchState;
  status: string;
  startsAt: string | null;
  teams: [RealTeam, RealTeam];
}

export interface RealFeed {
  matches: RealMatch[];
  /** ISO time the upstream data was fetched; older than the TTL means a stale copy is being served. */
  fetchedAt: string;
  stale: boolean;
}

interface UpstreamItem {
  id?: string;
  dateTimeGMT?: string;
  matchType?: string;
  status?: string;
  ms?: string;
  t1?: string;
  t2?: string;
  t1s?: string;
  t2s?: string;
  t1img?: string;
  t2img?: string;
  series?: string;
}

/** "Brisbane Heat [BRH]" -> { name, code }. */
export function parseTeam(raw: string | undefined): { name: string; code: string | null } {
  const text = (raw ?? '').trim();
  const m = /^(.*?)\s*\[([^\]]+)\]$/.exec(text);
  return m ? { name: m[1].trim() || text, code: m[2].trim() } : { name: text || 'TBC', code: null };
}

/** Only https images from the provider's own CDN are passed through to the browser. */
function safeLogo(url: string | undefined): string | null {
  return url && /^https:\/\/g\.cricapi\.com\//.test(url) ? url : null;
}

export function normalizeMatch(item: UpstreamItem): RealMatch | null {
  if (!item.id || !item.t1 || !item.t2) return null;
  const state: RealMatchState = item.ms === 'live' ? 'live' : item.ms === 'result' ? 'result' : 'upcoming';
  const a = parseTeam(item.t1);
  const b = parseTeam(item.t2);
  return {
    id: item.id,
    series: item.series?.trim() || 'Cricket',
    format: (item.matchType ?? '').toUpperCase(),
    state,
    status: item.status?.trim() ?? '',
    startsAt: item.dateTimeGMT ? `${item.dateTimeGMT}Z` : null,
    teams: [
      { ...a, score: item.t1s?.trim() ?? '', logo: safeLogo(item.t1img) },
      { ...b, score: item.t2s?.trim() ?? '', logo: safeLogo(item.t2img) },
    ],
  };
}

/** Live first, then upcoming (soonest first), then results (most recent first); capped to keep the payload small. */
export function normalizeFeed(items: UpstreamItem[]): RealMatch[] {
  const time = (m: RealMatch) => (m.startsAt ? Date.parse(m.startsAt) : 0);
  const matches = items.map(normalizeMatch).filter((m): m is RealMatch => m !== null);
  const live = matches.filter((m) => m.state === 'live').sort((x, y) => time(y) - time(x));
  const upcoming = matches.filter((m) => m.state === 'upcoming').sort((x, y) => time(x) - time(y));
  const results = matches.filter((m) => m.state === 'result').sort((x, y) => time(y) - time(x));
  return [...live, ...upcoming.slice(0, 25), ...results.slice(0, 25)].slice(0, MAX_MATCHES);
}

function logFeedFailure(event: string, detail: Record<string, unknown>): void {
  console.error(JSON.stringify({ level: 'error', feed: 'cricketdata', event, ...detail }));
}

async function fetchUpstream(apiKey: string): Promise<RealMatch[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(`${UPSTREAM}?apikey=${encodeURIComponent(apiKey)}`, { signal: controller.signal });
    if (!res.ok) {
      logFeedFailure('http_status', { status: res.status });
      return null;
    }
    const body = (await res.json()) as { status?: string; reason?: string; data?: UpstreamItem[] };
    if (body.status !== 'success' || !Array.isArray(body.data)) {
      logFeedFailure('bad_payload', { upstreamStatus: body.status, reason: body.reason });
      return null;
    }
    return normalizeFeed(body.data);
  } catch (err) {
    // The request URL carries the api key and some runtimes echo it in error messages, so it is redacted first.
    const message = err instanceof Error ? err.message.split(apiKey).join('[redacted]').slice(0, 200) : 'unknown';
    logFeedFailure('fetch_error', { error: err instanceof Error ? err.name : 'unknown', message });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Returns the cached feed when fresh, otherwise refreshes it; on upstream failure serves the stale copy, else null. */
export async function getRealFeed(db: Db, apiKey: string, now = Date.now()): Promise<RealFeed | null> {
  const row = await db
    .prepare('SELECT payload, fetched_at FROM feed_cache WHERE key = ?')
    .bind(CACHE_KEY)
    .first<{ payload: string; fetched_at: number }>();

  if (row && now - row.fetched_at < REAL_FEED_TTL_MS) {
    return { matches: JSON.parse(row.payload) as RealMatch[], fetchedAt: new Date(row.fetched_at).toISOString(), stale: false };
  }

  const fresh = await fetchUpstream(apiKey);
  if (fresh) {
    await db
      .prepare(
        'INSERT INTO feed_cache (key, payload, fetched_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET payload = ?2, fetched_at = ?3'
      )
      .bind(CACHE_KEY, JSON.stringify(fresh), now)
      .run();
    return { matches: fresh, fetchedAt: new Date(now).toISOString(), stale: false };
  }

  if (row) {
    return { matches: JSON.parse(row.payload) as RealMatch[], fetchedAt: new Date(row.fetched_at).toISOString(), stale: true };
  }
  return null;
}
