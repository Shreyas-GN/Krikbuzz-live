import { afterEach, describe, expect, it, vi } from 'vitest';
import { REAL_FEED_TTL_MS, getRealFeed, normalizeFeed, parseTeam } from '../src/integrations/realFeed.js';
import { createTestD1 } from './helpers/testdb.js';

const item = (over: Record<string, unknown>) => ({
  id: 'id',
  dateTimeGMT: '2027-01-01T08:15:00',
  matchType: 't20',
  status: 'Match starts at Jan 01, 08:15 GMT',
  ms: 'fixture',
  t1: 'Brisbane Heat [BRH]',
  t2: 'Hobart Hurricanes [HBH]',
  t1s: '',
  t2s: '',
  t1img: 'https://g.cricapi.com/iapi/1.webp',
  t2img: 'https://evil.example/x.png',
  series: 'Big Bash League',
  ...over,
});

const upstreamOk = (items: unknown[]) => Response.json({ status: 'success', data: items, info: { hitsUsed: 1 } });

afterEach(() => vi.unstubAllGlobals());

describe('real feed normalisation', () => {
  it('parses team names and codes', () => {
    expect(parseTeam('Brisbane Heat [BRH]')).toEqual({ name: 'Brisbane Heat', code: 'BRH' });
    expect(parseTeam('Ireland')).toEqual({ name: 'Ireland', code: null });
    expect(parseTeam(undefined)).toEqual({ name: 'TBC', code: null });
  });

  it('orders live, upcoming (soonest first), results (latest first); drops malformed rows; allows only provider logos', () => {
    const matches = normalizeFeed([
      item({ id: 'r-old', ms: 'result', dateTimeGMT: '2026-12-01T00:00:00' }),
      item({ id: 'u-late', dateTimeGMT: '2027-01-05T00:00:00' }),
      item({ id: 'bad', t1: undefined }),
      item({ id: 'live', ms: 'live', t1s: '120/3 (14.2)' }),
      item({ id: 'r-new', ms: 'result', dateTimeGMT: '2026-12-20T00:00:00' }),
      item({ id: 'u-soon', dateTimeGMT: '2027-01-02T00:00:00' }),
    ]);
    expect(matches.map((m) => m.id)).toEqual(['live', 'u-soon', 'u-late', 'r-new', 'r-old']);
    expect(matches[0].teams[0].score).toBe('120/3 (14.2)');
    expect(matches[0].format).toBe('T20');
    expect(matches[0].teams[0].logo).toBe('https://g.cricapi.com/iapi/1.webp');
    expect(matches[0].teams[1].logo).toBeNull();
  });
});

describe('real feed cache', () => {
  it('fetches once, then serves from the database until the TTL passes', async () => {
    const db = await createTestD1();
    const fetchMock = vi.fn(async () => upstreamOk([item({ id: 'a' })]));
    vi.stubGlobal('fetch', fetchMock);

    const t0 = 1_000_000;
    const first = await getRealFeed(db, 'key', t0);
    expect(first?.matches).toHaveLength(1);
    expect(first?.stale).toBe(false);

    await getRealFeed(db, 'key', t0 + REAL_FEED_TTL_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await getRealFeed(db, 'key', t0 + REAL_FEED_TTL_MS + 1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('serves the stale copy when the refresh fails, and null when nothing is cached', async () => {
    const db = await createTestD1();
    vi.stubGlobal('fetch', async () => new Response('down', { status: 500 }));
    expect(await getRealFeed(db, 'key', 1)).toBeNull();

    vi.stubGlobal('fetch', async () => upstreamOk([item({ id: 'a' })]));
    await getRealFeed(db, 'key', 10);
    vi.stubGlobal('fetch', async () => Response.json({ status: 'failure', reason: 'Blocked' }));
    const stale = await getRealFeed(db, 'key', 10 + REAL_FEED_TTL_MS + 5);
    expect(stale?.stale).toBe(true);
    expect(stale?.matches[0].id).toBe('a');
  });

  it('never leaks the api key into the response payload', async () => {
    const db = await createTestD1();
    vi.stubGlobal('fetch', async () => upstreamOk([item({ id: 'a' })]));
    const feed = await getRealFeed(db, 'SECRET-KEY-123', 1);
    expect(JSON.stringify(feed)).not.toContain('SECRET-KEY-123');
  });
});
