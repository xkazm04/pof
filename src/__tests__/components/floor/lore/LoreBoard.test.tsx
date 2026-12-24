import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import LoreBoard from '@/components/floor/lore/LoreBoard';
import { buildBoard, lifeline } from '@/lib/floor/lore/model';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { recordSteps } from '@/components/floor/lore/steps';
import { forgetViews } from '@/components/floor/lore/session';
import { floorFixture } from '@/lib/floor/fixtures';
import type { Lore } from '@pof-std/contracts';

afterEach(() => { cleanup(); forgetViews(); });

const base = (): Lore => structuredClone(floorFixture('rtai').lore as Lore);
const withLore = (lore: Lore | null): FloorSource => ({ ...fixtureSource, lore: () => Promise.resolve({ ok: true, data: lore }) });

/** The fixture with an ink line inside the timeline: event #6 is the last written scene, #8 only an outline. */
function inked(): Lore {
  const L = base();
  L.timeline = L.timeline.map((t) => (t.order === 6 ? { ...t, state: 'written' } : t.order === 8 ? { ...t, state: 'outlined' } : t.order === 7 ? { ...t, state: 'missing' } : t));
  return L;
}

async function mount(source: FloorSource = fixtureSource, props: Partial<Parameters<typeof LoreBoard>[0]> = {}) {
  const onOpen = vi.fn();
  const r = render(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={onOpen} {...props} />);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return { ...r, onOpen };
}
const key = (k: string, mods: KeyboardEventInit = {}) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true, ...mods })); });
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-role="lore-lifeline-row"]')];

describe('LoreBoard (the Stripboard)', () => {
  it('draws one row per character, place, thread and faction, a strip per event and the hole reader', async () => {
    const { container } = await mount();
    const L = base();
    expect(rows(container).length).toBe(L.characters.length + L.places.length + L.threads.length + L.factions.length);
    expect(container.querySelectorAll('[data-role="lore-story-strip"]').length).toBe(L.timeline.length);
    const reader = container.querySelector('[data-role="lore-hole-reader"]');
    expect(reader?.querySelectorAll('[data-hole-id]').length).toBe(L.gaps.length);
    expect(container.querySelector('[data-role="lore-gauges"]')).not.toBeNull();
  });

  it('gauges count unknown apart: never inside the missing figure', async () => {
    const { container } = await mount();
    const b = buildBoard(base());
    const cast = container.querySelector('[data-gauge="cast"]');
    const text = cast?.textContent ?? '';
    expect(text).toContain(`${b.tally.cast.missing} missing`);
    expect(text).toContain(`${b.tally.cast.unknown} unknown`);
    expect(b.tally.cast.unknown).toBeGreaterThan(0);
    expect(cast?.querySelector('[data-unknown]')?.getAttribute('data-unknown')).toBe(String(b.tally.cast.unknown));
    // the facet cells: unknown has its own drawing, and only missing cells are holes
    const unknownCells = container.querySelectorAll('[data-role="lore-facet-cell"][aria-label$="unknown"]');
    expect(unknownCells.length).toBeGreaterThan(0);
    unknownCells.forEach((c) => expect(c.hasAttribute('data-hole')).toBe(false));
  });

  it('a lifeline is solid up to the last written scene and dashed after it', () => {
    const b = buildBoard(inked());
    expect(b.ev[b.ink].order).toBe(6);
    const rivet = b.byKey.get('cast:rivet');
    expect(rivet).toBeDefined();
    const life = rivet ? lifeline(b, rivet) : {};
    expect(life.solid).toBeDefined();
    expect(life.dashed).toBeDefined();
    if (life.solid && life.dashed) expect(life.solid[0] + life.solid[1]).toBeCloseTo(life.dashed[0], 5);
  });

  it('renders both lifeline parts on the board', async () => {
    const { container } = await mount(withLore(inked()));
    expect(container.querySelector('[data-role="lore-lifeline"][data-life="solid"]')).not.toBeNull();
    expect(container.querySelector('[data-role="lore-lifeline"][data-life="dashed"]')).not.toBeNull();
  });

  it('N steps through the measured holes and selects each one', async () => {
    const { container } = await mount(withLore(inked()));
    const holes = container.querySelectorAll('[data-hole]');
    expect(holes.length).toBeGreaterThanOrEqual(2);
    await key('n');
    expect(container.textContent).toContain(`1 of ${holes.length}`);
    expect(document.activeElement).toBe(holes[0]);
    await key('n');
    expect(container.textContent).toContain(`2 of ${holes.length}`);
    await key('N', { shiftKey: true });
    expect(container.textContent).toContain(`1 of ${holes.length}`);
  });

  it('Esc clears the search, then the selection, then the filters, then calls onBack', async () => {
    const onBack = vi.fn();
    const { container } = await mount(fixtureSource, { onBack });
    fireEvent.click(container.querySelector('[data-show="missing"]') as Element);
    const name = container.querySelector<HTMLElement>('[data-r] [data-z="n"]');
    fireEvent.click(name as Element);
    expect(container.querySelector('[data-role="lore-hole-reader"] h2')?.textContent).not.toContain('Holes');
    await key('Escape');
    expect(container.querySelector('[data-role="lore-hole-reader"] h2')?.textContent).toContain('Holes');
    expect(container.querySelector('[data-show="missing"]')?.getAttribute('aria-pressed')).toBe('true');
    await key('Escape');
    expect(container.querySelector('[data-show="all"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(onBack).not.toHaveBeenCalled();
    await key('Escape');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('a row opens its existing L2 page (L2 button, O, double-click); a row without one opens its full record', async () => {
    const { container, onOpen } = await mount();
    const rivet = container.querySelector<HTMLElement>('[data-key="cast:rivet"] [data-z="n"]');
    fireEvent.click(rivet as Element);
    const l2 = container.querySelector<HTMLElement>('[data-l2]');
    expect(l2?.getAttribute('data-l2')).toBe('characters|character|rivet');
    fireEvent.click(l2 as Element);
    expect(onOpen).toHaveBeenLastCalledWith('characters', 'character', 'rivet');
    await key('o');
    expect(onOpen).toHaveBeenCalledTimes(2);
    fireEvent.doubleClick(rivet as Element);
    expect(onOpen).toHaveBeenCalledTimes(3);
    fireEvent.click(container.querySelector('[data-key="cast:krump"] [data-z="n"]') as Element);
    expect(container.querySelector('[data-l2]')).toBeNull();
    await key('o');
    expect(container.querySelector('[data-role="lore-record"]')?.getAttribute('data-key')).toBe('cast:krump');
    await key('Escape');
    expect(container.querySelector('[data-role="lore-record"]')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('[data-key="cast:krump"] [data-z="n"]'));
  });

  it('show filters keep only rows with a missing facet; unknown has its own filter', async () => {
    const { container } = await mount();
    const b = buildBoard(base());
    fireEvent.click(container.querySelector('[data-show="missing"]') as Element);
    expect(rows(container).length).toBe(b.rows.filter((r) => r.states.includes('missing')).length);
    fireEvent.click(container.querySelector('[data-show="unknown"]') as Element);
    expect(rows(container).length).toBe(b.rows.filter((r) => r.states.includes('unknown')).length);
  });

  it('a facet heading sorts its section holes first, and again restores story order', async () => {
    const { container } = await mount();
    const head = container.querySelector<HTMLElement>('[data-sort="places|events"]');
    const order = () => rows(container).filter((r) => r.dataset.key?.startsWith('place:')).map((r) => r.dataset.key);
    const before = order();
    fireEvent.click(head as Element);
    expect(head?.getAttribute('aria-pressed')).toBe('true');
    expect(order()[0]).toBe('place:districts-3');
    fireEvent.click(head as Element);
    expect(order()).toEqual(before);
  });

  it('mirrors a controlled selection: event addressed by id', async () => {
    const onSelect = vi.fn();
    const { container } = await mount(fixtureSource, { onSelect, selection: { kind: 'event', key: 'pro-voices' } });
    expect(container.querySelector('[data-role="lore-hole-reader"] h2')?.textContent).toBe(base().timeline.find((t) => t.id === 'pro-voices')?.label);
    fireEvent.click(container.querySelector('[data-clear]') as Element);
    expect(onSelect).toHaveBeenLastCalledWith(null);
    // controlled: the board keeps showing what the URL says until the parent passes a new selection
    expect(container.querySelector('[data-role="lore-hole-reader"] [data-clear]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-r] [data-z="n"]') as Element);
    expect(onSelect).toHaveBeenLastCalledWith({ kind: 'cast', key: 'rivet' });
  });

  it('a game with no lore shows an honest empty state, no row and no count', async () => {
    const { container } = await mount(withLore(null));
    expect(rows(container).length).toBe(0);
    expect(container.querySelector('[data-empty]')?.textContent).toContain('No agent has read this game');
    expect(container.querySelector('[data-role="lore-gauges"]')).toBeNull();
  });

  it('says it is reading while the document is on its way, never an empty room', async () => {
    const { container } = await mount({ ...fixtureSource, lore: () => new Promise(() => {}) });
    expect(container.querySelector('[data-testid="floor-lore"]')?.getAttribute('aria-busy')).toBe('true');
    expect(container.textContent).toContain('Reading the lore');
    expect(container.querySelector('[data-empty]')).toBeNull();
  });

  it('a failed read says why and reads again on request', async () => {
    const lore = vi.fn<FloorSource['lore']>().mockResolvedValueOnce({ ok: false, error: 'the store is locked' }).mockResolvedValue({ ok: true, data: base() });
    const { container, getByText } = await mount({ ...fixtureSource, lore });
    expect(container.textContent).toContain('the store is locked');
    // an unreadable store is not an unwritten story
    expect(container.textContent).not.toContain('No agent has read this game');
    fireEvent.click(getByText('Try again'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(lore).toHaveBeenCalledTimes(2);
    expect(rows(container).length).toBeGreaterThan(0);
  });

  it('keeps search and filters for the session when the room mounts again', async () => {
    const first = await mount();
    fireEvent.click(first.container.querySelector('[data-show="missing"]') as Element);
    const n = rows(first.container).length;
    first.unmount();
    const again = await mount();
    expect(again.container.querySelector('[data-show="missing"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(rows(again.container).length).toBe(n);
  });

  it('coming back to a selected row puts the focus on it; a first visit to the same address does not take it', async () => {
    const at = { selection: { kind: 'cast', key: 'krump' } as const, onSelect: vi.fn() };
    const first = await mount(fixtureSource, at);
    expect(document.activeElement).toBe(document.body);
    expect(first.container.querySelector('[data-board] [tabindex="0"]')?.closest('[data-r]')?.getAttribute('data-key')).toBe('cast:krump');
    first.unmount();
    const again = await mount(fixtureSource, at);
    expect(document.activeElement).toBe(again.container.querySelector('[data-key="cast:krump"] [data-z="n"]'));
  });

  it('the button of an act or an event names the page it opens', async () => {
    const act1 = base().timeline.find((t) => t.act !== 'before')?.act ?? '';
    const l2Index: FloorSource['l2Index'] = async () => ({ ok: true, data: { acts: { [`act:${act1}`]: [{ kind: 'questmap', key: `act:${act1}` }] } } });
    const { container } = await mount({ ...fixtureSource, l2Index }, { selection: { kind: 'act', key: act1 } });
    expect(container.querySelector('[data-l2]')?.textContent).toContain('Open the story map');
    expect(container.textContent).not.toContain('Quest map');
  });

  it('left and right stop only where the row sits in an event; blank events draw no element', async () => {
    const { container } = await mount();
    const b = buildBoard(base());
    const rivet = b.byKey.get('cast:rivet');
    const row = container.querySelector<HTMLElement>('[data-key="cast:rivet"]');
    expect(row?.querySelectorAll('[data-z="e"]').length).toBe(rivet?.ev.length);
    row?.querySelector<HTMLElement>('[data-z="n"]')?.focus();
    await key('End');
    expect(document.activeElement).toBe([...(row?.querySelectorAll('[data-z]') ?? [])].at(-1));
    await key('Home');
    expect(document.activeElement).toBe(row?.querySelector('[data-z="n"]'));
  });

  it('a record address draws the full record over an inert board, and Esc goes back', async () => {
    const onBack = vi.fn(), onSelect = vi.fn();
    const id = base().threads[0].id;
    const { container } = await mount(fixtureSource, { onBack, onSelect, selection: { kind: 'thread', key: `${id}/record` } });
    const rec = container.querySelector('[data-role="lore-record"]');
    expect(rec?.querySelector('h1')?.textContent).toBe(base().threads[0].label);
    expect(rec?.textContent).toContain('What the documents say');
    expect(container.querySelector('[inert]')?.contains(container.querySelector('[data-board]'))).toBe(true);
    await key('Escape');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('a search that reaches nothing says so once and offers the way out', async () => {
    const { container, getByText } = await mount();
    fireEvent.change(container.querySelector('input[type="search"]') as Element, { target: { value: 'zzz' } });
    expect(container.querySelector('[data-role="lore-no-match"]')?.textContent).toContain('zzz');
    expect(container.querySelectorAll('[data-sec]').length).toBe(0);
    fireEvent.click(getByText('Show everything'));
    expect(container.querySelector('[data-role="lore-no-match"]')).toBeNull();
    expect(rows(container).length).toBe(buildBoard(base()).rows.length);
  });

  it('paints on its first render from what the session holds, with no loading state', () => {
    const lore = base();
    const peek = { l0: () => undefined, l1: () => undefined, l2Index: () => undefined, l2: () => undefined, lore: () => lore, story: () => undefined, combat: () => undefined, hall: () => undefined, theme: () => undefined, directory: () => undefined };
    const { container } = render(<LoreBoard source={{ ...fixtureSource, lore: () => new Promise(() => {}), peek }} gameId="rtai" room="codex" onOpen={vi.fn()} />);
    expect(rows(container).length).toBe(buildBoard(lore).rows.length);
    expect(container.textContent).not.toContain('Reading the lore');
  });

  it('a new source reads again behind the same board: no loading, filters kept, the change drawn, a failed check ignored', async () => {
    const changed = base();
    changed.characters[0].name = 'Rivet the Second';
    let answer: (r: { ok: true; data: Lore }) => void = () => {};
    const slow: FloorSource = { ...fixtureSource, lore: () => new Promise((res) => { answer = res; }) };
    const { container, rerender } = await mount();
    const board = container.querySelector('[data-board]');
    fireEvent.click(container.querySelector('[data-show="holes"]') as Element);
    const show = (source: FloorSource) => rerender(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={vi.fn()} />);
    const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
    show(slow);
    expect(container.querySelector('[data-board]')).toBe(board);
    await act(async () => { answer({ ok: true, data: changed }); await Promise.resolve(); });
    expect(container.querySelector('[data-board]')).toBe(board);
    expect(container.querySelector('[data-show="holes"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(container.querySelector('[data-show="all"]') as Element);
    expect(container.querySelector('[data-key="cast:rivet"]')?.textContent).toContain('Rivet the Second');
    show({ ...fixtureSource, lore: () => Promise.resolve({ ok: false, error: 'offline' }) });
    await settle();
    expect(container.querySelector('[data-board]')).toBe(board);
    expect(container.textContent).not.toContain('offline');
  });

  it('every row of the grid holds cells only: no bare button is a child of a row or of the grid', async () => {
    const CELL = ['gridcell', 'rowheader', 'columnheader'];
    const check = (grid: Element) => grid.querySelectorAll('button').forEach((x) => {
      const cell = x.closest('[role="gridcell"],[role="rowheader"],[role="columnheader"]');
      expect(CELL).toContain(cell?.getAttribute('role'));
      expect(cell?.closest('[role="row"]')?.closest('[role="grid"]')).toBe(grid);
    });
    const { container } = await mount();
    check(container.querySelector('[role="grid"]') as Element);
    expect(container.querySelector('aside')).toBeNull();
    fireEvent.doubleClick(container.querySelector('[data-key="cast:krump"] [data-z="n"]') as Element);
    const slice = container.querySelector('[data-role="lore-record"] [role="grid"]');
    check(slice as Element);
    // the arrows walk the slice from its one tab stop
    expect(slice?.querySelectorAll('[tabindex="0"]').length).toBe(1);
    await key('ArrowDown');
    expect(document.activeElement).toBe(slice?.querySelector('[data-z="n"]'));
    await key('ArrowRight');
    expect(document.activeElement?.getAttribute('data-z')).toBe('f');
  });

  it('names what each figure counts: cells, events, rows', async () => {
    const { container } = await mount(withLore(inked()));
    expect(container.querySelector('[data-gauge="cast"]')?.textContent).toContain('Details');
    expect(container.querySelector('[data-gauge="timeline"]')?.textContent).toContain('Events');
    expect(container.querySelector('[data-show="all"]')?.textContent).toMatch(/\d+ rows/);
    expect(container.querySelector('[data-next]')?.textContent).toMatch(/1 event/);
    expect(container.querySelector('[data-act]')?.textContent).toMatch(/\d+\/\d+ written/);
  });

  it('the read-out names a column in full on hover and on focus', async () => {
    const { container } = await mount();
    const head = container.querySelector<HTMLElement>('[data-col="cast|backstory"]'), line = () => container.querySelector('[data-role="lore-readout"]')?.textContent;
    fireEvent.pointerMove(head as Element);
    expect(line()).toMatch(/Cast \u00B7 Backstory: \d+ written/);
    fireEvent.pointerLeave(container.querySelector('[data-board]') as Element);
    expect(line()).not.toContain('Backstory');
    await act(() => { head?.querySelector('button')?.focus(); });
    expect(line()).toContain('Backstory');
  });

  it('[ and ] step through the records of a kind, replacing the address', async () => {
    const L = base(), onSelect = vi.fn();
    const at = recordSteps(L, 'faction', L.factions[0].id);
    await mount(fixtureSource, { selection: { kind: 'faction', key: `${L.factions[0].id}/record` }, onSelect, onBack: vi.fn() });
    await key('[');
    expect(onSelect).not.toHaveBeenCalled();
    await key(']');
    expect(onSelect).toHaveBeenCalledWith({ kind: 'faction', key: at?.next?.key });
  });
});
