/** A recorded answer makes the page read the game again; a refused one, or a failed re-read, changes nothing on it. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { apiSource, fixtureSource, subscribeFloor, type FloorSource } from '@/components/floor/data/floorSource';

import { hallMemory } from '@/components/floor/hall/hallMemory';

const G = 'castra-clausa';
let accept = true;
let lost = false;
let off = () => {};
const heard = vi.fn();
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(async () => {
  accept = true;
  lost = false;
  heard.mockClear();
  off = subscribeFloor(G, heard);
  // No request leaves the test: every door is this stub.
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (lost && init?.method === 'POST') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(
      url.endsWith('/gate') ? { success: true, data: { token: 't' } } : accept ? { success: true, data: { inboxId: 'ib-1' } } : { success: false, error: 'Already answered' },
    ), { status: accept || url.endsWith('/gate') ? 200 : 409 });
  }));
  await apiSource.theme(G); // the session holds something of the game
});
afterEach(() => { off(); cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

const props = (source: FloorSource): HallAppProps => ({ source, gameId: G, onSelect: vi.fn(), onExit: vi.fn(), onOpen: vi.fn() });
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
async function answer(c: HTMLElement) {
  await waitFor(() => expect(c.querySelector('[data-role="hall-section-bar"]')).not.toBeNull());
  await act(async () => {});
  key('2'); key('Enter');
}

it('a recorded answer renews what the session holds of the game', async () => {
  const { container: c } = render(<HallApp {...props(fixtureSource)} />);
  await answer(c);
  await waitFor(() => expect(c.textContent).toMatch(/Session · 1 write recorded/));
  expect(heard).toHaveBeenCalledTimes(1);
  expect(heard).toHaveBeenCalledWith(undefined);
  const asked = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).endsWith('/theme')).length;
  const before = asked();
  await apiSource.theme(G);
  expect(asked()).toBe(before + 1);
});

it('a refused answer renews nothing', async () => {
  accept = false;
  const { container: c } = render(<HallApp {...props(fixtureSource)} />);
  await answer(c);
  await waitFor(() => expect(c.textContent).toMatch(/Not recorded/));
  expect(heard).not.toHaveBeenCalled();
});

it('a look at the plan and back keeps the session log and the answer not sent yet', async () => {
  const first = render(<HallApp {...props(fixtureSource)} />);
  await answer(first.container);
  await waitFor(() => expect(first.container.textContent).toMatch(/Session · 1 write recorded/));
  const box = () => document.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement;
  fireEvent.change(box(), { target: { value: 'A long answer, half written' } });
  first.unmount();
  const { container: c } = render(<HallApp {...props(fixtureSource)} />);
  await waitFor(() => expect(c.querySelector('[data-role="hall-section-bar"]')).not.toBeNull());
  expect(c.textContent).toMatch(/Session · 1 write recorded/);
  expect(box().value).toBe('A long answer, half written');
});

it('an answer whose reply was lost may be recorded: it says so, and the game is read again to show it', async () => {
  lost = true;
  const { container: c } = render(<HallApp {...props(fixtureSource)} />);
  await answer(c);
  await waitFor(() => expect(c.textContent).toMatch(/may have been recorded/));
  expect(c.textContent).not.toMatch(/Not recorded|Failed to fetch/);
  expect(heard).toHaveBeenCalledTimes(1);
});

it('the re-read keeps the session log, also when it fails', async () => {
  const { container: c, rerender } = render(<HallApp {...props(fixtureSource)} />);
  await answer(c);
  await waitFor(() => expect(c.textContent).toMatch(/Session · 1 write recorded/));
  const hall = vi.fn(async () => ({ ok: false as const, error: 'offline' }));
  rerender(<HallApp {...props({ ...fixtureSource, hall })} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(hall).toHaveBeenCalledTimes(1);
  expect(c.textContent).toMatch(/Session · 1 write recorded/);
});
