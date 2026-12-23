/** The Remote Control channel is green only when Remote Control answered. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { probeRemoteControl } from '@/lib/bridge-doctor/probes';

afterEach(() => { vi.unstubAllGlobals(); });
const cfg = { host: '127.0.0.1', pofPort: 1, rcPort: 2, wsPort: 3 };
const answer = (body: unknown) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
  return probeRemoteControl(cfg);
};

describe('probeRemoteControl', () => {
  it('another program that answers JSON is the wrong port', async () => {
    expect(await answer({ name: 'some dev server' })).toMatchObject({ ok: false, kind: 'wrong-port' });
  });

  it('the engine route list is Remote Control', async () => {
    expect(await answer({ HttpRoutes: [{ Path: '/remote/info' }], ActivePreset: {} })).toMatchObject({ ok: true });
  });
});
