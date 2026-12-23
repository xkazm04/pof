/** A file replaced on disk gets a new address within a look; unchanged files keep theirs; a hidden tab asks nothing. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let stamps: Record<string, [string, number]> = {};
const fetched = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response(JSON.stringify({ success: true, data: { now: Date.now(), files: stamps } }))));
let visibility: DocumentVisibilityState = 'visible';
const show = (v: DocumentVisibilityState) => { visibility = v; document.dispatchEvent(new Event('visibilitychange')); };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  fetched.mockClear();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.stubGlobal('fetch', fetched);
  stamps = { 'a.png': ['1:10', 1], 'b.png': ['1:20', 1] };
  document.body.innerHTML = '<img src="/api/games/g1/files/media?path=a.png&w=192"><img src="/api/games/g1/files/media?path=a.png"><span data-media="/api/games/g1/files/media?path=b.png"></span><img src="/api/games/other/files/media?path=c.png">';
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

it('asks once per look for the files on the page and revises only the changed one', async () => {
  const m = await import('@/components/floor/data/mediaWatch');
  const { apiSource } = await import('@/components/floor/data/floorSource');
  const heard = vi.fn();
  m.subscribeMedia('g1', heard);
  const stop = m.watchMedia('g1');
  await vi.advanceTimersByTimeAsync(m.POLL_MS);
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetched.mock.calls[0][1]?.body))).toEqual({ paths: ['a.png', 'b.png'] });
  expect(heard).not.toHaveBeenCalled();
  const plain = apiSource.mediaUrl('g1', 'b.png');
  stamps = { ...stamps, 'a.png': ['2:11', 2] };
  await vi.advanceTimersByTimeAsync(m.POLL_MS);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(apiSource.mediaUrl('g1', 'a.png')).toContain('&r=2.11');
  expect(apiSource.mediaUrl('g1', 'b.png')).toBe(plain);
  expect(m.fileOf(apiSource.mediaUrl('g1', 'a.png'))).toBe('/api/games/g1/files/media?path=a.png');
  await vi.advanceTimersByTimeAsync(m.POLL_MS);
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
});

it('revises a file first seen after it was written, since the last look', async () => {
  const m = await import('@/components/floor/data/mediaWatch');
  const stop = m.watchMedia('g1');
  stamps = { 'a.png': ['3:10', Date.now() + 60_000] };
  await vi.advanceTimersByTimeAsync(m.POLL_MS);
  expect(m.revisionOf('g1', 'a.png')).toBe('3.10');
  expect(m.revisionOf('g1', 'b.png')).toBeUndefined();
  stop();
});

it('asks nothing while the tab is hidden, and at once when it returns', async () => {
  const m = await import('@/components/floor/data/mediaWatch');
  const stop = m.watchMedia('g1');
  show('hidden');
  await vi.advanceTimersByTimeAsync(m.POLL_MS * 5);
  expect(fetched).not.toHaveBeenCalled();
  show('visible');
  await vi.advanceTimersByTimeAsync(0);
  expect(fetched).toHaveBeenCalledTimes(1);
  stop();
  await vi.advanceTimersByTimeAsync(m.POLL_MS * 3);
  expect(fetched).toHaveBeenCalledTimes(1);
});
