/** What came to the Hall since the owner last looked: marked until it was read, never on the first visit, never lost. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { SEEN_KEY, versionOf } from '@/components/floor/hall/arrived';
import { buildDocket } from '@/components/floor/hall/docket';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { hallSeen } from '@/lib/floor/doorSeen';
import type { FloorHall, HallDecision } from '@/lib/floor/types';

const G = 'castra-clausa', id = (name: string) => `${G}:test.${name}`;
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 })));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

/** A Hall with these drafts to confirm: name -> the draft. */
function hallOf(drafts: Record<string, string>): FloorHall {
  const base = floorFixture(G).hall, first = base.decisions[0];
  return {
    ...base, explorations: [], voice: [], operations: [],
    decisions: Object.entries(drafts).map(([name, proposal]) => ({
      ...first, id: id(name), dimension: `test.${name}`, label: name, state: 'proposed', settled: false, proposal, answer: undefined, reason: undefined,
      dependsOn: [], blockedBy: [], unblocks: [], explorationIds: [], history: [],
    }) as unknown as HallDecision),
  };
}
const serving = (drafts: Record<string, string>): FloorSource => ({ ...fixtureSource, hall: async () => ({ ok: true, data: hallOf(drafts) }) });

function Host({ source, item: first }: Pick<HallAppProps, 'source' | 'item'>) {
  const [item, setItem] = useState(first);
  return <HallApp source={source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}
async function visit(drafts: Record<string, string>, item?: HallAppProps['item']) {
  const view = render(<Host source={serving(drafts)} item={item} />);
  await waitFor(() => expect(view.container.querySelector('[data-role="hall-docket-item"]')).not.toBeNull());
  await act(async () => {});
  return { ...view, c: view.container };
}
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-role="hall-docket-item"]')];
const marked = (c: HTMLElement) => rows(c).filter((r) => /New · /.test(r.textContent ?? '')).map((r) => r.dataset.entry!.split('.')[1]);
const button = (c: HTMLElement, name: string | RegExp) => [...c.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? '')));
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const ABC = { a: 'A', b: 'B', c: 'C' };

it('the first visit marks nothing and offers no filter', async () => {
  const { c } = await visit(ABC);
  expect(marked(c)).toEqual([]);
  expect(button(c, /^New \d/)).toBeUndefined();
});

describe('on the next visit', () => {
  beforeEach(async () => { (await visit(ABC)).unmount(); });

  it('marks a new question and a draft that was replaced, and lists them alone', async () => {
    const { c } = await visit({ ...ABC, b: 'B, drafted again', d: 'D' });
    expect(marked(c)).toEqual(['b', 'd']);
    fireEvent.click(button(c, 'New 2')!);
    expect(rows(c).map((r) => r.dataset.entry)).toEqual([id('b'), id('d')]);
  });

  it('a mark stays while the item is read and is gone once the owner went on, also on the visit after', async () => {
    const first = await visit({ ...ABC, d: 'D', e: 'E' }, { kind: 'decision', id: id('d') });
    expect(marked(first.c)).toEqual(['d', 'e']);
    key('k');
    expect(marked(first.c)).toEqual(['e']);
    first.unmount();
    expect(marked((await visit({ ...ABC, d: 'D', e: 'E' })).c)).toEqual(['e']);
  });

  it('J goes through the new ones only while they are listed alone', async () => {
    const { c } = await visit({ a: 'A', b: 'B2', c: 'C', d: 'D', e: 'E' });
    fireEvent.click(button(c, 'New 3')!);
    const at = () => c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry');
    const read = [at()];
    key('j'); read.push(at());
    key('j'); read.push(at());
    expect(read).toEqual([id('b'), id('d'), id('e')]);
  });

  it('all can be marked as seen at once', async () => {
    const view = await visit({ ...ABC, d: 'D', e: 'E' });
    fireEvent.click(button(view.c, 'New 2')!);
    fireEvent.click(button(view.c, 'Mark all as seen')!);
    expect(marked(view.c)).toEqual([]);
    expect(rows(view.c)).toHaveLength(5);
    view.unmount();
    expect(marked((await visit({ ...ABC, d: 'D', e: 'E' })).c)).toEqual([]);
  });

  it('a question that left the queue and came back is new again', async () => {
    (await visit({ a: 'A', c: 'C' })).unmount();
    expect(marked((await visit(ABC)).c)).toEqual(['b']);
  });

  it('an answered one is forgotten at once, so it is new when it comes back after the page was closed', async () => {
    const view = await visit(ABC, { kind: 'decision', id: id('b') });
    key('Enter');
    await waitFor(() => expect(view.c.textContent).toMatch(/1 write recorded/));
    view.unmount();
    hallMemory.forget();
    expect(marked((await visit(ABC)).c)).toEqual(['b']);
  });
});

it('sample data is never noted', async () => {
  window.history.replaceState(null, '', '/?sample=1');
  await visit(ABC);
  expect(window.localStorage.getItem(SEEN_KEY + G)).toBeNull();
});

it('a damaged note counts as a first visit', async () => {
  window.localStorage.setItem(SEEN_KEY + G, '{"seen":1,"known":{"a":3}}');
  expect(marked((await visit(ABC)).c)).toEqual([]);
  expect(Object.keys(hallSeen(window.localStorage.getItem(SEEN_KEY + G)!)!)).toHaveLength(3);
});

it('on a phone the first item of the list is not taken for read', async () => {
  (await visit(ABC)).unmount();
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  (await visit({ a: 'A2', b: 'B', c: 'C' })).unmount();
  expect(marked((await visit({ a: 'A2', b: 'B', c: 'C' })).c)).toEqual(['a']);
});

it('where an item stands in the queue is no news', () => {
  const of = (over: Partial<HallDecision>) => {
    const h = hallOf({ a: 'A' });
    return versionOf(buildDocket({ ...h, decisions: [{ ...h.decisions[0], ...over } as HallDecision] }, null).entries[0]);
  };
  expect(of({ blockedBy: ['test.z'] })).toBe(of({}));
  expect(of({ proposal: 'A2' })).not.toBe(of({}));
});
