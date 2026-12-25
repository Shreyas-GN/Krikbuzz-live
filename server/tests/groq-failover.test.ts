import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GROQ_MODELS,
  extractGroqText,
  fallbackBallCommentary,
  generateBallCommentary,
  hasAi,
  moderateChatMessage,
} from '../src/integrations/ai.js';
import type { BallRecord } from '../src/match/matchLogic.js';

const ball: BallRecord = {
  id: 1,
  match_id: 'demo',
  seq: 1,
  innings: 1,
  over_num: 1,
  ball_in_over: 1,
  batsman: 'Kohli',
  bowler: 'Starc',
  runs: 4,
  extras: 0,
  extra_type: null,
  is_wicket: 0,
  wicket_type: null,
  commentary: null,
  created_at: '2026-01-01 00:00:00',
} as BallRecord;

const geminiOk = (text: string) =>
  Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
const groqOk = (text: string) => Response.json({ choices: [{ finish_reason: 'stop', message: { content: text } }] });

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(url);
    return handler(url, init);
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('Groq failover', () => {
  it('reports AI as available for either key, and a bare string stays a Gemini key', () => {
    expect(hasAi(undefined)).toBe(false);
    expect(hasAi({})).toBe(false);
    expect(hasAi({ groq: 'g' })).toBe(true);
    expect(hasAi('gemini-key')).toBe(true);
  });

  it('uses Groq when every Gemini model is unavailable, and keeps the grounding check', async () => {
    const calls = stubFetch((url) =>
      url.includes('generativelanguage') ? new Response('busy', { status: 503 }) : groqOk('Kohli finds the rope for four against Starc')
    );
    const line = await generateBallCommentary(ball, { gemini: 'g1', groq: 'q1' });
    expect(line).toBe('Kohli finds the rope for four against Starc');
    expect(calls.some((u) => u.includes('api.groq.com/openai/v1/chat/completions'))).toBe(true);
  });

  it('does not call Groq when Gemini answers', async () => {
    const calls = stubFetch(() => geminiOk('Kohli drives Starc for four'));
    await generateBallCommentary(ball, { gemini: 'g1', groq: 'q1' });
    expect(calls.every((u) => u.includes('generativelanguage'))).toBe(true);
  });

  it('rejects an ungrounded Groq line and falls back to the template', async () => {
    stubFetch(() => groqOk('Kohli smashes a SIX off Starc, his 87th run of the day'));
    expect(await generateBallCommentary(ball, { groq: 'q1' })).toBe(fallbackBallCommentary(ball));
  });

  it('falls back to the template when both providers fail', async () => {
    stubFetch(() => new Response('nope', { status: 500 }));
    expect(await generateBallCommentary(ball, { gemini: 'g1', groq: 'q1' })).toBe(fallbackBallCommentary(ball));
  });

  it('moderation honours a Groq BLOCK verdict and fails open when providers are down', async () => {
    stubFetch(() => groqOk('BLOCK'));
    expect((await moderateChatMessage('some borderline message', { groq: 'q1' })).allowed).toBe(false);
    stubFetch(() => new Response('down', { status: 503 }));
    expect((await moderateChatMessage('some borderline message', { groq: 'q1' })).allowed).toBe(true);
  });

  it('tries a configured model first and falls through unavailable ids', async () => {
    const models: string[] = [];
    stubFetch((_url, init) => {
      const model = (JSON.parse(String(init.body)) as { model: string }).model;
      models.push(model);
      return model === 'openai/gpt-oss-20b' ? groqOk('BLOCK') : new Response('gone', { status: 404 });
    });
    const res = await moderateChatMessage('x y z message', { groq: 'q1', groqModel: 'custom/model' });
    expect(models).toEqual(['custom/model', GROQ_MODELS[0]]);
    expect(res.allowed).toBe(false);
  });

  it('discards truncated or empty Groq output', () => {
    expect(extractGroqText({ choices: [{ finish_reason: 'length', message: { content: 'cut off' } }] })).toBeNull();
    expect(extractGroqText({ choices: [{ finish_reason: 'stop', message: { content: '  ' } }] })).toBeNull();
    expect(extractGroqText({ choices: [{ finish_reason: 'stop', message: { content: ' ok ' } }] })).toBe('ok');
    expect(extractGroqText({})).toBeNull();
  });
});
