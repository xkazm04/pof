/** Several questions nobody drafted are left to the agent with one press: only the ticked ones, one write for each. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallDecision } from '@/lib/floor/types';

const G = 'castra-clausa', id = (name: string) => `${G}:test.${name}`;
const posts: Record<string, unknown>[] = [];
let refuse = '';
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0; refuse = '';
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.method === 'POST' ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    if (body) posts.push(body);
    if (refuse && body?.dimension === refuse) return new Response(JSON.stringify({ success: false, error: 'locked' }), { status: 409 });
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

function hallOf(rows: Record<string, Partial<HallDecision>>): FloorHall {
  const base = floorFixture(G).hall, first = base.decisions[0];
  return {
    ...base, explorations: [], voice: [], operations: [],
    decisions: Object.entries(rows).map(([name, over]) => ({
      ...first, id: id(name), dimension: `test.${name}`, label: name, state: 'open', settled: false, who: 'propose', proposal: undefined, answer: undefined, reason: undefined,
      dependsOn: [], blockedBy: [], unblocks: [], explorationIds: [], history: [], ...over,
    }) as unknown as HallDecision),
  };
}
function Host({ source }: { source: FloorSource }) {
  const [item, setItem] = useState<Parameters<typeof HallApp>[0]['item']>(undefined);
  return <HallApp source={source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}
async function open(rows: Record<string, Partial<HallDecision>>) {
  const { container } = render(<Host source={{ ...fixtureSource, hall: async () => ({ ok: true, data: hallOf(rows) }) }} />);
  await waitFor(() => expect(container.querySelector('[data-role="hall-docket-item"]')).not.toBeNull());
  await act(async () => {});
  return container;
}
const leave = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('[data-testid="hall-leave"]');
const box = () => document.querySelector('[data-testid="hall-leave-confirm"]') as HTMLElement;
const tick = (name: string) => [...box().querySelectorAll('label')].find((l) => l.textContent?.startsWith(name))!.querySelector('input')!;
const send = () => box().querySelector<HTMLButtonElement>('[data-testid="hall-leave-send"]')!;

const ROWS = { a: {}, b: { who: 'derive' }, mine: { who: 'ask' }, later: { blockedBy: ['test.a'] }, drafted: { state: 'proposed', proposal: 'A draft' } } as const;

it('lists the undrafted ones, ticks what an agent works out anyway, and sends the ticked ones only', async () => {
  const c = await open(ROWS as unknown as Record<string, Partial<HallDecision>>);
  fireEvent.click(leave(c)!);
  expect(box().querySelectorAll('input')).toHaveLength(4);
  expect(['a', 'b', 'mine', 'later'].map((n) => tick(n).checked)).toEqual([true, true, false, false]);
  expect(posts).toEqual([]);
  fireEvent.click(tick('b'));
  fireEvent.click(tick('mine'));
  expect(send().textContent).toBe('Leave 2 to the agent');
  fireEvent.click(send());
  await waitFor(() => expect(c.textContent).toContain('2 questions left to the agent'));
  expect(posts).toEqual([{ kind: 'decide-for-me', dimension: 'test.a' }, { kind: 'decide-for-me', dimension: 'test.mine' }]);
  expect([...c.querySelectorAll('[data-role="hall-docket-item"]')].map((r) => r.getAttribute('data-entry'))).toEqual([id('drafted'), id('b'), id('later')]);
});

it('what the agent asked or blocked starts unticked and says so', async () => {
  const c = await open({ plain: {}, asked: { state: 'asked' }, stuck: { state: 'blocked', reason: 'No budget is named' } });
  fireEvent.click(leave(c)!);
  expect(['plain', 'asked', 'stuck'].map((n) => tick(n).checked)).toEqual([true, false, false]);
  expect(tick('asked').closest('label')!.textContent).toContain('The agent asks you this');
  expect(tick('stuck').closest('label')!.textContent).toContain('Blocked: No budget is named');
  expect(send().textContent).toBe('Leave 1 to the agent');
});

it('with nothing ticked there is nothing to send', async () => {
  const c = await open({ a: {}, b: {} });
  fireEvent.click(leave(c)!);
  fireEvent.click(tick('a')); fireEvent.click(tick('b'));
  expect(send().disabled).toBe(true);
});

it('a question the owner began to answer is not in the list, and one alone needs no list', async () => {
  const c = await open({ a: {}, b: {} });
  expect(leave(c)).not.toBeNull();
  fireEvent.change(c.querySelector('main textarea') as HTMLElement, { target: { value: 'My own' } });
  expect(leave(c)).toBeNull();
});

it('one the door refuses stays, and the notice says how many went', async () => {
  refuse = 'test.b';
  const c = await open({ a: {}, b: {}, c: {} });
  fireEvent.click(leave(c)!);
  fireEvent.click(send());
  await waitFor(() => expect(c.textContent).toContain('2 of 3 questions left to the agent. The session log says why the others were not.'));
  expect([...c.querySelectorAll('[data-role="hall-docket-item"]')].map((r) => r.getAttribute('data-entry'))).toEqual([id('b')]);
});
