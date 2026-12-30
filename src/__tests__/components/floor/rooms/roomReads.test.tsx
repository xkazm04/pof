/** A room that cannot be read is not an empty room, and a failed check never takes away what is on the page. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

const no = async () => ({ ok: false as const, error: 'the server answered 500' });
const page = (source: FloorSource, room = 'characters') => <RoomPage source={source} gameId="rtai" room={room} onOpen={vi.fn()} onBack={vi.fn()} onRoom={vi.fn()} theme={null} />;
const rows = (c: HTMLElement) => c.querySelectorAll('[data-role="l1-table-row"]').length;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe('a room whose read fails', () => {
  it('says so with a way to try again, and offers no request to fill it', async () => {
    let broken = true;
    const { container: c } = render(page({ ...fixtureSource, l1: (g, r) => (broken && r === 'characters' ? no() : fixtureSource.l1(g, r)) }));
    await waitFor(() => expect(c.querySelector('[role="alert"], [data-testid="room-empty"]')).not.toBeNull());
    expect(c.querySelector('[data-testid="room-empty"]')).toBeNull();
    expect(c.querySelector('[role="alert"]')?.textContent).toContain('the server answered 500');
    // The plan was read: the rail still leads to the wing's other rooms.
    expect(c.querySelectorAll('[data-role="l1-rail"] nav button').length).toBeGreaterThan(1);
    broken = false;
    fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Try again') as HTMLElement);
    await waitFor(() => expect(rows(c)).toBe(8));
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps its rows, its links and its rail when a later check fails', async () => {
    const { container: c, rerender } = render(page({ ...fixtureSource }));
    await waitFor(() => expect(rows(c)).toBe(8));
    const links = c.querySelectorAll('a[data-role="l1-table-row"]').length;
    expect(links).toBeGreaterThan(0);
    rerender(page({ ...fixtureSource, l0: no, l1: no, l2Index: no, theme: no }));
    await settle();
    expect(rows(c)).toBe(8);
    expect(c.querySelectorAll('a[data-role="l1-table-row"]')).toHaveLength(links);
    expect(c.querySelectorAll('[data-role="l1-rail"] nav button').length).toBeGreaterThan(1);
  });

  it.each(['absent collection', 'empty collection', 'rejected read'])('offers a retry after an empty room refresh fails (%s)', async (scenario) => {
    const result = await fixtureSource.l1('rtai', 'characters');
    if (!result.ok || !result.data) throw new Error('Expected the character fixture');
    const collection = scenario === 'empty collection'
      ? { ...result.data, rows: [], facts: [], lists: [], cards: [] }
      : null;
    const { container: c, rerender } = render(page({ ...fixtureSource, l1: async () => ({ ok: true, data: collection }) }));
    await screen.findByTestId('room-empty');
    expect(screen.queryByRole('alert')).toBeNull();

    let broken = true;
    rerender(page({ ...fixtureSource, l1: async (game, room) => {
      if (!broken) return fixtureSource.l1(game, room);
      if (scenario === 'rejected read') throw new Error('the server answered 500');
      return no();
    } }));
    expect((await screen.findByRole('alert')).textContent).toContain('the server answered 500');
    expect(screen.queryByTestId('room-empty')).toBeNull();

    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rows(c)).toBe(result.data?.rows.length));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('an address that names no room of the game', () => {
  it('says there is no such room and asks for nothing', async () => {
    const { container: c } = render(page(fixtureSource, 'weapnos'));
    await waitFor(() => expect(c.querySelector('[data-testid="room-empty"]')).not.toBeNull());
    expect(c.querySelector('[data-testid="room-empty"]')?.textContent).toContain('This game has no room with this name');
    expect(c.querySelector('[data-role="copy-agent-request"]')).toBeNull();
  });
});

describe('the request for the agent when the browser refuses the copy', () => {
  it('stands on the page to be copied by hand', async () => {
    const { container: c } = render(page(fixtureSource, 'controls'));
    await waitFor(() => expect(c.querySelector('[data-role="copy-agent-request"]')).not.toBeNull());
    expect(c.querySelector('textarea')).toBeNull();
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText: () => Promise.reject(new Error('denied')) } });
    fireEvent.click(c.querySelector('[data-role="copy-agent-request"]') as HTMLElement);
    await waitFor(() => expect(c.querySelector('textarea')).not.toBeNull());
    expect(c.querySelector('textarea')?.value).toContain('for the game "rtai", fill the room');
    vi.unstubAllGlobals();
  });
});

describe('a room that cannot be drawn', () => {
  it('says so inside its own frame: the rail stays, and another room opens', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken: FloorSource = { ...fixtureSource, l1: async (g, r) => {
      const got = await fixtureSource.l1(g, r);
      return r === 'characters' && got.ok && got.data ? { ok: true, data: { ...got.data, rows: got.data.rows.map((x) => ({ ...x, coverage: null as never })) } } : got;
    } };
    const { container: c, rerender } = render(page(broken));
    await waitFor(() => expect(c.querySelector('[role="alert"]')).not.toBeNull());
    expect(c.querySelectorAll('[data-role="l1-rail"] nav button').length).toBeGreaterThan(1);
    rerender(page(broken, 'enemies'));
    await waitFor(() => expect(rows(c)).toBeGreaterThan(0));
    expect(c.querySelector('[role="alert"]')).toBeNull();
    quiet.mockRestore();
  });
});
