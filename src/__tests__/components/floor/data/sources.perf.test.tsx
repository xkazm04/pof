import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';

/** A server whose answers can be changed, counting what it is asked. */
const asked: string[] = [];
let rev = 0;
const plan = (id: string) => floorFixture(id === 'pof' ? 'pof' : 'rtai').l0;
function serve(url: string, init?: { headers?: Record<string, string> }): Promise<Response> {
  asked.push(url);
  const id = /games\/([^/]+)\//.exec(url)?.[1] ?? '';
  const tag = `W/"${rev}"`;
  if (init?.headers?.['If-None-Match'] === tag) return Promise.resolve(new Response(null, { status: 304 }));
  const data = url.endsWith('/floor') ? { ...plan(id), asOf: `2026-01-01T00:00:0${rev}.000Z` } : null;
  return Promise.resolve(new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { etag: tag } }));
}
beforeEach(() => { asked.length = 0; rev = 0; vi.resetModules(); vi.stubGlobal('fetch', vi.fn(serve)); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const count = (tail: string) => asked.filter((u) => u.endsWith(tail)).length;

describe('the open game and the switcher', () => {
  it.each([
    ['status.changed', 'rtai'],
    ['series.current', 'rtai'],
    ['series.changed', 'unrelated'],
    ['series.current', 'unrelated'],
  ])('refreshes warm member plans after %s with %s open', async (type, openGame) => {
    class Stream {
      static latest: Stream;
      onmessage?: (message: { data: string }) => void;
      close() {}
      constructor() { Stream.latest = this; }
    }
    vi.stubGlobal('EventSource', Stream);
    const m = await import('@/components/floor/shell/sources');
    const h = renderHook(() => ({ open: m.useFloorData(openGame), all: m.useFloorSummaries(['pof', 'rtai']) }));
    await waitFor(() => expect(h.result.current.all.size).toBe(2));
    rev = 1;
    act(() => Stream.latest.onmessage?.({ data: JSON.stringify({
      type, gameId: 'rtai', series: { id: 'shore', games: ['rtai', 'pof', 'gtai'] },
    }) }));
    await waitFor(() => {
      const other = h.result.current.all.get('pof');
      expect(other?.ok && other.l0.asOf).toBe('2026-01-01T00:00:01.000Z');
      const open = h.result.current.open;
      expect(open?.ok && open.l0.asOf).toBe(openGame === 'rtai' ? '2026-01-01T00:00:01.000Z' : '2026-01-01T00:00:00.000Z');
    }, { timeout: 5000 });
    expect(count('gtai/floor')).toBe(0);
  });

  it('reads plan and theme once each however many ask, and the other games\u2019 plans without their themes', async () => {
    const m = await import('@/components/floor/shell/sources');
    const a = renderHook(() => ({ open: m.useFloorData('rtai'), again: m.useFloorData('rtai'), all: m.useFloorSummaries(['pof', 'rtai']) }));
    await waitFor(() => expect(a.result.current.all.size).toBe(2));
    expect(a.result.current.open?.ok).toBe(true);
    expect([count('rtai/floor'), count('rtai/floor/theme'), count('pof/floor'), count('pof/floor/theme')]).toEqual([1, 1, 1, 0]);
    expect(asked.indexOf('/api/games/rtai/floor/theme')).toBeLessThan(asked.indexOf('/api/games/pof/floor'));
  });

  it('says a plan could not be read, and reads it when the owner comes back to the page', async () => {
    const { useGamesListStore } = await import('@/stores/gamesListStore');
    const { useGameTabs } = await import('@/components/floor/shell/games');
    useGamesListStore.setState({ status: 'ok', games: [{ id: 'my-game', title: 'My game', engine: { kind: 'web' } }] as never });
    let down = true;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: { headers?: Record<string, string> }) => (down && url.includes('my-game') ? Promise.resolve(new Response(JSON.stringify({ success: false, error: 'the plan source is broken' }), { status: 500 })) : serve(url, init))));
    const h = renderHook(() => useGameTabs());
    const tab = () => h.result.current.find((t) => t.id === 'my-game');
    await waitFor(() => expect(tab()?.line).toBe('Web \u00B7 plan not read'), { timeout: 30_000 });
    expect(tab()?.hint).toBe('My game: its plan could not be read (the plan source is broken)');
    down = false;
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(tab()?.line).toMatch(/areas$/), { timeout: 30_000 });
  });

  it('serves lore to the shell and the board from one read, and to a remount at once', async () => {
    const d = await import('@/components/floor/data/floorSource');
    const [shell, board] = await Promise.all([d.apiSource.lore('rtai'), d.apiSource.lore('rtai')]);
    expect([shell, board, count('/floor/lore')]).toEqual([{ ok: true, data: null }, { ok: true, data: null }, 1]);
    // The shell hands out copies of the source; what is held does not depend on which copy asks.
    expect({ ...d.apiSource }.peek?.lore('rtai')).toBeNull();
    expect(d.apiSource.peek?.lore('gtai')).toBeUndefined();
  });

  it('hands out a new source after a write, with the new plan; and keeps the plan when the server is gone', async () => {
    const m = await import('@/components/floor/shell/sources');
    const d = await import('@/components/floor/data/floorSource');
    const h = renderHook(() => m.useFloorData('rtai'));
    await waitFor(() => expect(h.result.current?.ok).toBe(true));
    const first = h.result.current; rev = 1;
    act(() => d.invalidateFloor('rtai'));
    await waitFor(() => expect(h.result.current?.ok && h.result.current.l0.asOf).toBe('2026-01-01T00:00:01.000Z'));
    expect(first?.ok && h.result.current?.ok && first.source !== h.result.current.source).toBe(true);
    const kept = h.result.current;
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    act(() => d.invalidateFloor('rtai'));
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(h.result.current?.ok && kept?.ok && h.result.current.l0 === kept.l0).toBe(true);
  });
});
