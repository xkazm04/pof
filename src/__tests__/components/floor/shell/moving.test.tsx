/**
 * Moving around: a way back of the page's own never changes the game, a Find result is one step also into another
 * game, and an address that can not be read is said once. The real history is driven (jsdom's Back is asynchronous).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { chooseGame, openIn, useCurrentGame } from '@/components/floor/shell/currentGame';
import { backTarget, backsOntoRoom, navigate, navigateBack, navigateUp, parentOf } from '@/components/floor/shell/route';
import { rememberGame } from '@/components/floor/shell/paint';
import { decodeAt, type FloorAt } from '@/lib/floor/url';
import type { FindDoc } from '@/components/floor/find/findIndex';

const found = vi.hoisted(() => ({ next: null as null | { g: string; at: unknown } }));
vi.mock('@/components/floor/find/FindDialog', () => ({
  FindDialog: ({ onOpen }: { onOpen: (d: unknown) => void }) => <button type="button" onClick={() => onOpen(found.next)}>take result</button>,
}));
import FloorApp from '@/components/floor/FloorApp';

const q = () => new URLSearchParams(window.location.search);
const place = () => [q().get('g'), q().get('at')];
/** Runs `act_` and waits for the pop it causes. */
async function popped(act_: () => void): Promise<void> {
  const p = new Promise((r) => { window.addEventListener('popstate', r, { once: true }); });
  await act(async () => { act_(); await p; });
}
const room = (id: string): FloorAt => ({ layer: 'room', room: id });
const item = (r: string, key: string): FloorAt => ({ layer: 'item', room: r, kind: 'character', key });
const hall: FloorAt = { layer: 'hall' };

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run'); rememberGame('smoke-run'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

describe('a way back never changes the game', () => {
  it('Esc after a switch in the Hall leads to the plan of the game now open', () => {
    navigate(hall);
    chooseGame('blank-run');
    navigateUp({ layer: 'plan' });
    expect(place()).toEqual(['blank-run', null]);
  });

  it('the button that names a room does not pop into the other game\u2019s room', () => {
    navigate(room('props'));
    navigate(item('props', 'a'));
    chooseGame('blank-run');
    navigateUp(room('props'));
    expect(place()).toEqual(['blank-run', 'props']);
  });

  it('a switch made on the entry below, after Back, is seen from the entry above', async () => {
    navigate(hall);
    await popped(() => window.history.back());
    chooseGame('blank-run');
    await popped(() => window.history.forward());
    expect(q().get('g')).toBe('smoke-run');
    navigateUp({ layer: 'plan' });
    expect(place()).toEqual(['smoke-run', null]);
  });

  it('an entry without `g` belongs to whichever game is open, so it is popped onto', async () => {
    window.history.replaceState(null, '', '/');
    navigate(room('props'));
    chooseGame('blank-run');
    expect(backTarget()).toBe('');
    await popped(() => navigateUp({ layer: 'plan' }));
    expect(place()).toEqual([null, null]);
  });

  it('Esc in a record reached from another game stays in this game', () => {
    navigate(room('props'));
    openIn('blank-run', item('characters', 'b'));
    navigateBack(parentOf(item('characters', 'b')));
    expect(place()).toEqual(['blank-run', 'characters']);
  });

  it('a lore record knows whether one step back leads to its board', () => {
    const cast = (key: string): FloorAt => ({ layer: 'item', room: 'codex', kind: 'cast', key });
    navigate(cast('rivet/record'), 'replace');
    expect(backsOntoRoom('codex')).toBe(true); // nothing of ours below: Esc makes this entry the board
    navigate(cast('rivet'), 'replace');
    navigate(cast('rivet/record'));
    expect(backsOntoRoom('codex')).toBe(true);
    navigate(cast('sable/record'));
    expect(backsOntoRoom('codex')).toBe(false);
    navigate(room('props'));
    navigate(cast('rivet/record'));
    expect(backsOntoRoom('codex')).toBe(false);
  });
});

describe('opening a place from Find', () => {
  it('is one entry from every place, and Back returns to the place left with its list', async () => {
    navigate(room('characters'));
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}&list=characters&q=dent`);
    const pushes = vi.spyOn(window.history, 'pushState');
    openIn('smoke-run', room('sfx'));
    expect(pushes).toHaveBeenCalledTimes(1);
    expect(q().get('q')).toBeNull();
    await popped(() => window.history.back());
    expect([...place(), q().get('q')]).toEqual(['smoke-run', 'characters', 'dent']);
  });

  it('carries the game and the place in one write, and Back returns to the other game', async () => {
    window.history.replaceState(null, '', '/?at=characters');
    const seen: (string | null)[][] = [];
    const look = () => { seen.push(place()); };
    window.addEventListener('pof:floor-nav', look);
    openIn('blank-run', room('sfx'));
    window.removeEventListener('pof:floor-nav', look);
    expect(seen).toEqual([['blank-run', 'sfx']]);
    await popped(() => window.history.back());
    expect(place()).toEqual(['smoke-run', 'characters']);
  });

  it('the place already open adds nothing', () => {
    navigate(room('sfx'));
    const pushes = vi.spyOn(window.history, 'pushState');
    openIn('smoke-run', room('sfx'));
    expect(pushes).not.toHaveBeenCalled();
  });

  it('Find twice, Back twice', async () => {
    navigate(room('characters'));
    openIn('smoke-run', room('sfx'));
    openIn('blank-run', { layer: 'hall', item: { kind: 'decision', id: 'blank-run:x' } });
    await popped(() => window.history.back());
    expect(place()).toEqual(['smoke-run', 'sfx']);
    await popped(() => window.history.back());
    expect(place()).toEqual(['smoke-run', 'characters']);
  });
});

describe('through the page', () => {
  function Page() {
    const g = useCurrentGame();
    return <FloorApp gameId={g ?? null} title="" />;
  }
  const offline = () => vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
  const findAndTake = async (g: string, at: FloorAt) => {
    found.next = { g, at } as Pick<FindDoc, 'g' | 'at'>;
    fireEvent.click(screen.getByRole('button', { name: 'Find anything' }));
    const take = await screen.findByRole('button', { name: 'take result' });
    await act(async () => { fireEvent.click(take); });
  };
  const layer = () => screen.getByTestId('floor-app').getAttribute('data-layer');

  it('a room, then a Find result: Back is the room, not the plan', async () => {
    offline();
    window.history.replaceState(null, '', '/?g=rtai&sample=1');
    render(<Page />);
    await act(async () => { navigate(room('characters')); });
    await findAndTake('rtai', room('sfx'));
    expect(q().get('at')).toBe('sfx');
    await popped(() => window.history.back());
    expect([...place(), layer()]).toEqual(['rtai', 'characters', 'room']);
  });

  it('a result in another game is one entry too', async () => {
    offline();
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=characters');
    render(<Page />);
    const pushes = vi.spyOn(window.history, 'pushState');
    await findAndTake('pof', room('props'));
    expect([pushes.mock.calls.length, ...place()]).toEqual([1, 'pof', 'props']);
    await popped(() => window.history.back());
    expect(place()).toEqual(['rtai', 'characters']);
  });

  it('an address that can not be read is said once, cleaned, and gone when the owner moves', async () => {
    offline();
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=xx//:bad:');
    const { container } = render(<Page />);
    const line = () => container.querySelector('[data-role="unread-line"]')?.textContent ?? null;
    await waitFor(() => expect(line()).toBe('This link names a place Poof can not read, so this is the floor plan.'));
    expect([q().get('at'), layer()]).toEqual([null, 'plan']);
    await act(async () => { navigate(room('characters')); });
    expect(line()).toBeNull();
    await popped(() => window.history.back());
    expect([q().get('at'), line(), decodeAt(q().get('at')).ok]).toEqual([null, null, true]);
  });
});
