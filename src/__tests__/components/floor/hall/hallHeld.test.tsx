/** The item the owner is reading stays on the page: nothing that arrives by itself takes its note field or its Enter. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { daysOld } from '@/components/floor/hall/format';
import { UI_TIMEOUTS } from '@/lib/constants';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallOperation } from '@/lib/floor/types';

const G = 'rtai';
const posts: Record<string, unknown>[] = [];
let answer: (() => void) | null = null;
let slow = false;
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0; answer = null; slow = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (slow) await new Promise<void>((go) => { answer = go; });
    }
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const current = (c: HTMLElement) => c.querySelector('[data-role="hall-docket-item"][aria-current="true"]')?.getAttribute('data-entry');
const question = (c: HTMLElement) => c.querySelector('[data-role="hall-question"]')?.textContent;
const note = (c: HTMLElement) => c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement;

function serving(hall: FloorHall): FloorSource { return { ...fixtureSource, hall: async () => ({ ok: true, data: hall }) }; }
/** RTAI's Hall with only its two drafts waiting, and what a refresh brings. */
function quiet(edit: (h: FloorHall) => void = () => {}): FloorHall {
  const h = structuredClone(floorFixture(G).hall);
  h.voice = []; h.operations = [];
  edit(h);
  return h;
}
const urgent: HallOperation = {
  id: `${G}:problem:p-new`, kind: 'ask', title: 'Two answers disagree', needs: 'choose', lane: 'you', open: true, status: 'open', at: '2026-12-22T10:00:00Z', src: [],
  action: { who: 'you', what: 'Choose the camera', choices: [{ label: 'Top down', then: 'Keep it' }, { label: 'Side view', then: 'Change it' }] }, links: { decision: `${G}:vision.pitch`, area: 'vision' },
} as unknown as HallOperation;

function Host(p: Pick<HallAppProps, 'source'>) {
  const [item, setItem] = useState<HallAppProps['item']>();
  return <HallApp source={p.source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}
async function open(h: FloorHall) {
  const view = render(<Host source={serving(h)} />);
  await waitFor(() => expect(question(view.container)).toBeTruthy());
  await act(async () => {});
  return view;
}

it('a more urgent item that arrives waits in the queue; the note and Enter stay with the one on the page', async () => {
  const { container: c, rerender } = await open(quiet());
  const reading = current(c), asked = question(c);
  fireEvent.change(note(c), { target: { value: 'half a th' } });
  rerender(<Host source={serving(quiet((h) => { h.operations.push(urgent); }))} />);
  await waitFor(() => expect(c.querySelector(`[data-entry="${urgent.id}"]`)).not.toBeNull());
  expect(question(c)).toBe(asked);
  expect(current(c)).toBe(reading);
  expect(note(c).value).toBe('half a th');
});

it('an item settled elsewhere while it is read stays until the owner moves on', async () => {
  const { container: c, rerender } = await open(quiet());
  const reading = current(c) as string, asked = question(c);
  rerender(<Host source={serving(quiet((h) => { const d = h.decisions.find((x) => x.id === reading); if (d) Object.assign(d, { settled: true, state: 'confirmed', stateLabel: 'Confirmed', answer: d.proposal, proposal: undefined }); }))} />);
  await waitFor(() => expect(c.querySelector(`[data-entry="${reading}"]`)).toBeNull());
  expect(question(c)).toBe(asked);
  key('j');
  expect(question(c)).not.toBe(asked);
});

it('a write that lands after the owner moved on leaves them where they are', async () => {
  const three = quiet((h) => { h.operations.push(urgent, { ...urgent, id: `${G}:problem:p-two`, title: 'Another' }); });
  const { container: c } = await open(three);
  slow = true;
  key('1'); key('Enter');
  await waitFor(() => expect(answer).not.toBeNull());
  key('j'); key('j');
  const there = current(c);
  await act(async () => { answer?.(); await new Promise((r) => setTimeout(r, 30)); });
  await waitFor(() => expect(c.textContent).toMatch(/1 write recorded/));
  expect(current(c)).toBe(there);
});

it('a draft the agent replaces while it is on the page is announced, and an Enter meant for the old words sends nothing', async () => {
  const draft = (text: string) => quiet((h) => { for (const d of h.decisions) if (d.proposal) d.proposal = `${text} ${d.dimension}`; });
  const { container: c, rerender } = await open(draft('Old words for'));
  expect(c.querySelector('article')?.textContent).toContain('Old words for');
  // The guard counts from the change. The clock stands still here, or a slow machine lets it run out before the key.
  const at = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(at);
  rerender(<Host source={serving(draft('New words for'))} />);
  await waitFor(() => expect(c.querySelector('article')?.textContent).toContain('New words for'));
  await key('Enter');
  expect(c.textContent).toContain('The agent changed this draft. Read it again before you confirm.');
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(posts).toEqual([]);
  clock.mockReturnValue(at + UI_TIMEOUTS.arrivalGuard + 50);
  await key('Enter');
  await waitFor(() => expect(posts).toEqual([expect.objectContaining({ kind: 'move', draft: expect.stringContaining('New words for') })]));
});

it('says how old a verdict is in words that agree', () => {
  expect([daysOld(undefined), daysOld(0), daysOld(1), daysOld(12)]).toEqual(['age not recorded', 'from today', '1 day old', '12 days old']);
});
