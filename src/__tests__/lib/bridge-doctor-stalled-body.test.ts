/** A reply that starts and never finishes is a slow editor, not another program on the port. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { probePofBridge } from '@/lib/bridge-doctor/probes';

afterEach(() => { vi.unstubAllGlobals(); });

describe('probePofBridge with a stalled reply', () => {
  it('reads as a timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => ({
      ok: true, status: 200,
      json: () => new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }),
    })));
    const r = await probePofBridge({ host: '127.0.0.1', pofPort: 1, rcPort: 2, wsPort: 3, timeoutMs: 20 });
    expect(r).toMatchObject({ ok: false, kind: 'timeout' });
  });
});
