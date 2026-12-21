/** L1-TABLE: the list's address, its way back, column sorting, pictures, and the next gap. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';
import { compileSearch, indexRoom } from '@/components/floor/rooms/model/catalog';
import { attributeColumns, defaultMode, lineWithout, modesOf } from '@/components/floor/rooms/model/columns';
import { sentence } from '@/components/floor/rooms/model/text';
import { nextGap, tallies } from '@/components/floor/rooms/model/gap';
import { dropList, listOwner, readList, readPlace, withoutPlace, withPlace, writeList } from '@/components/floor/rooms/model/listUrl';
import { deriveView, initialView } from '@/components/floor/rooms/model/view';

const HOME = '/layout?v=cockpit&g=rtai&at=characters';
afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });
const coll = (node: string) => floorFixture('rtai').l1.find((c) => c.node === node) as FloorL1;
const all = (c: HTMLElement, sel: string) => [...c.querySelectorAll<HTMLElement>(sel)];
const names = (c: HTMLElement) => all(c, '[data-role="l1-table-row"] b').map((b) => b.textContent);

async function open(room: string, onOpen = vi.fn()) {
  const r = render(<RoomPage source={fixtureSource} gameId="rtai" room={room} onOpen={onOpen} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />);
  await waitFor(() => expect(r.container.querySelector('[data-role="l1-mast"]')).not.toBeNull());
  await act(async () => {});
  return { c: r.container, onOpen, unmount: r.unmount };
}

describe('the list in the address', () => {
  const idx = indexRoom(coll('characters'));
  const def = initialView(idx, 'library');

  it('writes only what differs, keeps every other parameter and a readable at, and reads back the same view', () => {
    const v = { ...def, q: 'a b', order: '-@art', page: 2, filter: { '@voice': 'missing', role: 'x:y' } };
    const s = writeList('?v=cockpit&g=rtai&at=characters/character:rivet&t=1', 'characters', v, def);
    expect(s).toContain('at=characters/character:rivet');
    expect(s).toContain('t=1');
    expect(readList(s, 'characters', def)).toEqual(v);
    expect(writeList(s, 'characters', def, def)).toBe('v=cockpit&g=rtai&at=characters/character:rivet&t=1');
    expect(dropList(s)).not.toContain('list=');
  });

  it("ignores another room's list and an unknown value", () => {
    expect(readList('?list=props&q=zzz', 'characters', def)).toEqual(def);
    expect(readList('?list=characters&show=nonsense&page=-4&as=x', 'characters', def)).toEqual(def);
    expect(listOwner('?list=props')).toBe('props');
  });

  it('keeps the opened row and the offset in the history entry only', () => {
    const st = withPlace({ floorDepth: 2 }, { node: 'characters', id: 'dent', top: 120 });
    expect(readPlace(st, 'characters')).toEqual({ node: 'characters', id: 'dent', top: 120 });
    expect(readPlace(st, 'props')).toBeNull();
    expect(withoutPlace(st)).toEqual({ floorDepth: 2 });
  });
});

describe('what a room opens as', () => {
  it('acts as headings while there are one or two, cards for a handful, else a table or pictures; a lone presentation needs no switch', () => {
    const acts = indexRoom(coll('acts'));
    expect(acts.acts.length).toBeLessThan(3);
    expect(defaultMode(acts)).toBe('entries');
    expect(modesOf(acts)).toContain('acts');
    expect(defaultMode(indexRoom(coll('achievements')))).toBe('cards');
    expect(modesOf(indexRoom(coll('characters')))).toContain('patterns');
  });

  it('names the measured column with the most rows not started as the next gap', () => {
    const idx = indexRoom(coll('characters'));
    const t = tallies(idx);
    const g = nextGap(idx, t);
    expect(g).not.toBeNull();
    if (!g) return;
    expect(g.count).toBe(Math.max(...t.map((x) => x[g.state])));
    expect(g.first.states[g.facet]).toBe(g.state);
  });

  it('a coverage sort puts gaps first, then done first, and never moves an unknown ahead', () => {
    const idx = indexRoom(coll('characters'));
    const i = idx.fs.findIndex((f) => f.key === 'voice');
    const states = (order: string) => deriveView(idx, { ...initialView(idx, 'library'), order }).visible.map((d) => d.states[i]);
    const up = states('@voice');
    expect(up.lastIndexOf('missing')).toBeLessThan(up.includes('done') ? up.indexOf('done') : Infinity);
    const down = states('-@voice');
    expect(down[0]).not.toBe('missing');
  });
});

describe('the list on the page', () => {
  it('opening a record leaves the list and the row in the entry Back returns to, and Back restores them', async () => {
    window.history.replaceState(null, '', HOME);
    const { c, onOpen, unmount } = await open('characters');
    fireEvent.change(c.querySelector('[data-role="l1-search"]') as HTMLInputElement, { target: { value: 'dent' } });
    await waitFor(() => expect(names(c)).toContain('Dent'));
    fireEvent.click(all(c, '[data-role="l1-table-row"]').find((r) => /Dent/.test(r.textContent ?? '')) as HTMLElement);
    expect(onOpen).toHaveBeenCalledWith('characters', 'character', 'dent');
    expect(window.location.search).toContain('q=dent');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search.replace('at=characters', 'at=characters/character:dent')}`);
    unmount();
    expect(window.location.search).toContain('q=dent');
    const back = await open('characters');
    expect(back.c.querySelector<HTMLInputElement>('[data-role="l1-search"]')?.value).toBe('dent');
    expect((document.activeElement as HTMLElement | null)?.textContent).toContain('Dent');
  });

  it('leaving for the plan takes the list out of the address', async () => {
    window.history.replaceState(null, '', `${HOME}&list=characters&q=dent`);
    const { unmount } = await open('characters');
    window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&list=characters&q=dent');
    unmount();
    expect(window.location.search).toBe('?v=cockpit&g=rtai');
  });

  it('a heading sorts, its funnel filters, and the next gap lists its rows', async () => {
    const { c } = await open('characters');
    const before = names(c);
    fireEvent.click(all(c, '[data-role="l1-table-head"] button').find((b) => /^Name\./.test(b.getAttribute('aria-label') ?? '')) as HTMLElement);
    expect(names(c)).toEqual([...before].sort((a, b) => String(a).localeCompare(String(b))));
    fireEvent.click(c.querySelector('[data-role="l1-next-gap"]') as HTMLElement);
    await waitFor(() => expect(all(c, '[data-role="l1-table-row"]').length).toBeLessThan(before.length));
    expect(all(c, 'button').some((b) => b.textContent === 'Reset')).toBe(true);
  });

  it('one row is the tab stop and the arrows move it', async () => {
    const { c } = await open('characters');
    const rows = all(c, '[data-role="l1-table-row"]');
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    act(() => rows[0].focus());
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(document.activeElement).toBe(rows[1]);
    expect(rows[1].tabIndex).toBe(0);
  });
});

describe('words a column already says', () => {
  const cols = [{ key: 'type', label: 'Type', width: 80, numeric: false }];
  it('leaves the line without them, and an identifier as it is written', () => {
    const row = { id: 'x', name: 'X', coverage: {}, type: 'Hub' };
    expect(lineWithout('Hub / hub', row, cols)).toBe('');
    expect(lineWithout('Hub \u00B7 a safe place', row, cols)).toBe('a safe place');
    expect(sentence('a fast jab')).toBe('A fast jab');
    expect(sentence('crowd_panic x2')).toBe('crowd_panic x2');
    expect(sentence('src/audio/synth.ts')).toBe('src/audio/synth.ts');
  });
});

describe('a record shown by a readable name', () => {
  it('is still found by its code, which is never a column', () => {
    const rows = [{ id: 'x-1', name: 'Item armour', code: 'ACP (prefix)', side: 'prefix', coverage: { art: 'missing' as const } }, { id: 'x-2', name: 'Dexterity', code: 'DEX (suffix)', side: 'suffix', coverage: { art: 'missing' as const } }];
    const idx = indexRoom({ gameId: 'pof', node: 'affixes', title: 'Affixes', source: 's', real: true, kindHint: 'table', rows, facets: [{ key: 'art', label: 'Art', source: 'real: s', measured: true }] });
    const hits = idx.entries.filter((d) => compileSearch('ACP', idx.fs)(d) > 0);
    expect(hits.map((d) => d.name)).toEqual(['Item armour']);
    expect(attributeColumns(idx).map((c) => c.key)).toEqual(['side']);
  });
});

describe('the keyboard in a freshly opened room', () => {
  it('the first arrow goes to the first row in sight, the next one moves on', async () => {
    const { c } = await open('characters');
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('data-pick')).toBe('0');
    fireEvent.keyDown(document.activeElement ?? c, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('data-pick')).toBe('1');
  });
  it('leaves the arrows alone while a button of the room has focus', async () => {
    const { c } = await open('characters');
    const b = all(c, '[data-role="l1-mast"] button')[0];
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(b);
  });
  it('the ledger\u2019s rows are links the arrows walk', async () => {
    const { c } = await open('economy');
    const rows = all(c, '[data-role="l1-dense-ledger-row"]');
    expect(rows.every((r) => (r.getAttribute('href') ?? '').includes('at=economy/'))).toBe(true);
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[0]);
  });
});
