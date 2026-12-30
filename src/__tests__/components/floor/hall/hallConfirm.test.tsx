/** What Confirm may write: one press writes one answer, and only the item the owner is reading gets it. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';

const posts: { url: string; body: Record<string, unknown> }[] = [];
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

const key = (k: string, init: KeyboardEventInit = {}) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init })); });
const says = (c: HTMLElement) => c.querySelector('[data-testid="hall-says"]')?.textContent ?? '';
const current = (c: HTMLElement) => c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry');

/** The shell's part: the address follows the item the Hall shows. */
function Host(p: Pick<HallAppProps, 'gameId' | 'item' | 'source'>) {
  const [item, setItem] = useState(p.item);
  return <HallApp source={p.source} gameId={p.gameId} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}

/** RTAI's two drafts, one after the other in the queue: Confirm is ready on each without a choice. */
async function onADraft() {
  const view = render(<Host source={fixtureSource} gameId="rtai" item={{ kind: 'decision', id: 'rtai:vision.pitch' }} />);
  const c = view.container;
  await waitFor(() => expect(says(c)).toMatch(/confirms the agent's draft/));
  await act(async () => {});
  return c;
}

it('a held Enter records the draft on the page and not the next one', async () => {
  const c = await onADraft();
  key('Enter');
  await waitFor(() => expect(current(c)).toBe('rtai:vision.feeling'));
  key('Enter', { repeat: true });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(posts.map((p) => p.body.dimension)).toEqual(['vision.pitch']);
});

it('the second click of a double click does not confirm the item that just arrived', async () => {
  const c = await onADraft();
  const press = () => fireEvent.click(c.querySelector('[data-testid="hall-confirm"]') as HTMLElement);
  press();
  await waitFor(() => expect(current(c)).toBe('rtai:vision.feeling'));
  press();
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(posts.map((p) => p.body.dimension)).toEqual(['vision.pitch']);
});

it('Enter on a section, a filter or a mark that is on presses it and sends nothing', async () => {
  const c = await onADraft();
  const tab = c.querySelector('[data-role="hall-section-bar"] button[aria-pressed="true"]') as HTMLElement;
  tab.focus();
  key('Enter');
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(posts).toEqual([]);
});

/** One frame: the step moves the focus after the next item is drawn. */
const frame = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });

it('J after a press on a section or a filter gives Enter to the item it brought', async () => {
  const c = await onADraft();
  const tab = c.querySelector('[data-role="hall-section-bar"] button[aria-pressed="true"]') as HTMLElement;
  tab.focus();
  fireEvent.click(tab);
  while (current(c) !== 'rtai:vision.pitch') key('j');
  await frame();
  expect(document.activeElement?.id).toBe('hall-question');
  key('Enter');
  await waitFor(() => expect(posts.map((p) => p.body.dimension)).toEqual(['vision.pitch']));
});

it('Enter after a click on a row confirms the item it opened', async () => {
  const c = await onADraft();
  const row = c.querySelector('[data-entry="rtai:vision.feeling"]') as HTMLElement;
  row.focus();
  fireEvent.click(row);
  await waitFor(() => expect(says(c)).toMatch(/confirms the agent's draft/));
  key('Enter');
  expect(document.activeElement?.id).toBe('hall-question');
  await waitFor(() => expect(posts.map((p) => p.body.dimension)).toEqual(['vision.feeling']));
});
