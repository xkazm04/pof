import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/audio-gen-once-${process.pid}/pof.db`;
});

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/audio-gen/route';

/**
 * The content cache is read before the billed call and filled after it, so a second identical
 * request sent while the first was still running (a double click, a retry) paid again. It now
 * waits for the first and gets the same clip. The provider is a stubbed fetch with a dummy key.
 */
beforeEach(() => { process.env.ELEVENLABS_API_KEY = 'sk-test'; });
afterEach(() => { delete process.env.ELEVENLABS_API_KEY; vi.restoreAllMocks(); });

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/audio-gen', { method: 'POST', body: JSON.stringify(body) }));
const slowReply = (status: number) => () =>
  new Promise<Response>((r) => setTimeout(() => r(new Response(new Uint8Array([1, 2, 3]), { status })), 30));

describe('two identical audio requests at once', () => {
  it('pay the provider once and share the clip', async () => {
    const paid = vi.spyOn(globalThis, 'fetch').mockImplementation(slowReply(200));
    const body = { provider: 'elevenlabs', kind: 'sfx', prompt: `door ${Math.random()}`, setName: 'doors' };
    const [a, b] = await Promise.all([post(body), post(body)].map(async (r) => (await r).json()));
    expect(paid).toHaveBeenCalledTimes(1);
    expect(b.data.asset.id).toBe(a.data.asset.id);
    expect([a.data.cached, b.data.cached]).toEqual([false, true]);
  });

  it('both hear a failure, and the next request tries again', async () => {
    const paid = vi.spyOn(globalThis, 'fetch').mockImplementation(slowReply(500));
    const body = { provider: 'elevenlabs', kind: 'sfx', prompt: `lamp ${Math.random()}`, setName: 'lamps' };
    const both = await Promise.all([post(body), post(body)]);
    expect(both.map((r) => r.status)).toEqual([502, 502]);
    const afterFailure = paid.mock.calls.length;
    paid.mockImplementation(slowReply(200));
    expect((await post(body)).status).toBe(200);
    expect(paid.mock.calls.length).toBe(afterFailure + 1);
  });

  it('two different prompts are two calls', async () => {
    const paid = vi.spyOn(globalThis, 'fetch').mockImplementation(slowReply(200));
    const n = Math.random();
    await Promise.all(['x', 'y'].map((p) => post({ provider: 'elevenlabs', kind: 'sfx', prompt: `${p} ${n}`, setName: 'z' })));
    expect(paid).toHaveBeenCalledTimes(2);
  });
});
