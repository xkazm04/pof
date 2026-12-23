import { AI_PROTOCOL, BRIDGE_PROTOCOL, parseAiResult, type AiRequest } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import { bridgeAi, chainAi, createHostCore, keyAi, type AiSeam, type FetchSeam } from '../src/index.ts';
import { game } from './fixtures.ts';

const req = (capability = 'narrator'): AiRequest => ({
  pof: AI_PROTOCOL,
  type: 'ai.request',
  id: 'r1',
  capability,
  input: { messages: [{ role: 'user', content: 'Say hi' }] },
});

const answering = (status: number, body: unknown, seen: { url?: string; init?: Parameters<FetchSeam>[1] } = {}): FetchSeam =>
  async (url, init) => {
    seen.url = url;
    seen.init = init;
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };

describe('bridgeAi', () => {
  it('maps a bridge {ok:false, reason:no-provider} to a pof.ai/1 no-provider refusal', async () => {
    const ai = bridgeAi({ baseUrl: 'http://127.0.0.1:1', token: 't'.repeat(40), game: game(), fetch: answering(200, { pof: BRIDGE_PROTOCOL, ok: false, reason: 'no-provider', detail: 'no CLI found' }) });
    const r = await ai.request(req());
    expect(parseAiResult(r).ok).toBe(true);
    expect(r).toEqual({ pof: AI_PROTOCOL, type: 'ai.result', id: 'r1', ok: false, reason: 'no-provider', detail: 'no CLI found' });
  });

  it('maps a network failure to provider-error, opaque (no raw error text)', async () => {
    const ai = bridgeAi({ baseUrl: 'http://127.0.0.1:1', token: 't'.repeat(40), game: game(), fetch: () => Promise.reject(new TypeError('Failed to fetch: ECONNREFUSED 127.0.0.1:1')) });
    const r = await ai.request(req());
    expect(r).toMatchObject({ ok: false, reason: 'provider-error', detail: 'Poof Bridge is unreachable' });
    expect(JSON.stringify(r)).not.toContain('ECONNREFUSED');
  });

  it('maps a bridge that never answers to timeout', async () => {
    const hang: FetchSeam = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    const ai = bridgeAi({ baseUrl: 'http://127.0.0.1:1', token: 't'.repeat(40), game: game(), fetch: hang, timeoutMs: 10 });
    expect(await ai.request(req())).toMatchObject({ ok: false, reason: 'timeout' });
  });

  it('posts pof.bridge/1 with the bearer token attached by the host and maps a success', async () => {
    const seen: { url?: string; init?: Parameters<FetchSeam>[1] } = {};
    const ai = bridgeAi({
      baseUrl: 'http://127.0.0.1:47321/',
      token: 'k'.repeat(40),
      game: game(),
      fetch: answering(200, { pof: BRIDGE_PROTOCOL, ok: true, output: { text: 'Hi.' }, provider: 'claude-code', model: 'm', usage: { outputTokens: 2 } }, seen),
    });
    const r = await ai.request(req());
    expect(seen.url).toBe('http://127.0.0.1:47321/pof-bridge/ai');
    expect(seen.init?.headers.authorization).toBe(`Bearer ${'k'.repeat(40)}`);
    expect(JSON.parse(seen.init?.body ?? '{}')).toEqual({ pof: BRIDGE_PROTOCOL, gameId: 'sample-game', capability: 'narrator', input: { messages: [{ role: 'user', content: 'Say hi' }] }, maxOutputTokens: 200 });
    expect(r).toEqual({ pof: AI_PROTOCOL, type: 'ai.result', id: 'r1', ok: true, output: { text: 'Hi.' }, ranOn: { mode: 'player', provider: 'claude-code', model: 'm' }, usage: { outputTokens: 2 } });
    expect(parseAiResult(r).ok).toBe(true);
  });

  it('is not-granted without a token, and on a 401 it cannot read', async () => {
    expect(await bridgeAi({ baseUrl: 'http://x', game: game(), fetch: answering(200, {}) }).request(req())).toMatchObject({ reason: 'not-granted' });
    expect(await bridgeAi({ baseUrl: 'http://x', token: 't'.repeat(40), game: game(), fetch: answering(401, 'nope') }).request(req())).toMatchObject({ reason: 'not-granted' });
    expect(await bridgeAi({ baseUrl: 'http://x', token: 't'.repeat(40), game: game(), fetch: answering(500, '<html>') }).request(req())).toMatchObject({ reason: 'provider-error' });
  });

  it('status: unreachable, unpaired, available', async () => {
    const st = (body: unknown) => bridgeAi({ baseUrl: 'http://x', token: 't'.repeat(40), game: game(), fetch: answering(200, body) }).status();
    expect(await bridgeAi({ baseUrl: 'http://x', game: game(), fetch: () => Promise.reject(new TypeError('x')) }).status()).toEqual({ available: false, detail: 'unreachable' });
    expect(await st({ pof: BRIDGE_PROTOCOL, version: '0.1.0', providers: [{ id: 'codex', available: true }], paired: false })).toMatchObject({ available: false, detail: 'unpaired' });
    expect(await st({ pof: BRIDGE_PROTOCOL, version: '0.1.0', providers: [{ id: 'codex', available: true }], paired: true })).toEqual({ available: true, mode: 'player' });
  });
});

describe('keyAi + chainAi', () => {
  it('keyAi is a typed stub that refuses no-provider', async () => {
    expect(await keyAi().request(req())).toMatchObject({ ok: false, reason: 'no-provider' });
    expect((await keyAi().status()).available).toBe(false);
  });

  it('tries providers in the manifest order and falls through a refusal', async () => {
    const calls: string[] = [];
    const seam = (name: string, result: 'ok' | 'no-provider' | 'refused-by-player'): AiSeam => ({
      async request(r) {
        calls.push(name);
        return result === 'ok'
          ? { pof: AI_PROTOCOL, type: 'ai.result', id: r.id, ok: true, output: { text: name }, ranOn: { mode: 'player', provider: name, model: 'm' }, usage: {} }
          : { pof: AI_PROTOCOL, type: 'ai.result', id: r.id, ok: false, reason: result };
      },
      status: async () => ({ available: result === 'ok', mode: 'player' }),
    });
    const g = game({ playerProviders: { narrator: ['key', 'bridge'] } });
    const ok = await chainAi({ game: g, providers: { bridge: seam('bridge', 'ok'), key: seam('key', 'no-provider') } }).request(req());
    expect(calls).toEqual(['key', 'bridge']);
    expect(ok).toMatchObject({ ok: true, output: { text: 'bridge' } });

    calls.length = 0;
    const stop = await chainAi({ game: g, providers: { bridge: seam('bridge', 'ok'), key: seam('key', 'refused-by-player') } }).request(req());
    expect(calls).toEqual(['key']);
    expect(stop).toMatchObject({ ok: false, reason: 'refused-by-player' });
  });

  it('when every provider refuses, answers the most telling refusal (bridge down beats no vault)', async () => {
    const down = bridgeAi({ baseUrl: 'http://127.0.0.1:1', token: 't'.repeat(40), game: game(), fetch: () => Promise.reject(new TypeError('x')) });
    const r = await chainAi({ game: game(), providers: { bridge: down, key: keyAi() } }).request(req());
    expect(r).toMatchObject({ ok: false, reason: 'provider-error', detail: 'Poof Bridge is unreachable' });
  });

  it('reports a capability as available only through a provider the game lists for it', async () => {
    let asked = 0;
    const up: AiSeam = { request: async (r) => ({ pof: AI_PROTOCOL, type: 'ai.result', id: r.id, ok: false, reason: 'provider-error' }), status: async () => { asked += 1; return { available: true, mode: 'player' }; } };
    const narrator = game().ai!.capabilities[0]!;
    const g = game({ ai: { capabilities: [narrator, { ...narrator, id: 'hints' }] }, playerProviders: { narrator: ['key'] } });
    const sent: unknown[] = [];
    const core = createHostCore({ game: g, ai: chainAi({ game: g, providers: { bridge: up, key: keyAi() } }), send: (m) => sent.push(m) });
    await core.receive({ pof: AI_PROTOCOL, type: 'ai.status', id: 's1' });
    expect(sent[0]).toMatchObject({ id: 's1', capabilities: { narrator: { available: false }, hints: { available: true, mode: 'player' } } });
    expect(asked).toBe(1);
  });

  it('refuses undeclared and non-player capabilities', async () => {
    const chain = chainAi({ game: game(), providers: { key: keyAi() } });
    expect(await chain.request(req('ghost'))).toMatchObject({ reason: 'not-granted' });
    expect(await chain.request(req('silent'))).toMatchObject({ reason: 'no-provider' });
  });
});
