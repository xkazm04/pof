/**
 * The Studio screen over a stubbed fetch and a fake EventSource: PoF (no `studio`) shows the not-configured state;
 * the threads list shows each state as glyph + word and "waiting on you"; the composer sends on Enter with the gate
 * header; the stream applies board events and drops a repeated seq; Stop and Undo send the right control with the
 * gate header; breached offers "Clear and continue"; a closed thread has no composer; a card that throws while
 * rendering is contained and the rest of the board stays.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { StudioView } from '@/components/layout-lab/StudioView';
import { StudioBoardView } from '@/components/layout-lab/studio/studioBoard';
import { LIGHT } from '@/components/layout-lab/theme';
import type { StudioBoard, StudioCard, StudioEvent, StudioThread } from '@/lib/studio/studioTypes';

const thread = (over: Partial<StudioThread> = {}): StudioThread => ({
  gameId: 'gtai', slug: 'boss', title: 'Boss fight', state: 'idle', branch: 'studio/boss', openAsks: 0,
  createdAt: '2026-12-13T10:00:00Z', updatedAt: '2026-12-13T10:00:00Z', ...over,
});
const card = (over: Partial<StudioCard> = {}): StudioCard => ({
  id: 'c1', view: 'sim-chart', params: { sim: 'combat', preset: 'arena' }, title: 'Simulation', span: 6, order: 0,
  pinned: false, highlighted: false, createdAt: '2026-12-13T10:00:00Z', ...over,
});
const board = (cards: StudioCard[] = [], ops: StudioBoard['ops'] = []): StudioBoard => ({ gameId: 'gtai', slug: 'boss', readAt: 'x', cards, ops });

class FakeES {
  static all: FakeES[] = [];
  url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, ((m: { data: string }) => void)[]>();
  constructor(url: string) { this.url = url; FakeES.all.push(this); }
  addEventListener(name: string, fn: (m: { data: string }) => void) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]); }
  close() { this.closed = true; }
  emit(ev: StudioEvent) { for (const fn of this.listeners.get('message') ?? []) fn({ data: JSON.stringify(ev) }); }
}

type Res = { success: boolean; data?: unknown; error?: string };
function stubFetch(state: { threads: StudioThread[]; board?: StudioBoard; post?: Res }) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const path = url.split('?')[0];
    let res: Res;
    if (path.endsWith('/decisions/gate')) res = { success: true, data: { token: 'tok' } };
    else if (init?.method === 'POST') res = state.post ?? { success: true, data: {} };
    else if (path === '/api/studio/gtai/threads') res = { success: true, data: state.threads };
    else {
      const slug = path.split('/').pop();
      res = { success: true, data: { thread: state.threads.find((x) => x.slug === slug), messages: [], board: state.board ?? board() } };
    }
    return Promise.resolve({ json: () => Promise.resolve(res) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const posts = (fn: ReturnType<typeof stubFetch>) =>
  fn.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === 'POST') as [string, RequestInit][];

beforeEach(() => { FakeES.all = []; vi.stubGlobal('EventSource', FakeES); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('StudioView', () => {
  it('says plainly that PoF has no Studio, with nothing to click', () => {
    const fn = stubFetch({ threads: [] });
    render(<StudioView t={LIGHT} gameId="pof" />);
    const view = screen.getByTestId('studio-view');
    expect(view.getAttribute('data-layout')).toBe('not-configured');
    expect(view.textContent).toContain('Studio needs a game repo');
    // The shared EmptyState paints with the app's dark-shell text: on Blueprint its title was 1.02:1, unreadable.
    expect(view.style.getPropertyValue('--text')).toBe('var(--lab-ink-deep)');
    expect(view.style.getPropertyValue('--text-muted')).toBe('var(--lab-muted)');
    expect(view.querySelectorAll('button, textarea, input').length).toBe(0);
    expect(fn).not.toHaveBeenCalled();
  });

  it('lists threads with a glyph-and-word state and "waiting on you"', async () => {
    stubFetch({ threads: [thread({ state: 'running', openAsks: 1 }), thread({ slug: 'quest', title: 'Quest', state: 'preparing' }), thread({ slug: 'old', title: 'Old', state: 'closed' })] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const rows = await screen.findAllByTestId('studio-thread');
    expect(rows.map((r) => r.getAttribute('data-state'))).toEqual(['running', 'preparing', 'closed']);
    expect(rows[0].textContent).toContain('working');
    expect(rows[0].textContent).toContain('waiting on you');
    expect(rows[1].textContent).toContain('preparing');
    expect(rows[0].getAttribute('aria-current')).toBe('true');
  });

  it('sends the composer on Enter (not Shift+Enter) with the gate header', async () => {
    const fn = stubFetch({ threads: [thread()] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const box = (await screen.findByTestId('studio-composer')) as HTMLTextAreaElement;
    await waitFor(() => expect(screen.queryByText('Getting the owner token…')).toBeNull());
    fireEvent.change(box, { target: { value: 'Make the boss harder' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(posts(fn)).toHaveLength(0);
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    const [url, init] = posts(fn)[0];
    expect(url).toBe('/api/studio/gtai/threads/boss/messages');
    expect(JSON.parse(init.body as string)).toEqual({ text: 'Make the boss harder' });
    expect((init.headers as Record<string, string>)['x-voice-gate']).toBe('tok');
  });

  it('keeps a half-written message with its own thread, and a half-named thread, while another screen is looked at', async () => {
    stubFetch({ threads: [thread(), thread({ slug: 'inn', title: 'The inn', branch: 'studio/inn' })] });
    const composer = async (title: string) => { await screen.findByRole('heading', { name: title }); return screen.getByTestId('studio-composer') as HTMLTextAreaElement; };
    const pick = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
    const first = render(<StudioView t={LIGHT} gameId="gtai" />);
    await pick(/^Boss fight/);
    fireEvent.change(await composer('Boss fight'), { target: { value: 'give the boss' } });
    await pick(/^The inn/);
    expect((await composer('The inn')).value).toBe(''); // it was carried over, one Enter from the wrong thread
    fireEvent.click(screen.getByTestId('studio-new-thread'));
    fireEvent.change(screen.getByTestId('studio-new-title'), { target: { value: 'Harbour at night' } });
    first.unmount();

    render(<StudioView t={LIGHT} gameId="gtai" />);
    await pick(/^Boss fight/);
    expect((await composer('Boss fight')).value).toBe('give the boss');
    expect(screen.getByTestId('studio-new-thread').textContent).toContain('unsaved text');
    fireEvent.click(screen.getByTestId('studio-new-thread'));
    expect((screen.getByTestId('studio-new-title') as HTMLInputElement).value).toBe('Harbour at night');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByTestId('studio-new-thread').textContent).toBe('New thread');
  });

  it('keeps the text and shows the reason when the server refuses a turn', async () => {
    stubFetch({ threads: [thread()], post: { success: false, error: 'two threads are already running for gtai' } });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const box = (await screen.findByTestId('studio-composer')) as HTMLTextAreaElement;
    await waitFor(() => expect(screen.queryByText('Getting the owner token…')).toBeNull());
    fireEvent.change(box, { target: { value: 'Go' } });
    fireEvent.click(screen.getByTestId('studio-send'));
    expect((await screen.findByTestId('studio-chat-error')).textContent).toContain('two threads are already running');
    expect(box.value).toBe('Go');
  });

  it('applies board events from the stream and drops a repeated seq', async () => {
    stubFetch({ threads: [thread()] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    await screen.findByTestId('studio-board-empty');
    const es = FakeES.all.at(-1)!;
    expect(es.url).toBe('/api/studio/gtai/threads/boss/stream?after=0');
    act(() => es.emit({ seq: 1, type: 'board', board: board([card()]) }));
    expect(screen.getAllByTestId('studio-card')).toHaveLength(1);
    act(() => es.emit({ seq: 1, type: 'board', board: board([card(), card({ id: 'c2', order: 1 })]) }));
    expect(screen.getAllByTestId('studio-card')).toHaveLength(1);
    act(() => es.emit({ seq: 2, type: 'board', board: board([card(), card({ id: 'c2', order: 1, span: 12 })]) }));
    expect(screen.getAllByTestId('studio-card').map((c) => c.getAttribute('data-span'))).toEqual(['6', '12']);
  });

  it('says the thread list is old when a read after the first one fails', async () => {
    const state = { threads: [thread()] };
    const good = stubFetch(state);
    render(<StudioView t={LIGHT} gameId="gtai" />);
    await screen.findAllByText('Boss fight');
    good.mockImplementation((url: string, init?: RequestInit) => Promise.resolve({ json: () => Promise.resolve(
      init?.method === 'POST' ? { success: true, data: {} } : url.split('?')[0] === '/api/studio/gtai/threads' ? { success: false, error: 'disk is busy' }
        : { success: true, data: { thread: thread({ state: 'closed' }), messages: [], board: board() } }) }));
    fireEvent.click(await screen.findByTestId('studio-thread-menu'));
    await waitFor(() => expect((screen.getByTestId('studio-close-thread') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('studio-close-thread'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close thread' }));
    expect(await screen.findByText(/list may be out of date \(disk is busy\)/)).toBeTruthy();
    expect(screen.getAllByText('Boss fight').length).toBeGreaterThan(0);
  });

  it('paints the shared loading and empty states with the lab inks, configured or not', async () => {
    stubFetch({ threads: [thread()] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    expect(screen.getByTestId('studio-view').style.getPropertyValue('--text-muted')).toBe('var(--lab-muted)');
    await screen.findAllByText('Boss fight');
  });

  it('Stop sends the stop control with the gate header while a turn runs', async () => {
    const fn = stubFetch({ threads: [thread({ state: 'running' })] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const stop = (await screen.findByTestId('studio-stop')) as HTMLButtonElement;
    expect(screen.queryByTestId('studio-composer')).toBeNull();
    await waitFor(() => expect(stop.disabled).toBe(false));
    fireEvent.click(stop);
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    const [url, init] = posts(fn)[0];
    expect(url).toBe('/api/studio/gtai/threads/boss/control');
    expect(JSON.parse(init.body as string)).toEqual({ action: 'stop' });
    expect((init.headers as Record<string, string>)['x-voice-gate']).toBe('tok');
  });

  it('offers Undo on the newest op that is not undone only, and sends undo', async () => {
    const ops: StudioBoard['ops'] = [
      { id: 3, kind: 'show', line: 'Showing the lanes.', turn: 2, by: 'assistant', at: 'x', undone: true },
      { id: 2, kind: 'show', line: 'Showing the simulation.', turn: 2, by: 'assistant', at: 'x', undone: false },
      { id: 1, kind: 'show', line: 'Showing the art round.', turn: 1, by: 'assistant', at: 'x', undone: false },
    ];
    const fn = stubFetch({ threads: [thread()], board: board([card()], ops) });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    await screen.findAllByTestId('studio-op');
    await waitFor(() => expect(screen.getAllByTestId('studio-undo')).toHaveLength(1));
    const undo = screen.getByTestId('studio-undo');
    expect(undo.closest('[data-testid="studio-op"]')?.getAttribute('data-op')).toBe('2');
    fireEvent.click(undo);
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(JSON.parse(posts(fn)[0][1].body as string)).toEqual({ action: 'undo' });
    expect((posts(fn)[0][1].headers as Record<string, string>)['x-voice-gate']).toBe('tok');
  });

  it('a second click on Undo while the first runs sends nothing (it would undo another change)', async () => {
    const ops: StudioBoard['ops'] = [2, 1].map((id) => ({ id, kind: 'show', line: `Change ${id}`, turn: 1, by: 'assistant', at: 'x', undone: false }));
    const fn = stubFetch({ threads: [thread()], board: board([card()], ops) });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const undo = (await screen.findByTestId('studio-undo')) as HTMLButtonElement;
    fireEvent.click(undo);
    fireEvent.click(undo);
    await waitFor(() => expect(undo.disabled).toBe(false));
    expect(posts(fn)).toHaveLength(1);
  });

  it('the thread menu closes on Escape, with the focus back on its button, and on a press outside', async () => {
    stubFetch({ threads: [thread()] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    const trigger = await screen.findByTestId('studio-thread-menu');
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('a breached thread shows the reason and "Clear and continue"; a closed one has no composer', async () => {
    const fn = stubFetch({ threads: [thread({ state: 'breached', reason: 'main checkout changed' }), thread({ slug: 'old', title: 'Old', state: 'closed' })] });
    render(<StudioView t={LIGHT} gameId="gtai" />);
    expect((await screen.findByTestId('studio-breached')).textContent).toContain('main checkout changed');
    const clear = screen.getByTestId('studio-clear-breach') as HTMLButtonElement;
    await waitFor(() => expect(clear.disabled).toBe(false));
    fireEvent.click(clear);
    await waitFor(() => expect(posts(fn)).toHaveLength(1));
    expect(JSON.parse(posts(fn)[0][1].body as string)).toEqual({ action: 'clear-breach' });
    fireEvent.click(screen.getAllByTestId('studio-thread')[1]);
    await screen.findByTestId('studio-closed');
    expect(screen.queryByTestId('studio-composer')).toBeNull();
  });
});

describe('StudioBoardView', () => {
  it('contains a card that throws while rendering and keeps the rest of the board', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = card({ id: 'bad', view: 'navigate', params: null as never, title: 'Open in PoF', order: 0 });
    render(<StudioBoardView t={LIGHT} gameId="gtai" slug="boss" board={board([broken, card({ id: 'ok', order: 1 })])}
      gate={{ token: 'tok', error: null }} controlsOff={null} wide control={() => Promise.resolve({ ok: true, data: {} })} />);
    expect(screen.getAllByTestId('studio-card')).toHaveLength(2);
    expect(screen.getByTestId('studio-card-crash').closest('[data-card]')?.getAttribute('data-card')).toBe('bad');
    expect(screen.getByTestId('studio-sim-unwired')).toBeTruthy();
    vi.restoreAllMocks();
  });
});
