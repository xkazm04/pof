import { describe, expect, it, vi } from 'vitest';
import { createFloorCache, FRESH_MS, type Fetched } from '@/components/floor/data/floorCache';

/** A transport answered by hand, in any order. */
function wire() {
  const calls: { url: string; tag?: string; answer: (f: Fetched) => void }[] = [];
  const fetcher = vi.fn((url: string, tag: string | undefined) => new Promise<Fetched>((answer) => { calls.push({ url, tag, answer }); }));
  let t = 1000;
  return { calls, fetcher, now: () => t, pass: (ms: number) => { t += ms; } };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('floor session cache', () => {
  it('shares one request between concurrent readers, and keeps different models apart', async () => {
    const w = wire(); const c = createFloorCache(w.fetcher, w.now);
    const both = [c.read('rtai', '/a'), c.read('rtai', '/a')];
    const other = c.read('rtai', '/b');
    expect(w.calls.map((x) => x.url)).toEqual(['/a', '/b']);
    w.calls[0].answer({ status: 'ok', data: 1, tag: 'x' }); w.calls[1].answer({ status: 'ok', data: 2, tag: 'y' });
    expect((await Promise.all(both)).map((r) => r.ok && r.data)).toEqual([1, 1]);
    expect(await other).toEqual({ ok: true, data: 2 });
  });

  it('answers a recent value with no request; an older one at once with a conditional check behind it', async () => {
    const w = wire(); const c = createFloorCache(w.fetcher, w.now); const heard = vi.fn(); c.subscribe('rtai', heard);
    const first = c.read('rtai', '/a'); w.calls[0].answer({ status: 'ok', data: 'old', tag: 'v1' }); await first;
    await c.read('rtai', '/a'); expect(w.calls).toHaveLength(1);
    w.pass(FRESH_MS + 1);
    expect(await c.read('rtai', '/a')).toEqual({ ok: true, data: 'old' });
    expect(w.calls[1]).toMatchObject({ url: '/a', tag: 'v1' });
    w.calls[1].answer({ status: 'same' }); await settle();
    expect(heard).not.toHaveBeenCalled();
    w.pass(FRESH_MS + 1); await c.read('rtai', '/a');
    w.calls[2].answer({ status: 'ok', data: 'new', tag: 'v2' }); await settle();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(await c.read('rtai', '/a')).toEqual({ ok: true, data: 'new' });
  });

  it('after a write waits for the server, and drops an answer that was read before the write', async () => {
    const w = wire(); const c = createFloorCache(w.fetcher, w.now);
    const a = c.read('rtai', '/a'); w.calls[0].answer({ status: 'ok', data: 'before', tag: 'v1' }); await a;
    w.pass(FRESH_MS + 1); void c.read('rtai', '/a');
    c.invalidate('rtai');
    expect(c.peek('/a')).toEqual({ data: 'before', stale: true });
    let got: unknown; const after = c.read('rtai', '/a').then((r) => { got = r; });
    expect(w.calls).toHaveLength(3);
    w.calls[1].answer({ status: 'ok', data: 'racing', tag: 'v1b' }); await settle();
    expect(got).toBeUndefined();
    w.calls[2].answer({ status: 'ok', data: 'after', tag: 'v2' }); await after;
    expect(got).toEqual({ ok: true, data: 'after' });
    expect(c.peek('/a')).toEqual({ data: 'after', stale: false });
  });

  it('tells listeners what changed only when the old value was handed out, so a waited-for read never loops', async () => {
    let n = 0; let t = 0; const heard: (string | undefined)[] = [];
    const c = createFloorCache(async () => ({ status: 'ok', data: ++n, tag: `v${n}` }), () => t); c.subscribe('g', (u) => heard.push(u));
    await c.read('g', '/hall', { verify: true }); await c.read('g', '/hall', { verify: true });
    expect(heard).toEqual([]);
    await c.read('g', '/hall', { refresh: true }); expect(heard).toEqual(['/hall']);
    t += FRESH_MS + 1; await c.read('g', '/hall'); await settle(); expect(heard).toEqual(['/hall', '/hall']);
    c.invalidate('g'); expect(heard).toEqual(['/hall', '/hall', undefined]);
  });

  it('invalidates one game and leaves the others', async () => {
    const w = wire(); const c = createFloorCache(w.fetcher, w.now);
    for (const g of ['rtai', 'pof']) { const p = c.read(g, `/${g}`); w.calls.at(-1)?.answer({ status: 'ok', data: g }); await p; }
    c.invalidate('rtai');
    await c.read('pof', '/pof'); expect(w.calls).toHaveLength(2);
    void c.read('rtai', '/rtai'); expect(w.calls).toHaveLength(3);
  });

  it('never keeps a failure, and `verify` asks unless the server confirmed it just now', async () => {
    const w = wire(); const c = createFloorCache(w.fetcher, w.now);
    const bad = c.read('rtai', '/a'); w.calls[0].answer({ status: 'error', error: 'down' });
    expect(await bad).toEqual({ ok: false, error: 'down' });
    const good = c.read('rtai', '/a'); w.calls[1].answer({ status: 'ok', data: 1, tag: 'v' }); await good;
    // The readers of one change share its answer.
    expect(await c.read('rtai', '/a', { verify: true })).toEqual({ ok: true, data: 1 }); expect(w.calls).toHaveLength(2);
    // A write in between, or time: the server is asked, and whoever comes while it is waits for the same answer.
    c.invalidate('rtai'); const after = c.read('rtai', '/a', { verify: true }); expect(w.calls).toHaveLength(3);
    w.calls[2].answer({ status: 'ok', data: 2, tag: 'w' }); expect(await after).toEqual({ ok: true, data: 2 });
    const event = c.read('rtai', '/a', { refresh: true }), asks = c.read('rtai', '/a', { verify: true }); expect(w.calls).toHaveLength(4);
    w.calls[3].answer({ status: 'ok', data: 3, tag: 'x' }); expect([await event, await asks]).toEqual([{ ok: true, data: 3 }, { ok: true, data: 3 }]);
    w.pass(FRESH_MS + 1); void c.read('rtai', '/a', { verify: true }); expect(w.calls).toHaveLength(5);
  });

  it('holds a bounded number of models', async () => {
    const c = createFloorCache(async (url) => ({ status: 'ok', data: url }), () => 0, 3);
    for (const u of ['/1', '/2', '/3', '/4']) await c.read('g', u);
    expect(c.peek('/1')).toBeUndefined(); expect(c.peek('/4')).toBeDefined();
  });
});
