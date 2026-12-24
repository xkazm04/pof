/** A link to an item the Hall does not have, and an open item that leaves: said in its place, and nothing takes it. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall } from '@/lib/floor/types';
import { UI_TIMEOUTS } from '@/lib/constants';

const G = 'rtai';
const posts: unknown[] = [];
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const question = (c: HTMLElement) => c.querySelector('[data-role="hall-question"]')?.textContent;
const gone = (c: HTMLElement) => c.querySelector('[data-role="hall-gone"]');
const bar = (c: HTMLElement) => c.querySelector('[data-role="hall-reply-bar"]');
const confirm = (c: HTMLElement) => c.querySelector('[data-testid="hall-confirm"]');
const note = (c: HTMLElement) => c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement;
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-role="hall-docket-item"]')];

/** RTAI's Hall with only its drafts waiting. */
function quiet(edit: (h: FloorHall) => void = () => {}): FloorHall {
  const h = structuredClone(floorFixture(G).hall);
  h.voice = []; h.operations = [];
  edit(h);
  return h;
}
const serving = (hall: () => FloorHall): FloorSource => ({ ...fixtureSource, hall: async () => ({ ok: true, data: hall() }) });
const without = (id: string) => quiet((h) => { h.decisions = h.decisions.filter((d) => d.id !== id); });

type Item = HallAppProps['item'];
function Host({ source, first }: { source: FloorSource; first?: Item }) {
  const [item, setItem] = useState<Item>(first);
  return <HallApp source={source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}
async function open(source: FloorSource, first?: Item) {
  const view = render(<Host source={source} first={first} />);
  await waitFor(() => expect(rows(view.container).length).toBeGreaterThan(0));
  await act(async () => {});
  return view;
}
const DEAD = { kind: 'decision', id: 'no.such.thing' } as const;

describe('a link to an item the Hall does not have', () => {
  it('says what was named, offers what waits, and no answering key does anything', async () => {
    const { container: c } = await open(serving(() => quiet()), DEAD);
    await waitFor(() => expect(gone(c)?.getAttribute('data-state')).toBe('gone'));
    expect(gone(c)?.querySelector('h2')?.textContent).toBe('This decision is not here any more');
    expect([bar(c), confirm(c), question(c)]).toEqual([null, null, undefined]);
    for (const k of ['Enter', '1', '2', '9', 'n']) await key(k);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(posts).toEqual([]);
    expect(gone(c)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'See what waits for you' }));
    expect(gone(c)).toBeNull();
    expect(confirm(c)).not.toBeNull();
  });

  it('J and a click in the list lead on', async () => {
    const { container: c } = await open(serving(() => quiet()), DEAD);
    await waitFor(() => expect(gone(c)).not.toBeNull());
    await key('j');
    expect([gone(c), !!question(c)]).toEqual([null, true]);
    cleanup();
    const again = await open(serving(() => quiet()), DEAD);
    await waitFor(() => expect(gone(again.container)).not.toBeNull());
    fireEvent.click(rows(again.container)[1]);
    expect([gone(again.container), !!question(again.container)]).toEqual([null, true]);
  });

  it('opens what the page\u2019s older copy did not have yet, without saying it is gone', async () => {
    const full = quiet(), wanted = full.decisions.find((d) => d.proposal)!;
    let reads = 0;
    let answer = () => {};
    const source: FloorSource = { ...fixtureSource, hall: async () => {
      if (++reads === 1) return { ok: true, data: without(wanted.id) };
      await new Promise<void>((go) => { answer = go; });
      return { ok: true, data: full };
    } };
    const { container: c } = await open(source, { kind: 'decision', id: wanted.id });
    expect(gone(c)?.getAttribute('data-state')).toBe('looking');
    expect(bar(c)).toBeNull();
    await act(async () => { answer(); });
    await waitFor(() => expect(question(c)).toBeTruthy());
    expect(gone(c)).toBeNull();
    expect(rows(c).find((r) => r.getAttribute('aria-current') === 'true')?.getAttribute('data-entry')).toBe(wanted.id);
  });

  it('opens what arrives after it was said gone', async () => {
    const full = quiet(), wanted = full.decisions.find((d) => d.proposal)!;
    const { container: c, rerender } = await open(serving(() => without(wanted.id)), { kind: 'decision', id: wanted.id });
    await waitFor(() => expect(gone(c)?.getAttribute('data-state')).toBe('gone'));
    rerender(<Host source={serving(() => full)} />);
    await waitFor(() => expect(question(c)).toBeTruthy());
    expect(gone(c)).toBeNull();
  });

  it('claims nothing when the read for it fails', async () => {
    let reads = 0;
    const source: FloorSource = { ...fixtureSource, hall: async () => (++reads === 1 ? { ok: true, data: quiet() } : { ok: false, error: 'offline' }) };
    const { container: c } = await open(source, DEAD);
    await waitFor(() => expect(gone(c)?.getAttribute('data-state')).toBe('unread'));
    expect(gone(c)?.textContent).not.toContain('not here');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(reads).toBe(3));
  });

  it('on a phone shows the same message with the way back to the list', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width'), addEventListener: () => {}, removeEventListener: () => {} }));
    const { container: c } = await open(serving(() => quiet()), DEAD);
    await waitFor(() => expect(gone(c)).not.toBeNull());
    const root = c.querySelector<HTMLElement>('[data-testid="floor-hall"]')!;
    expect(root.dataset.pane).toBe('matter');
    fireEvent.click(gone(c)!.querySelector('[data-role="hall-to-list"]')!);
    expect(root.dataset.pane).toBe('list');
  });
});

describe('an item that leaves while it is open', () => {
  it('is said so, nothing takes its place, and the typed note is there to copy', async () => {
    const { container: c, rerender } = await open(serving(() => quiet()));
    const reading = rows(c).find((r) => r.getAttribute('aria-current') === 'true')!.dataset.entry!;
    fireEvent.change(note(c), { target: { value: 'half a thought' } });
    rerender(<Host source={serving(() => without(reading))} />);
    await waitFor(() => expect(gone(c)).not.toBeNull());
    expect(gone(c)?.querySelector('h2')?.textContent).toBe('This decision is not here any more');
    expect((screen.getByRole('textbox', { name: 'What you typed' }) as HTMLTextAreaElement).value).toBe('half a thought');
    expect([bar(c), question(c)]).toEqual([null, undefined]);
    await key('Enter');
    expect(posts).toEqual([]);
    // Back again: it opens, and an Enter meant for the message sends nothing.
    const at = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(at);
    rerender(<Host source={serving(() => quiet())} />);
    await waitFor(() => expect(note(c)?.value).toBe('half a thought'));
    await key('Enter');
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(posts).toEqual([]);
    clock.mockReturnValue(at + UI_TIMEOUTS.arrivalGuard + 50);
    await key('Enter');
    await waitFor(() => expect(posts).toHaveLength(1));
  });
});

describe('what stays as it was', () => {
  it('after the owner\u2019s own answer the Hall moves on, also when the item then leaves', async () => {
    let now = quiet();
    const source = serving(() => now);
    const { container: c, rerender } = await open(source);
    const reading = rows(c).find((r) => r.getAttribute('aria-current') === 'true')!.dataset.entry!;
    const asked = question(c);
    await key('Enter');
    await waitFor(() => expect(posts).toHaveLength(1));
    now = without(reading);
    rerender(<Host source={{ ...source }} />);
    await waitFor(() => expect(question(c)).not.toBe(asked));
    expect(gone(c)).toBeNull();
  });

  it('a settled item opens', async () => {
    const settled = quiet((h) => { const d = h.decisions[0]; Object.assign(d, { settled: true, state: 'confirmed', stateLabel: 'Confirmed', answer: 'Yes', proposal: undefined }); });
    const { container: c } = await open(serving(() => settled), { kind: 'decision', id: settled.decisions[0].id });
    expect([gone(c), !!question(c)]).toEqual([null, true]);
  });

  it('a section, the agents figure and an exploration of a decision open as before', async () => {
    const hall = floorFixture(G).hall;
    const section = await open(serving(() => hall), { kind: 'section', id: 'ops' });
    expect(gone(section.container)).toBeNull();
    cleanup();
    await open(serving(() => hall), { kind: 'section', id: 'agents' });
    expect(screen.getByRole('dialog')).not.toBeNull();
    cleanup();
    const castra = floorFixture('castra-clausa').hall;
    const x = castra.explorations.find((e) => castra.decisions.some((d) => d.id === e.decisionId))!;
    const study = render(<HallApp source={fixtureSource} gameId="castra-clausa" item={{ kind: 'exploration', id: x.id }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(rows(study.container).length).toBeGreaterThan(0));
    await act(async () => {});
    expect(gone(study.container)).toBeNull();
    expect(rows(study.container).find((r) => r.getAttribute('aria-current') === 'true')?.getAttribute('data-entry')).toBe(x.decisionId);
  });
});
