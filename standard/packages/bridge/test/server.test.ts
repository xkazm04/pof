/**
 * Integration: a real bridge on a free loopback port, called over HTTP with node fetch.
 * Providers are fakes; the timeout and revocation cases spawn a real child through the spawn door.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BRIDGE_PROTOCOL,
  BridgeAiResponseSchema,
  BridgePairResponseSchema,
  BridgeStatusSchema,
} from '@pof-std/contracts';
import {
  aiRequest,
  echoProvider,
  hangingProvider,
  isAlive,
  pairDevice,
  post,
  readPid,
  startHarness,
  tempDir,
  waitFor,
  type Harness,
} from './helpers.ts';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

async function pairBody(r: Response): Promise<{ ok: boolean; reason?: string; token?: string }> {
  const body = (await r.json()) as unknown;
  expect(BridgePairResponseSchema.safeParse(body).success).toBe(true);
  return body as { ok: boolean; reason?: string; token?: string };
}

async function aiBody(r: Response): Promise<{ ok: boolean; reason?: string; output?: { text?: string; json?: unknown } }> {
  const body = (await r.json()) as unknown;
  const check = BridgeAiResponseSchema.safeParse(body);
  expect(check.success, JSON.stringify(body)).toBe(true);
  return body as { ok: boolean; reason?: string; output?: { text?: string; json?: unknown } };
}

describe('status and CORS', () => {
  it('status answers any caller and validates against BridgeStatusSchema', async () => {
    h = await startHarness({ providers: [echoProvider('claude-code'), echoProvider('codex', false)] });
    const r = await fetch(`${h.url}/pof-bridge/status`, { headers: { Origin: 'https://games.example' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('https://games.example');
    const body = (await r.json()) as unknown;
    expect(BridgeStatusSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      paired: false,
      providers: [
        { id: 'claude-code', available: true },
        { id: 'codex', available: false },
      ],
    });
  });

  it('answers a Private Network Access preflight', async () => {
    h = await startHarness();
    const r = await fetch(`${h.url}/pof-bridge/ai`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://games.example',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, content-type',
        'Access-Control-Request-Private-Network': 'true',
      },
    });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-private-network')).toBe('true');
    expect(r.headers.get('access-control-allow-headers')).toMatch(/Authorization/);
    expect(r.headers.get('access-control-allow-origin')).toBe('https://games.example');
  });
});

describe('pairing', () => {
  it('a good code buys a token; status then reports paired; the code is single-use', async () => {
    h = await startHarness();
    const code = h.codes[0];
    const first = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code, deviceName: 'Phone' }));
    expect(first.ok).toBe(true);
    expect(first.token!.length).toBeGreaterThanOrEqual(32);
    const status = (await (await fetch(`${h.url}/pof-bridge/status`, { headers: { Authorization: `Bearer ${first.token!}` } })).json()) as { paired: boolean };
    expect(status.paired).toBe(true);
    const again = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code, deviceName: 'Phone 2' }));
    expect(again).toMatchObject({ ok: false, reason: 'bad-code' });
    expect(h.devices.list()).toHaveLength(1);
    expect(JSON.stringify(h.devices.list())).not.toContain(first.token!);
  });

  it('five wrong codes rotate the code', async () => {
    h = await startHarness();
    const original = h.codes[0];
    const reasons: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const r = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: '000000', deviceName: 'x' }));
      reasons.push(r.reason!);
    }
    expect(reasons).toEqual(['bad-code', 'bad-code', 'bad-code', 'bad-code', 'too-many-tries']);
    expect(h.codes).toHaveLength(2);
    expect(h.codes[1]).not.toBe(original);
    const old = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: original, deviceName: 'x' }));
    expect(old.reason).toBe('bad-code');
    const fresh = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: h.codes[1], deviceName: 'x' }));
    expect(fresh.ok).toBe(true);
  });

  it('an expired code is refused and replaced', async () => {
    h = await startHarness();
    h.clock.t += 5 * 60_000 + 1;
    const r = await pairBody(await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: h.codes[0], deviceName: 'x' }));
    expect(r).toMatchObject({ ok: false, reason: 'expired' });
    expect(h.codes).toHaveLength(2);
  });

  it('pair attempts are rate-capped across all callers', async () => {
    h = await startHarness({ pairsPerMinute: 2 });
    for (let i = 0; i < 2; i += 1) await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: '000000', deviceName: 'x' });
    const r = await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: h.codes[0], deviceName: 'x' });
    expect(r.status).toBe(429);
    expect((await pairBody(r)).reason).toBe('too-many-tries');
  });

  it('a malformed pair body is a 400 with parse issues', async () => {
    h = await startHarness();
    const r = await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code: '12ab', deviceName: 'x' });
    expect(r.status).toBe(400);
    const body = (await r.json()) as { error: string; issues: { path: string }[] };
    expect(body.error).toBe('bad-request');
    expect(body.issues.map((i) => i.path)).toContain('code');
  });
});

describe('ai', () => {
  it('no token and an invalid token are not-granted (401)', async () => {
    h = await startHarness();
    const none = await post(`${h.url}/pof-bridge/ai`, aiRequest());
    expect(none.status).toBe(401);
    expect(await aiBody(none)).toMatchObject({ ok: false, reason: 'not-granted' });
    const bad = await post(`${h.url}/pof-bridge/ai`, aiRequest(), 'pofb_not-a-real-token-xxxxxxxxxxxxxxxxxxxxxxxx');
    expect(bad.status).toBe(401);
    expect(await aiBody(bad)).toMatchObject({ ok: false, reason: 'not-granted' });
  });

  it('a paired call returns a valid ok response; a schema call carries json', async () => {
    h = await startHarness();
    const token = await pairDevice(h);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(r.status).toBe(200);
    expect(await aiBody(r)).toMatchObject({ ok: true, output: { text: 'Reply with the single word: ok' } });
    const j = await post(`${h.url}/pof-bridge/ai`, aiRequest({ input: { messages: [{ role: 'user', content: 'x' }], schema: { type: 'object' } } }), token);
    expect((await aiBody(j)).output?.json).toEqual({ ok: true });
  });

  it('a malformed body is a 400 with parse issues', async () => {
    h = await startHarness();
    const token = await pairDevice(h);
    const notJson = await post(`${h.url}/pof-bridge/ai`, undefined, token, '{nope');
    expect(notJson.status).toBe(400);
    expect(((await notJson.json()) as { issues: unknown[] }).issues).toHaveLength(1);
    const { gameId: _drop, ...noGame } = aiRequest();
    const invalid = await post(`${h.url}/pof-bridge/ai`, { ...noGame, extra: 1 }, token);
    expect(invalid.status).toBe(400);
    const body = (await invalid.json()) as { pof: string; error: string; issues: { path: string; message: string }[] };
    expect(body).toMatchObject({ pof: BRIDGE_PROTOCOL, error: 'bad-request' });
    expect(body.issues.map((i) => i.path)).toContain('gameId');
  });

  it('the rate cap refuses with budget-exhausted (429, Retry-After)', async () => {
    h = await startHarness({ callsPerMinute: 2 });
    const token = await pairDevice(h);
    for (let i = 0; i < 2; i += 1) expect((await post(`${h.url}/pof-bridge/ai`, aiRequest(), token)).status).toBe(200);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await aiBody(r)).toMatchObject({ ok: false, reason: 'budget-exhausted' });
  });

  it('the rate cap is also per game across devices', async () => {
    h = await startHarness({ callsPerMinute: 1 });
    const a = await pairDevice(h, 'a');
    const b = await pairDevice(h, 'b');
    expect((await post(`${h.url}/pof-bridge/ai`, aiRequest(), a)).status).toBe(200);
    expect((await post(`${h.url}/pof-bridge/ai`, aiRequest(), b)).status).toBe(429);
    expect((await post(`${h.url}/pof-bridge/ai`, aiRequest({ gameId: 'other-game' }), b)).status).toBe(200);
  });

  it('a game off the allow list is not-granted (403)', async () => {
    h = await startHarness({ allowedGames: () => ['some-other-game'] });
    const token = await pairDevice(h);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(r.status).toBe(403);
    expect(await aiBody(r)).toMatchObject({ ok: false, reason: 'not-granted' });
  });

  it('an oversized prompt is a 413 with an issue', async () => {
    h = await startHarness({ maxPromptChars: 10 });
    const token = await pairDevice(h);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(r.status).toBe(413);
    expect(((await r.json()) as { issues: { path: string }[] }).issues[0].path).toBe('input.messages');
  });

  it('an unavailable provider is no-provider (503)', async () => {
    h = await startHarness({ providers: [echoProvider('claude-code'), echoProvider('codex', false)] });
    const token = await pairDevice(h);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest({ provider: 'codex' }), token);
    expect(r.status).toBe(503);
    expect(await aiBody(r)).toMatchObject({ ok: false, reason: 'no-provider' });
  });

  it('a call past the timeout is refused with timeout and the child process is killed', async () => {
    const pidFile = join(tempDir(), 'child.pid');
    h = await startHarness({ providers: [hangingProvider(pidFile)], timeoutMs: 1500 });
    const token = await pairDevice(h);
    const r = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(r.status).toBe(504);
    expect(await aiBody(r)).toMatchObject({ ok: false, reason: 'timeout' });
    const pid = readPid(pidFile);
    expect(pid, 'the fake child started and wrote its pid').toBeTypeOf('number');
    expect(await waitFor(() => !isAlive(pid!))).toBe(true);
    expect(h.bridge.handler.inFlight()).toBe(0);
  }, 15_000);

  it('revoking a device aborts its in-flight call (not-granted) and kills the child', async () => {
    const pidFile = join(tempDir(), 'child.pid');
    h = await startHarness({ providers: [hangingProvider(pidFile)], timeoutMs: 30_000 });
    const token = await pairDevice(h, 'doomed');
    const pending = post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(await waitFor(() => readPid(pidFile) !== undefined)).toBe(true);
    h.devices.revoke('doomed');
    expect(h.bridge.handler.reconcileRevocations()).toBe(1);
    const r = await pending;
    expect(r.status).toBe(401);
    expect(await aiBody(r)).toMatchObject({ ok: false, reason: 'not-granted' });
    expect(await waitFor(() => !isAlive(readPid(pidFile)!))).toBe(true);
    const after = await post(`${h.url}/pof-bridge/ai`, aiRequest(), token);
    expect(after.status).toBe(401);
  }, 15_000);
});
