/** A refresh that fails keeps the facts and says, after a grace time, that they may be old; a read that works ends it. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';

let down: string | null = null;
let themeBroken = false;
const fetched = vi.fn((url: string) => {
  if (down) return Promise.reject(new Error(down));
  if (themeBroken && url.endsWith('/theme')) return Promise.resolve(new Response(JSON.stringify({ success: false, error: 'pof.theme.json is not pof.theme/1: tokens: required' }), { status: 500 }));
  return Promise.resolve(new Response(JSON.stringify({ success: true, data: { url } }), { headers: { etag: 'W/"1"' } }));
});

class Stream {
  static all: Stream[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  constructor() { Stream.all.push(this); }
  close() { this.readyState = 2; }
}

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); fetched.mockClear(); down = null; themeBroken = false; Stream.all = [];
  vi.setSystemTime(new Date(2026, 11, 23, 14, 0));
  vi.stubGlobal('fetch', fetched); vi.stubGlobal('EventSource', Stream);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

async function page() {
  const d = await import('@/components/floor/data/floorSource');
  const { useTrouble } = await import('@/components/floor/shell/useTrouble');
  const { PageNotice } = await import('@/components/floor/shell/PageNotice');
  const { watchGame } = await import('@/components/floor/data/live');
  function Page() {
    const t = useTrouble('g1');
    return <PageNotice sample={false} stale={t.stale} theme={t.theme} onRetry={t.retry} />;
  }
  await d.apiSource.l0('g1');
  const r = render(<Page />);
  const text = () => r.getByRole('status').textContent ?? '';
  const refresh = () => act(async () => { d.invalidateFloor('g1'); await d.apiSource.l0('g1'); });
  return { d, r, text, refresh, watchGame };
}

it('shows nothing for a hiccup shorter than the grace time', async () => {
  const p = await page();
  down = 'Failed to fetch';
  await p.refresh();
  expect(p.text()).toBe('');
  down = null;
  await tick(2000);
  await tick(10_000);
  expect(p.text()).toBe('');
});

it('says since when and why, asks again with a growing pause, and goes away after a read that works', async () => {
  const p = await page();
  down = 'Failed to fetch';
  await tick(60_000);
  await p.refresh();
  await tick(5000);
  expect(p.text()).toContain('not refreshed since 14:00: the Poof server does not answer.');
  expect(p.r.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  const before = fetched.mock.calls.length;
  await tick(60_000);
  const asked = fetched.mock.calls.length - before;
  expect(asked).toBeGreaterThan(0);
  expect(asked).toBeLessThan(6);
  down = null;
  await act(async () => { fireEvent.click(p.r.getByRole('button', { name: 'Try again' })); });
  await tick(0);
  expect(p.text()).toBe('');
});

it('asks at once when the browser comes back online', async () => {
  const p = await page();
  down = 'offline';
  await p.refresh();
  await tick(20_000);
  down = null;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await tick(0);
  expect(p.text()).toBe('');
});

it('says a stream that stays broken, and opens a refused one again', async () => {
  const p = await page();
  const stop = p.watchGame('g1', () => {});
  act(() => { Stream.all[0].readyState = 2; Stream.all[0].onerror?.(); });
  await tick(1000);
  expect(p.text()).toBe('');
  await tick(4500);
  expect(p.text()).toContain('the live line to the Poof server is broken');
  expect(Stream.all.length).toBeGreaterThan(1);
  act(() => { Stream.all.at(-1)!.readyState = 1; Stream.all.at(-1)!.onopen?.(); });
  expect(p.text()).toBe('');
  stop();
});

it('asks once when the stream opens: a write announced before that was not heard', async () => {
  const p = await page();
  const refresh = vi.fn(), stop = p.watchGame('g1', refresh);
  await tick(5000);
  expect(refresh).not.toHaveBeenCalled();
  act(() => { Stream.all[0].readyState = 1; Stream.all[0].onopen?.(); });
  await tick(5000);
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
});

it('names a broken theme file, apart from old facts, until it reads again', async () => {
  themeBroken = true;
  const p = await page();
  await act(async () => { await p.d.apiSource.theme('g1'); });
  expect(p.text()).toContain('pof.theme.json is not pof.theme/1: tokens: required');
  await tick(10_000);
  expect(p.text()).not.toContain('may be old');
  const heard = vi.fn();
  p.d.subscribeFloor('g1', heard);
  themeBroken = false;
  await tick(60_000);
  expect(p.text()).toBe('');
  expect(heard).toHaveBeenCalled();
});

it('does not call a record that is gone old', async () => {
  const p = await page();
  fetched.mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify({ success: false, error: 'no such room' }), { status: 404 })));
  await p.refresh();
  await tick(10_000);
  expect(p.text()).toBe('');
});
