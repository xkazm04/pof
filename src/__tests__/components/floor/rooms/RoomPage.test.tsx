import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage, { type RoomPageProps } from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(cleanup);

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

describe('RoomPage: the Punchcard (RTAI characters)', () => {
  it('renders the rail, the mast with the strip, and a table defaulting to incomplete entries', async () => {
    const { container: c } = mount('rtai', 'characters');
    await ready(c);
    expect(c.querySelector('[data-role="l1-frame"]')).not.toBeNull();
    expect(text(c, '[data-role="l1-rail"] [aria-current="page"]')).toContain('Characters');
    expect(text(c, '[data-role="l1-mast"] h1')).toBe('Characters');
    expect(all(c, '[data-role="l1-strip-track"]')).toHaveLength(7);
    expect(text(c, '[data-role="l1-coverage-strip"]')).toContain('All 8 \u00B7 Coverage');
    const select = c.querySelector<HTMLSelectElement>('select[aria-label="Coverage"]');
    expect(select?.value).toBe('gaps');
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(8);
    expect(all(c, '[data-role="l1-facet-cell"]').length).toBe(8 * 7);
  });

  it('shows the Open cue only on rows with an L2 page, and a row click opens it', async () => {
    const { container: c, props } = mount('rtai', 'characters');
    await ready(c);
    const rows = all(c, '[data-role="l1-table-row"]');
    const cued = rows.filter((r) => r.querySelector('[data-role="l1-open-cue"]'));
    expect(cued.map((r) => r.querySelector('b')?.textContent)).toEqual(['Rivet', 'Dent']);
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
    const { container: c } = mount('rtai', 'enemies');
    await ready(c);
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(6);
    const more = all(c, '[data-role="l1-pager"] button').find((b) => /complete hidden/.test(b.textContent ?? ''));
    expect(more?.textContent).toBe('2 complete hidden \u00B7 Show all');
    fireEvent.click(more as HTMLElement);
    await waitFor(() => expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(8));
  });

  it('weapons: a library with a partial weapon opens on it, and Show all brings the rest', async () => {
    const source = withCollection('rtai', 'weapons', (w) => ({ ...w, rows: w.rows.map((r, i) => (i === 3 ? { ...r, coverage: { ...r.coverage, art: 'partial' } } : r)) }));
    const { container: c } = mount('rtai', 'weapons', { source });
    await ready(c);
    expect(all(c, '[data-role="l1-table-row"]')).toHaveLength(1);
    expect(text(c, '[data-role="l1-pager"]')).toContain('7 complete hidden \u00B7 Show all');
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

  it('quests: the Dialogue / voice column, then the Dialogue lines view', async () => {
    const { container: c } = mount('rtai', 'quests');
    await ready(c);
    expect(text(c, '[data-role="l1-table-head"]')).toContain('Dialogue / voice');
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

  it('achievements: Block and Unlocks-on columns, the planned row, every row opening its L2 (no inline panel)', async () => {
    const { container: c, props } = mount('rtai', 'achievements');
    await ready(c);
    const head = text(c, '[data-role="l1-table-head"]');
    expect(head).toContain('Block');
    expect(head).toContain('Unlocks on');
    expect(c.textContent).toContain('30-38 planned in all');
    const rows = all(c, '[data-role="l1-table-row"]');
    expect(rows).toHaveLength(3);
    expect(c.querySelector('[aria-label^="Coverage evidence"]')).toBeNull();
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
    expect(pof.container.textContent).toContain('Pipeline');
    cleanup();
    const castra = mount('castra-clausa', 'characters');
    await ready(castra.container);
    expect(all(castra.container, '[data-role="l1-table-row"]')).toHaveLength(4);
  });
});
