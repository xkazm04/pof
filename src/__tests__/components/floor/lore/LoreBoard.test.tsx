import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import LoreBoard from '@/components/floor/lore/LoreBoard';
import { buildBoard, lifeline } from '@/components/floor/lore/model';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { Lore } from '@pof-std/contracts';

afterEach(cleanup);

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
    expect(container.textContent).toContain(`1 / ${holes.length}`);
    expect(document.activeElement).toBe(holes[0]);
    await key('n');
    expect(container.textContent).toContain(`2 / ${holes.length}`);
    await key('N', { shiftKey: true });
    expect(container.textContent).toContain(`1 / ${holes.length}`);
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

  it('a row opens its existing L2 page (L2 button, O, double-click); a row without one offers none', async () => {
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
    expect(container.querySelector('[data-empty]')?.textContent).toContain('No agent has written');
    expect(container.querySelector('[data-role="lore-gauges"]')).toBeNull();
  });
});
