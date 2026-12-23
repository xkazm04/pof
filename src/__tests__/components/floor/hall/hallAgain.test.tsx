/** A recorded answer can be given again, and an item comes back when the game moved past what was sent. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { buildDocket } from '@/components/floor/hall/docket';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallOperation } from '@/lib/floor/types';

const G = 'castra-clausa', PITCH = `${G}:vision.pitch`, CAMERA = `${G}:problem:p-106d00ce`;
const posts: Record<string, unknown>[] = [];
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const button = (c: HTMLElement, name: string) => [...c.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(name));
const inQueue = (c: HTMLElement, id: string) => c.querySelector(`[data-role="hall-docket-item"][data-entry="${id}"]`) !== null;
const serving = (hall: FloorHall): FloorSource => ({ ...fixtureSource, hall: async () => ({ ok: true, data: hall }) });
function castra(edit: (h: FloorHall) => void = () => {}): FloorHall { const h = structuredClone(floorFixture(G).hall); edit(h); return h; }

function Host(p: Pick<HallAppProps, 'source' | 'item'>) {
  const [item, setItem] = useState(p.item);
  return <HallApp source={p.source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}
async function open(source: FloorSource, item: HallAppProps['item']) {
  const view = render(<Host source={source} item={item} />);
  await waitFor(() => expect(view.container.querySelector('[data-role="hall-question"]')).not.toBeNull());
  await act(async () => {});
  return view;
}

it('Answer again opens what this session recorded, and the second answer is sent', async () => {
  const { container: c } = await open(serving(castra()), { kind: 'operation', id: CAMERA });
  key('2'); key('Enter');
  await waitFor(() => expect(c.textContent).toMatch(/1 write recorded/));
  fireEvent.click(button(c, 'Session') as HTMLElement);
  fireEvent.click(button(c, 'Open record') as HTMLElement);
  fireEvent.click(button(c, 'Answer again') as HTMLElement);
  key('1'); key('Enter');
  await waitFor(() => expect(posts.length).toBe(2));
  expect(posts.map((p) => p.choice)).toEqual(['Keep side view', 'Three-quarter view']);
});

it('a new round brings the decision back to the queue; asking for one decided nothing', async () => {
  const { container: c, rerender } = await open(serving(castra()), { kind: 'decision', id: PITCH });
  const pending = () => c.querySelector('h1')?.nextElementSibling?.textContent;
  const before = pending();
  fireEvent.change(c.querySelector('[aria-label="Response type"]') as HTMLElement, { target: { value: 'ask' } });
  fireEvent.change(c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLElement, { target: { value: 'Shorter' } });
  fireEvent.click(c.querySelector('[data-testid="hall-confirm"]') as HTMLElement);
  await waitFor(() => expect(c.textContent).toMatch(/1 write recorded/));
  await waitFor(() => expect(inQueue(c, PITCH)).toBe(false));
  expect(pending()).toBe(before);
  rerender(<Host item={undefined} source={serving(castra((h) => {
    const ex = h.explorations.find((x) => x.decisionId === PITCH);
    if (!ex) throw new Error('fixture exploration missing');
    ex.studioStatus = 'new-round';
    ex.rounds.push({ ...structuredClone(ex.rounds[0]), id: 'r-next', n: ex.rounds.length + 1, createdAt: new Date(Date.now() + 60_000).toISOString() });
  }))} />);
  await waitFor(() => expect(inQueue(c, PITCH)).toBe(true));
});

it('a problem whose choice the agent has not applied yet is not asked again', () => {
  const click = (status: string) => ({
    id: `${G}:inbox:i-1`, kind: 'inbox', title: 'Chose: Keep side view', needs: 'none', lane: 'agent', open: status === 'pending', status, at: '2026-12-22T10:00:00Z', src: [], links: { problem: CAMERA },
  }) as unknown as HallOperation;
  const of = (status: string) => buildDocket(castra((h) => { h.operations.push(click(status)); }), null).byId.get(CAMERA);
  expect(of('pending')?.waiting).toBe(false);
  expect(of('pending')?.answered).toBe('Chose: Keep side view');
  expect(of('failed')?.waiting).toBe(true);
});
