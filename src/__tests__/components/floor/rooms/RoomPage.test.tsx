import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage, { type RoomPageProps } from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

function mount(gameId: string, room: string, extra: Partial<RoomPageProps> = {}) {
  const props: RoomPageProps = { source: fixtureSource, gameId, room, onOpen: vi.fn(), onBack: vi.fn(), onRoom: vi.fn(), theme: null, ...extra };
  return { ...render(<RoomPage {...props} />), props };
}
const ready = async (c: HTMLElement, sel = '[data-role="l1-mast"], [data-testid="room-empty"]') => {
  await waitFor(() => expect(c.querySelector(sel)).not.toBeNull());
  await act(async () => {});
};
const all = (c: HTMLElement, sel: string) => [...c.querySelectorAll<HTMLElement>(sel)];
const text = (c: HTMLElement, sel: string) => c.querySelector(sel)?.textContent ?? '';
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

/** A source that serves one changed collection over the fixture. */
function withCollection(gameId: 'rtai' | 'pof', node: string, change: (c: FloorL1) => FloorL1): FloorSource {
  return { ...fixtureSource, l1: async (g, room) => (g === gameId && room === node ? { ok: true, data: change(floorFixture(gameId).l1.find((c) => c.node === node) as FloorL1) } : fixtureSource.l1(g, room)) };
}

/** The same rows three times over: longer than one screen. */
const longer = (c: FloorL1): FloorL1 => ({ ...c, rows: [0, 1, 2].flatMap((n) => c.rows.map((r) => ({ ...r, id: `${r.id}-${n}` }))) });

describe('RoomPage: the Punchcard (RTAI characters)', () => {
  it('renders the rail, the mast with the strip, and a table of every measured column', async () => {
    const { container: c } = mount('rtai', 'characters');
    await ready(c);
    expect(c.querySelector('[data-role="l1-frame"]')).not.toBeNull();
    expect(text(c, '[data-role="l1-rail"] [aria-current="page"]')).toContain('Characters');
    expect(text(c, '[data-role="l1-mast"] h1')).toBe('Characters');
    // Moveset and AI are measured by nothing: named once in the mast, never drawn as a wall of question marks.
    expect(all(c, '[data-role="l1-strip-track"]')).toHaveLength(5);
    expect(text(c, '[data-role="l1-coverage-strip"]')).toContain('Not measured yet: Moveset, AI');
    expect(text(c, '[data-role="l1-next-gap"]')).toContain('Next gap');
    // All eight are incomplete, so the coverage choice would hide nothing and is not offered.
    expect(c.querySelector('[data-role="l1-show"]')).toBeNull();
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(8);
    expect(all(c, '[data-role="l1-facet-cell"]').length).toBe(8 * 5);
  });

  it('a row with a record page is a link to it with the one cue; a row without one unfolds in place', async () => {
    const { container: c, props } = mount('rtai', 'characters');
    await ready(c);
    const rows = all(c, '[data-role="l1-table-row"]');
    const cued = rows.filter((r) => r.querySelector('[data-role="l1-open-cue"]'));
    expect(cued.map((r) => r.querySelector('b')?.textContent)).toEqual(['Rivet', 'Dent']);
    expect(cued[0].getAttribute('href')).toBe('/layout?v=cockpit&g=rtai&at=characters/character:rivet');
    fireEvent.click(cued[0], { ctrlKey: true });
    expect(props.onOpen).not.toHaveBeenCalled();
    fireEvent.click(cued[0]);
    expect(props.onOpen).toHaveBeenCalledWith('characters', 'character', 'rivet');
    const plain = rows.find((r) => !r.querySelector('[data-role="l1-open-cue"]'));
    fireEvent.click(plain as HTMLElement);
    expect(plain?.getAttribute('aria-expanded')).toBe('true');
  });

  it('searches the room (F focuses the search; Esc clears it, then goes back)', async () => {
    const { container: c, props } = mount('rtai', 'characters');
    await ready(c);
    key('f');
    const input = c.querySelector<HTMLInputElement>('[data-role="l1-search"]');
    expect(document.activeElement).toBe(input);
    fireEvent.change(input as HTMLInputElement, { target: { value: 'kerf' } });
    await waitFor(() => expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(1));
    key('Escape');
    await waitFor(() => expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(8));
    expect(props.onBack).not.toHaveBeenCalled();
    key('Escape');
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('answers its keys right after the shell opened it: the focus is on the box around the room', async () => {
    const props: RoomPageProps = { source: fixtureSource, gameId: 'rtai', room: 'characters', onOpen: vi.fn(), onBack: vi.fn(), onRoom: vi.fn(), theme: null };
    const { container: c, getByTestId } = render(<div tabIndex={-1} data-testid="layer"><RoomPage {...props} /></div>);
    await ready(c);
    getByTestId('layer').focus();
    key('ArrowDown');
    expect(document.activeElement?.getAttribute('data-pick')).toBe('0');
    getByTestId('layer').focus();
    key('f');
    expect(document.activeElement).toBe(c.querySelector('[data-role="l1-search"]'));
  });

  it('[ and ] step through the wing in plan order', async () => {
    const { container: c, props } = mount('rtai', 'characters');
    await ready(c);
    const order = all(c, '[data-role="l1-rail"] nav button').map((b) => b.textContent ?? '');
    const at = order.findIndex((t) => t.startsWith('Characters'));
    key(']');
    expect(props.onRoom).toHaveBeenCalledTimes(1);
    const to = vi.mocked(props.onRoom)?.mock.calls[0][0];
    expect(order[(at + 1) % order.length].toLowerCase()).toContain(String(to).split('-')[0]);
  });

  it('says "N complete hidden · Show all" when the Incomplete default hides finished rows', async () => {
    // A long library hides what is finished; one that fits a screen keeps it and puts the gaps first.
    const small = mount('rtai', 'enemies');
    await ready(small.container);
    expect(all(small.container, '[data-role="l1-table-row"]')).toHaveLength(8);
    expect(small.container.querySelector<HTMLSelectElement>('select[aria-label="Sort entries"]')?.value).toBe('work');
    small.unmount();
    const { container: c } = mount('rtai', 'enemies', { source: withCollection('rtai', 'enemies', longer) });
    await ready(c);
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(18);
    const more = all(c, '[data-role="l1-pager"] button').find((b) => /complete hidden/.test(b.textContent ?? ''));
    expect(more?.textContent).toBe('6 complete hidden \u00B7 Show all');
    fireEvent.click(more as HTMLElement);
    await waitFor(() => expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(24));
  });

  it('weapons: a library with a partial weapon opens on it, and Show all brings the rest', async () => {
    const source = withCollection('rtai', 'weapons', (w) => longer({ ...w, rows: w.rows.map((r, i) => (i === 3 ? { ...r, coverage: { ...r.coverage, art: 'partial' } } : r)) }));
    const { container: c } = mount('rtai', 'weapons', { source });
    await ready(c);
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(3);
    expect(text(c, '[data-role="l1-pager"]')).toContain('18 complete, 3 unknown hidden \u00B7 Show all');
  });
});

describe('RoomPage: the story group (RTAI)', () => {
  it('economy: the dense ledger, "Not stated" for unknown values, kind chips, each row opening its L2', async () => {
    const { container: c, props } = mount('rtai', 'economy');
    await ready(c);
    const rows = all(c, '[data-role="l1-dense-ledger-row"]');
    expect(rows).toHaveLength(13);
    expect(rows[3].textContent).toContain('1,500 per job (quest 1)');
    expect(rows[5].textContent).toContain('Not stated');
    expect(rows.every((r) => r.querySelector('[data-role="l1-open-cue"]'))).toBe(true);
    fireEvent.click(rows[3]);
    expect(props.onOpen).toHaveBeenCalledWith('economy', 'economy', 'eco-cash');
    const sinks = all(c, '[role="group"] button').find((b) => /Sinks/.test(b.textContent ?? ''));
    fireEvent.click(sinks as HTMLElement);
    expect(all(c, '[data-role="l1-dense-ledger-row"]')).toHaveLength(3);
    expect(text(c, '[data-role="l1-mast"]')).toContain('13 items');
  });

  it('quests: the Lines written column, then the Dialogue lines view', async () => {
    const { container: c } = mount('rtai', 'quests');
    await ready(c);
    expect(text(c, '[data-role="l1-table-head"]')).toContain('Lines written');
    expect(text(c, '[data-role="l1-mast"]')).toMatch(/1\s*quest.*6\s*beats.*8\s*lines/);
    const lines = all(c, 'button').find((b) => /Dialogue lines/.test(b.textContent ?? ''));
    fireEvent.click(lines as HTMLElement);
    await waitFor(() => expect(text(c, '[data-role="l1-table-head"]')).toContain('Recorded take'));
    expect(all(c, '[data-role="l1-table-row"]').length).toBe(8);
  });

  it('dialogue is not a room: it opens Quests on its lines view and leaves the rail', async () => {
    const { container: c } = mount('rtai', 'dialogue');
    await ready(c);
    expect(c.querySelector('[data-testid="floor-room"]')?.getAttribute('data-room')).toBe('quests');
    expect(text(c, '[data-role="l1-table-head"]')).toContain('Recorded take');
    expect(all(c, '[data-role="l1-rail"] nav button').some((b) => /Dialogue/.test(b.textContent ?? ''))).toBe(false);
  });

  it('achievements: three cards with their block and trigger, the planned note, each opening its L2', async () => {
    const { container: c, props } = mount('rtai', 'achievements');
    await ready(c);
    expect(text(c, '[data-role="l1-cards"]')).toContain('Block');
    expect(text(c, '[data-role="l1-cards"]')).toContain('Unlocks on');
    expect(c.textContent).toContain('30-38 planned in all');
    const rows = all(c, '[data-role="l1-card"]');
    expect(rows).toHaveLength(3);
    expect(c.querySelector('[data-role="l1-controls"]')).toBeNull();
    fireEvent.click(rows[0]);
    expect(props.onOpen).toHaveBeenCalledWith('achievements', 'achievement', 'ACH_CLOCKED_OUT');
  });
});

describe('RoomPage: info rooms, empty rooms, other games', () => {
  it('tech: facts and cards, the mast counts card states', async () => {
    const { container: c } = mount('rtai', 'tech');
    await ready(c);
    expect(c.textContent).toContain('Godot');
    expect(c.querySelector('[data-role="l1-coverage-strip"]')).toBeNull();
  });

  it('a room with no collection shows its honest state, never a table', async () => {
    const { container: c } = mount('rtai', 'controls');
    await ready(c);
    expect(c.querySelector('[data-testid="room-empty"]')?.textContent).toContain('Design decisions only');
    expect(c.querySelector('[data-role="l1-table-row"]')).toBeNull();
  });

  it('Pillars items and Castra characters render their Punchcards', async () => {
    const pof = mount('pof', 'items');
    await ready(pof.container);
    expect(all(pof.container, '[data-role="l1-table-row"]').length).toBeGreaterThan(0);
    expect(pof.container.textContent).toMatch(/\d+ steps/);
    cleanup();
    const castra = mount('castra-clausa', 'characters');
    await ready(castra.container);
    expect(all(castra.container, '[data-role="l1-card"]')).toHaveLength(4);
  });
});
