import { describe, expect, it } from 'vitest';
import { buildArchive, buildNews, describeResult, type NewsMatch } from '../src/match/news.js';
import type { BallRecord } from '../src/match/matchLogic.js';

let id = 0;
function ball(over: Partial<BallRecord> & Pick<BallRecord, 'match_id' | 'innings'>): BallRecord {
  id += 1;
  return {
    id,
    seq: id,
    over_num: 1,
    ball_in_over: 1,
    batsman: 'Kohli',
    bowler: 'Starc',
    runs: 0,
    extras: 0,
    extra_type: null,
    is_wicket: 0,
    wicket_type: null,
    commentary: null,
    created_at: `2026-12-0${(id % 9) + 1} 10:00:00`,
    ...over,
  } as BallRecord;
}

/** `n` deliveries by `batsman` off `bowler`, each scoring `runs`. */
const spell = (match_id: string, innings: number, n: number, runs: number, batsman = 'Kohli', bowler = 'Starc') =>
  Array.from({ length: n }, () => ball({ match_id, innings, runs, batsman, bowler }));

const wickets = (match_id: string, innings: number, n: number, bowler = 'Starc') =>
  Array.from({ length: n }, () => ball({ match_id, innings, batsman: 'Tailender', is_wicket: 1, wicket_type: 'bowled', bowler }));

const match = (over: Partial<NewsMatch> = {}): NewsMatch => ({
  id: 'm1',
  team_a: 'IND',
  team_b: 'AUS',
  status: 'completed',
  target: null,
  scorecard: { runs: 0, wickets: 0, overs: '0.0', innings: 2 },
  ...over,
});

describe('describeResult', () => {
  it('first innings side wins by runs when the chase falls short', () => {
    const balls = [...spell('m1', 1, 10, 6), ...spell('m1', 2, 10, 4)]; // 60 v 40
    expect(describeResult(match({ target: 61 }), balls)).toMatchObject({
      text: 'IND beat AUS by 20 runs',
      scoreA: '60/0',
      scoreB: '40/0',
    });
  });

  it('chasing side wins by wickets in hand', () => {
    const balls = [...spell('m1', 1, 5, 6), ...wickets('m1', 2, 3), ...spell('m1', 2, 6, 6)]; // 30 v 36/3
    expect(describeResult(match({ target: 31 }), balls).text).toBe('AUS beat IND by 7 wickets');
  });

  it('reports a tie when the chase finishes one run short of the target', () => {
    const balls = [...spell('m1', 1, 10, 3), ...spell('m1', 2, 10, 3)]; // 30 v 30
    expect(describeResult(match({ target: 31 }), balls).text).toBe('IND and AUS tied');
  });

  it('uses singular wording for one run / one wicket', () => {
    const one = [...spell('m1', 1, 1, 6), ...spell('m1', 2, 1, 5)]; // 6 v 5
    expect(describeResult(match({ target: 7 }), one).text).toBe('IND beat AUS by 1 run');
  });
});

describe('buildNews', () => {
  it('writes a result story and performance stories only above the thresholds', () => {
    const balls = [
      ...spell('m1', 1, 10, 4, 'Kohli', 'Starc'), // Kohli 40 off 10
      ...spell('m1', 1, 2, 1, 'Rohit', 'Starc'),
      ...wickets('m1', 2, 3, 'Starc'), // Starc 3 wickets
      ...spell('m1', 2, 3, 1, 'Smith', 'Bumrah'),
    ];
    const stories = buildNews([match({ target: 43 })], balls);
    const headlines = stories.map((s) => s.headline);
    expect(headlines).toContain('IND beat AUS by 39 runs');
    expect(headlines).toContain('Kohli makes 40 off 10');
    expect(headlines.some((h) => h.startsWith('Starc takes 3 for'))).toBe(true);
    expect(stories.find((s) => s.headline.startsWith('Kohli'))?.body).toMatch(/strike rate 400\.0/);
  });

  it('skips small knocks and matches with no balls, and describes live matches from the scorecard', () => {
    const balls = [...spell('m1', 1, 3, 1), ...spell('live', 1, 2, 2)];
    const stories = buildNews(
      [
        match({ id: 'live', status: 'live', scorecard: { runs: 43, wickets: 2, overs: '4.4', innings: 1 } }),
        match({ id: 'empty' }),
      ],
      balls
    );
    expect(stories).toHaveLength(1);
    expect(stories[0]).toMatchObject({ kind: 'live', headline: 'IND 43/2 after 4.4 overs' });
  });

  it('orders newest first and respects the limit', () => {
    const balls = [
      ...spell('old', 1, 2, 1).map((b) => ({ ...b, created_at: '2026-01-01 00:00:00' })),
      ...spell('new', 1, 2, 1).map((b) => ({ ...b, created_at: '2026-06-01 00:00:00' })),
    ];
    const stories = buildNews([match({ id: 'old', target: 5 }), match({ id: 'new', target: 5 })], balls, 1);
    expect(stories).toHaveLength(1);
    expect(stories[0].matchId).toBe('new');
  });
});

describe('buildArchive', () => {
  it('lists completed matches only, with top performers and the result line', () => {
    const balls = [...spell('m1', 1, 8, 6, 'Kohli', 'Starc'), ...wickets('m1', 2, 2, 'Bumrah'), ...spell('m1', 2, 2, 1, 'Smith', 'Bumrah')];
    const entries = buildArchive([match({ target: 49 }), match({ id: 'live', status: 'live' })], balls);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      matchId: 'm1',
      result: 'IND beat AUS by 46 runs',
      topBatter: { name: 'Kohli', runs: 48, balls: 8 },
      topBowler: { name: 'Bumrah', wickets: 2 },
    });
  });
});
