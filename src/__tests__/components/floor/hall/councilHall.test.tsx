/** The council on a question: the terms are read before a start, a start takes two presses, and a run can be stopped. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import type { CouncilFacts, CouncilRunView } from '@/lib/council/view';
import type { FloorHall } from '@/lib/floor/types';

const G = 'castra-clausa';
const EX = 'ex-f283e13b4c24';
const DECISION = `${G}:vision.pitch`;
const calls: { url: string; method: string; body?: unknown }[] = [];
let base: FloorHall;

const facts: CouncilFacts = {
  clis: { claude: { state: 'ready' }, codex: { state: 'ready' } },
  limits: { runMinutes: 60, atOnce: 3, seatMinutes: { text: 10, image: 10, spike: 40 } },
  presets: [{
    id: 'opus-vs-sol', label: 'Two', pastRuns: 1, past: [{ at: '2026-12-20T10:00:00.000Z', kind: 'text', seats: 2, reported: 1, inputTokens: 1500, outputTokens: 200 }],
    seats: [{ cli: 'claude', model: 'claude-opus-5-5', effort: 'high', label: 'Opus' }, { cli: 'codex', model: 'gpt-6.1-sol', effort: 'high', label: 'Sol' }],
    kinds: { text: { ok: true }, image: { ok: false, why: 'Claude can not make images, so its seat would always fail.' }, spike: { ok: true } },
  }],
};

beforeAll(async () => {
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {});
  const h = await fixtureSource.hall(G);
  if (!h.ok) throw new Error(h.error);
  base = h.data;
});
beforeEach(() => {
  calls.length = 0;
  // No request leaves the test: every door is this stub.
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    const data = url.endsWith('/gate') ? { token: 't' } : url.includes('facts=1') ? facts : url.includes('/submit') ? { councilRunId: 'cr-9' } : {};
    return new Response(JSON.stringify({ success: true, data }));
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); window.sessionStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const run = (over: Partial<CouncilRunView> = {}): CouncilRunView => ({
  runId: 'cr-1', state: 'running', mode: 'attempts', kind: 'text', blind: true, startedBy: 'owner', origin: `studio:${EX}`, brief: 'Sharper',
  models: ['Opus 5.5 high', 'Sol high'], calls: 1, reported: 0, notListed: 3, unnamed: 0,
  seats: [{ label: 'A', state: 'running', startedAt: new Date(Date.now() - 3 * 60_000).toISOString() }, { label: 'B', state: 'pending' }],
  ...over,
});

const withRun = (r: CouncilRunView): FloorSource => ({
  ...fixtureSource,
  hall: async () => ({
    ok: true,
    data: {
      ...base,
      operations: [...base.operations, {
        id: `${G}:council:${r.runId}`, kind: 'council-run', title: 'Council on: the pitch', needs: 'none', open: r.state === 'running', status: r.state,
        at: '2026-12-21T10:00:00.000Z', links: { decision: DECISION, exploration: EX }, council: r, src: [],
      } as never],
    },
  }),
});

const open = async (source: FloorSource, item: HallAppProps['item'] = { kind: 'decision', id: DECISION }) => {
  const props: HallAppProps = { source, gameId: G, item, onSelect: vi.fn(), onExit: vi.fn(), onOpen: vi.fn() };
  const view = render(<HallApp {...props} />);
  await waitFor(() => expect(view.container.querySelector('#hall-question')).not.toBeNull());
  return view.container;
};
const $ = <T extends Element>(c: Element, q: string) => c.querySelector(q) as T;
/** The button comes with the presets, which are read after the page is drawn. */
const openForm = async (c: Element) => {
  await waitFor(() => expect($(c, '[data-testid="hall-council-open"]')).not.toBeNull());
  fireEvent.click($(c, '[data-testid="hall-council-open"]'));
};
const posted = () => calls.filter((x) => x.method === 'POST' && x.url.includes('/submit'));

it('reads the terms, chooses nothing by itself, and starts only on the second press', async () => {
  const c = await open(fixtureSource);
  fireEvent.change($(c, 'select[aria-label="Response type"]'), { target: { value: 'ask' } });
  await openForm(c);
  await waitFor(() => expect(c.querySelector('input[name="council-preset"]')).not.toBeNull());
  const review = () => $<HTMLButtonElement>(c, '[data-testid="hall-council-review"]');
  expect(c.querySelector('input[name="council-preset"]:checked')).toBeNull();
  expect(review().disabled).toBe(true);
  fireEvent.click($(c, 'input[name="council-preset"]'));
  const box = $<HTMLTextAreaElement>(c, '[data-role="hall-council-ask"] textarea');
  fireEvent.change(box, { target: { value: 'Say it in one breath' } });
  const terms = $(c, '[data-role="hall-council-terms"]').textContent ?? '';
  for (const said of ['2 CLI runs', 'claude-opus-5-5 at high effort', 'gpt-6.1-sol at high effort', 'a written answer', 'what is already settled for this game', '10 minutes', '60 minutes', 'signed in with on this computer', 'can not say the price', '1,500 tokens in']) {
    expect(terms).toContain(said);
  }
  // Enter in the form sends nothing: not the council, not the reply below it.
  await act(async () => { box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); });
  vi.useFakeTimers({ toFake: ['Date'] });
  fireEvent.click(review());
  const start = () => $<HTMLButtonElement>(c, '[data-testid="hall-council-start"]');
  await act(async () => { fireEvent.click(start()); }); // the second click of a double click
  expect(posted()).toHaveLength(0);
  vi.setSystemTime(Date.now() + 2000);
  await act(async () => { fireEvent.click(start()); });
  await waitFor(() => expect(c.querySelector('[data-role="hall-council-ask"]')).toBeNull());
  expect(posted()).toHaveLength(1);
  expect(posted()[0].body).toEqual({ explorationId: EX, verdicts: [], more: { direction: 'Say it in one breath', preset: 'opus-vs-sol', kind: 'text' } });
  expect(c.textContent).toMatch(/Session · 1 write recorded/);
});

it('a started council takes the words and marks it was given out of the reply bar, and nothing else', async () => {
  const c = await open(fixtureSource);
  const bar = () => $<HTMLTextAreaElement>(c, '[data-role="hall-reply-bar"] textarea');
  fireEvent.change($(c, 'select[aria-label="Response type"]'), { target: { value: 'ask' } });
  fireEvent.change(bar(), { target: { value: 'Say it in one breath' } });
  await openForm(c);
  await waitFor(() => expect(c.querySelector('input[name="council-preset"]')).not.toBeNull());
  // Added to in the form: still the same words.
  fireEvent.change($(c, '[data-role="hall-council-ask"] textarea'), { target: { value: 'Say it in one breath, please' } });
  fireEvent.click($(c, 'input[name="council-preset"]'));
  vi.useFakeTimers({ toFake: ['Date'] });
  fireEvent.click($(c, '[data-testid="hall-council-review"]'));
  vi.setSystemTime(Date.now() + 2000);
  await act(async () => { fireEvent.click($(c, '[data-testid="hall-council-start"]')); });
  await waitFor(() => expect(posted()).toHaveLength(1));
  await waitFor(() => expect(c.querySelector('[data-role="hall-council-ask"]')).toBeNull());
  expect(bar()?.value ?? '').toBe('');
  expect($(c, '[data-role="hall-reply-bar"]').textContent).not.toContain('Request new round');
  expect(hallMemory.of(G).drafts).toEqual({});
});

it('a preset that can not make the asked kind says why and can not be chosen', async () => {
  const c = await open(fixtureSource);
  fireEvent.change($(c, 'select[aria-label="Response type"]'), { target: { value: 'ask' } });
  await openForm(c);
  await waitFor(() => expect(c.querySelector('input[name="council-preset"]')).not.toBeNull());
  fireEvent.click(c.querySelectorAll('input[name="council-kind"]')[1]);
  expect($<HTMLInputElement>(c, 'input[name="council-preset"]').disabled).toBe(true);
  expect(c.textContent).toContain('Can not be used: Claude can not make images');
});

it('a working run says what each seat does, hides who is who, and stops a seat after a second press', async () => {
  const c = await open(withRun(run()));
  const card = () => $(c, '[data-role="hall-council-run"]');
  await waitFor(() => expect(card().textContent).toContain('Working for 3 minutes'));
  expect(card().textContent).toContain('Waiting for a free place');
  expect(card().textContent).toContain('Seat A');
  expect(card().textContent).toContain('Models in it: Opus 5.5 high, Sol high');
  expect(card().textContent).toContain('Tokens: not reported');
  expect(card().textContent).toContain('marks nothing proven');
  fireEvent.click($(c, 'button[aria-label="Stop seat A"]'));
  expect(card().textContent).toContain('The other seats go on');
  expect(calls.filter((x) => x.method === 'DELETE')).toHaveLength(0);
  await act(async () => { fireEvent.click([...card().querySelectorAll('button')].find((b) => b.textContent === 'Yes, stop seat A') as HTMLButtonElement); });
  await waitFor(() => expect(calls.filter((x) => x.method === 'DELETE').map((x) => x.url)).toEqual(['/api/council/runs/cr-1/seats/A']));
  // A council already works on this question: no second one is offered.
  fireEvent.change($(c, 'select[aria-label="Response type"]'), { target: { value: 'ask' } });
  expect(c.querySelector('[data-testid="hall-council-open"]')).toBeNull();
});

it('a run that was interrupted says the round is partial and what can be done', async () => {
  const c = await open(withRun(run({
    state: 'failed',
    seats: [{ label: 'A', state: 'done', endedAt: '2027-01-01T00:00:00.000Z' }, { label: 'B', state: 'failed', error: 'server restarted', partial: true, endedAt: '2027-01-01T00:00:00.000Z' }],
  })));
  const text = $(c, '[data-role="hall-council-run"]').textContent ?? '';
  expect(text).toContain('Poof restarted while it was working. This round is partial: 1 of 2 seats finished, and 1 unfinished piece is kept.');
  expect(text).toContain('You can ask the council again');
});

it('a run an agent started stands in Operations with its brief, its starter, Stop and what is not listed', async () => {
  const r = run({ startedBy: 'agent', origin: 'mcp', brief: 'Name the fortress', blind: false, seats: [{ label: 'A', name: 'Fable', state: 'running', startedAt: new Date().toISOString() }] });
  const c = await open(withRun(r), { kind: 'operation', id: `${G}:council:cr-1` });
  const text = c.querySelector('main')?.textContent ?? '';
  for (const said of ['Name the fortress', 'calls itself "mcp"', 'Fable', 'Stop the whole run', '3 older council runs of this game are not listed here', 'nothing to answer']) expect(text).toContain(said);
});

it('a run watched while it worked says once that its options are in', async () => {
  const props = { gameId: G, item: { kind: 'decision' as const, id: DECISION }, onSelect: vi.fn(), onExit: vi.fn(), onOpen: vi.fn() };
  // The shell hands the Hall a new source when the game's facts move; so does this.
  const view = render(<HallApp {...props} source={withRun(run({ runId: 'cr-watched' }))} />);
  const c = view.container;
  await waitFor(() => expect(c.querySelector('[data-role="hall-council-run"]')).not.toBeNull());
  const done = () => withRun(run({ runId: 'cr-watched', state: 'done', seats: [{ label: 'A', state: 'done' }, { label: 'B', state: 'done' }] }));
  view.rerender(<HallApp {...props} source={done()} />);
  const told = () => c.querySelector('[data-role="hall-council-done"]');
  await waitFor(() => expect(told()?.textContent).toContain('The council finished. Its options are round'));
  fireEvent.click((told() as Element).querySelector('button') as HTMLButtonElement);
  expect(told()).toBeNull();
  await act(async () => { view.rerender(<HallApp {...props} source={done()} />); });
  expect(told()).toBeNull();
});

it('keeps the typed direction when the Hall is left, under its own question, until a council is started', async () => {
  const askBox = async () => {
    const c = await open(fixtureSource);
    fireEvent.change($(c, 'select[aria-label="Response type"]'), { target: { value: 'ask' } });
    await openForm(c);
    await waitFor(() => expect(c.querySelector('input[name="council-preset"]')).not.toBeNull());
    return { c, box: $<HTMLTextAreaElement>(c, '[data-role="hall-council-ask"] textarea') };
  };
  fireEvent.change((await askBox()).box, { target: { value: 'Say it in one breath' } });
  expect(Object.keys(window.sessionStorage).filter((k) => k.startsWith('pof:hall-council:'))).toEqual([`pof:hall-council:${G}:${EX}`]);
  cleanup();
  const again = await askBox();
  expect(again.box.value).toBe('Say it in one breath');
  fireEvent.click($(again.c, 'input[name="council-preset"]'));
  vi.useFakeTimers({ toFake: ['Date'] });
  fireEvent.click($(again.c, '[data-testid="hall-council-review"]'));
  vi.setSystemTime(Date.now() + 2000);
  await act(async () => { fireEvent.click($(again.c, '[data-testid="hall-council-start"]')); });
  await waitFor(() => expect(again.c.querySelector('[data-role="hall-council-ask"]')).toBeNull());
  cleanup();
  hallMemory.forget();
  vi.useRealTimers();
  expect((await askBox()).box.value).toBe('');
});
