/** The story map as the owner meets it: maps with nothing written yet, reads that fail, and figures that add up. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { layout, questGraph, type QuestMapItem } from '@/components/floor/l2/questGraph';
import QuestMapNet from '@/components/floor/l2/QuestMapNet';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const beat = (id: string, more: Record<string, unknown> = {}) => ({ id, title: id, kind: 'beat' as const, state: 'done', ...more });
const story = (nodes: ReturnType<typeof beat>[], more: Partial<QuestMapItem> = {}): QuestMapItem => ({
  kind: 'questmap', l1: { node: 'acts', id: 'act:prologue' }, title: 'The map', nodes, edges: [], unlinked: nodes.map((n) => n.id), ...more,
});

async function mount(item: QuestMapItem, over: Partial<FloorSource> = {}, key = 'act:prologue') {
  const source: FloorSource = { ...fixtureSource, l2: async (g, kind, k) => (k === key ? { ok: true, data: { gameId: 'rtai', key, item } } : fixtureSource.l2(g, kind, k)), ...over };
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room="acts" kind="questmap" itemKey={key} onBack={vi.fn()} onOpen={vi.fn()} /></div>);
  for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); });
  return r.container;
}
const button = (c: ParentNode, name: string | RegExp) => [...c.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? ''))) as HTMLElement;

describe('a story map with no beats', () => {
  it('says that none is written instead of describing an empty list, and offers no search in it', async () => {
    const c = await mount(story([]));
    expect(c.querySelector('[data-role="l2-story-empty"]')?.textContent).toContain('No beats are written yet');
    expect(c.textContent).not.toContain('In the order the game');
    expect(c.querySelector('[aria-label="Progress of this act"]')).toBeNull();
  });
});

describe('Find a beat', () => {
  const field = () => document.querySelector('input[aria-label="Search beats"]') as HTMLInputElement;
  it('finds words in any order and ignores a space at the end', async () => {
    const c = await mount(story([beat('Yard arrival'), beat('Payphone rings')]));
    fireEvent.click(button(c, 'Find a beat'));
    fireEvent.change(field(), { target: { value: 'rings payphone ' } });
    expect(c.querySelector('dialog')?.textContent).toContain('Payphone rings');
    expect(c.querySelector('dialog')?.textContent).not.toContain('Yard arrival');
  });

  it('reads the other maps while it is open, and says which it could not read', async () => {
    let answer: (v: { ok: false; error: string }) => void = () => undefined;
    const late = new Promise<{ ok: false; error: string }>((r) => { answer = r; });
    const item = story([beat('Yard arrival')]);
    const index = { acts: { 'act:prologue': [{ kind: 'questmap', key: 'act:prologue' }], 'act:two': [{ kind: 'questmap', key: 'act:two' }] } };
    const c = await mount(item, { l2Index: async () => ({ ok: true, data: index }) as never, l2: async (_g, _k, k) => (k === 'act:prologue' ? { ok: true, data: { gameId: 'rtai', key: k, item } } : late) as never });
    fireEvent.click(button(c, 'Find a beat'));
    expect(c.querySelector('dialog')?.textContent).toContain('Reading the other story maps');
    await act(async () => { answer({ ok: false, error: 'offline' }); await late; });
    await vi.waitFor(() => expect(c.querySelector('dialog')?.textContent).toContain('1 story map could not be read'));
  });
});

describe('the voice lines of a beat', () => {
  it('says the lines could not be read when the read failed, never that no table holds them', async () => {
    const item = story([beat('a'), beat('b')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: [] });
    const c = await mount(item, { l1: async (g, node) => (node === 'dialogue' ? { ok: false, error: 'offline' } : fixtureSource.l1(g, node)) as never });
    expect(c.textContent).toContain('The voice lines could not be read just now');
  });
});

describe('the progress of an act', () => {
  it('counts every beat once, those that do not apply too', async () => {
    const c = await mount(story([beat('a'), beat('b', { state: 'n/a' }), beat('c', { state: 'todo' })]));
    const chips = [...c.querySelectorAll('[aria-label="Progress of this act"] button')].map((b) => Number.parseInt(b.textContent?.replace(/^\D+/, '') ?? '', 10));
    expect(chips.reduce((a, b) => a + b, 0)).toBe(3);
  });
});

describe('the chosen beat of an act', () => {
  it('shows the goal and the place it has although no scene is written', async () => {
    const c = await mount(story([beat('a', { zone: 'Dock 9', objective: { verb: 'reach', target: 'the office' } })]));
    expect(c.textContent).toContain('Reach: the office');
    expect(c.textContent).toContain('Dock 9');
    expect(c.textContent).toContain('Not recorded for this beat: what happens, dialogue');
  });
});

describe('the tabs of the story maps', () => {
  it('mark the open map as the current page, not as a pressed switch', async () => {
    const c = await mount(story([beat('a')], { acts: [{ key: 'act:prologue', title: 'Prologue', beats: 1, done: 1 }, { key: 'act:two', title: 'Two', beats: 2, done: 0 }] } as never));
    const tabs = [...c.querySelectorAll('nav[aria-label="Story maps"] button')];
    expect(tabs.map((t) => t.getAttribute('aria-current'))).toEqual(['page', null]);
    expect(tabs.some((t) => t.hasAttribute('aria-pressed'))).toBe(false);
  });
});

describe('the zoom of a route map', () => {
  it('switches off a button that can go no further', async () => {
    const c = await mount(story([beat('a'), beat('b')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: [] }));
    const zoom = (n: string) => c.querySelector(`[aria-label="Zoom ${n}"]`) as HTMLButtonElement;
    expect(zoom('out').disabled).toBe(true);
    for (let i = 0; i < 8; i++) fireEvent.click(zoom('in'));
    expect(zoom('in').disabled).toBe(true);
    expect(zoom('out').disabled).toBe(false);
  });
});

describe('the route map under the keyboard', () => {
  it('is a named group, and brings a stop into view when it is chosen from the panel', async () => {
    {
      const c = await mount(story([beat('a'), beat('b')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: [] }));
      expect(c.querySelector('[aria-label^="Quest graph"]')?.getAttribute('role')).toBe('group');
      const box = c.querySelector('[aria-label^="Quest graph"]') as HTMLElement, stop = c.querySelector('[data-role="l2-quest-station"][aria-label^="b"]') as HTMLElement;
      const rect = (left: number, right: number) => () => ({ left, right, top: 0, bottom: 50, width: right - left, height: 50, x: left, y: 0, toJSON: () => '' });
      box.getBoundingClientRect = rect(0, 300);
      stop.getBoundingClientRect = rect(400, 520);
      const scrollTo = vi.fn();
      box.scrollTo = scrollTo as never;
      fireEvent.click(button(c, /^Leads to/));
      expect(scrollTo).toHaveBeenCalledWith({ left: 220, top: 0 });
    }
  });
});

describe('About this quest', () => {
  it('has no heading over nothing when the record holds no more than its summary', async () => {
    const c = await mount(story([], { summary: 'Slay the lord.', sources: ['s'] }));
    fireEvent.click(button(c, 'About this act'));
    const dialog = c.querySelector('dialog') as HTMLElement;
    expect(dialog.textContent).toContain('Slay the lord.');
    expect(dialog.textContent).not.toContain('Story record');
  });
  it('keeps the heading over what else is recorded', async () => {
    const c = await mount(story([], { minutes: 12 } as never));
    fireEvent.click(button(c, 'About this act'));
    expect(c.querySelector('dialog')?.textContent).toContain('Story record');
  });
});

describe('one of a thing on a story map', () => {
  it('is counted in the singular', async () => {
    const c = await mount(story([beat('a'), beat('b'), beat('z')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: ['z'] }));
    expect(c.textContent).toContain('1 link,');
    expect(c.textContent).toContain('1 node');
    expect(c.textContent).not.toMatch(/\b1 (links|nodes|lines)\b/);
  });
});

describe('a stop on the route map', () => {
  it('says its voice lines to a screen reader too, not only on the drawing', () => {
    const item = story([beat('a'), beat('b')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: [] });
    const g = questGraph(item, [{ key: 'act:prologue', item }]);
    const { container } = render(<QuestMapNet item={item} g={g} lay={layout(g)} node="a" trace={false} zoom={1} stats={() => ({ n: 3, voiced: 1, unknown: 0, cast: 0, speakers: new Map() })} onPick={() => undefined} onZoom={() => undefined} />);
    expect(container.querySelector('[data-role="l2-quest-station"]')?.getAttribute('aria-label')).toContain('3 lines, 1 with a final voice');
  });
});

describe('the goal of a beat', () => {
  it('reads the same beside a map with links as beside a board, without the raw verb or a raw id', async () => {
    const goal = { objective: { verb: 'drive_to', target: 'the pier' } };
    const board = await mount(story([beat('a', goal)]));
    expect(board.textContent).toContain('Drive to: the pier');
    cleanup();
    const c = await mount(story([beat('a', { ...goal, giver: 'old_tom' }), beat('b')], { edges: [{ from: 'a', to: 'b', type: 'requires', source: 's' }], unlinked: [] }));
    expect(c.textContent).toContain('Drive to: the pier');
    expect(c.textContent).toContain('Given by Old tom.');
  });
});

describe('the keyboard on a route map', () => {
  it('takes one Tab to reach the stops and the arrows from stop to stop, as on every diagram', async () => {
    const link = (from: string, to: string) => ({ from, to, type: 'requires' as const, source: 's' });
    const c = await mount(story([beat('a'), beat('b'), beat('z')], { edges: [link('a', 'b'), link('b', 'z')], unlinked: [] }));
    const stops = [...c.querySelectorAll<HTMLElement>('[data-role="l2-quest-station"]')];
    expect(stops.filter((x) => x.tabIndex === 0).map((x) => x.getAttribute('aria-label')?.[0])).toEqual(['a']);
    const first = stops.find((x) => x.tabIndex === 0) as HTMLElement;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^b/);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^z/);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^b/);
    expect(stops.filter((x) => x.tabIndex === 0)).toHaveLength(1);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: '+' });
    expect((c.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('a story map whose connected records could not be listed', () => {
  it('says so once, beside its other failed reads', async () => {
    const c = await mount(story([beat('a')]), { directory: async () => ({ ok: false, error: 'offline' }) });
    expect(c.textContent?.split('could not be listed just now')).toHaveLength(2);
  });
});
