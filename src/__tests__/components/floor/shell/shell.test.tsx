import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { hrefWithAt, navigate, navigateBack, navigateUp, parentOf } from '@/components/floor/shell/route';
import { shellScopes } from '@/components/floor/shell/useShellKeys';
import { HallCell } from '@/components/floor/plan/HallCell';
import { artResolver } from '@/components/floor/plan/symbols';
import { FLOOR_BINDINGS, resolveKey } from '@/components/floor/keys';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL0 } from '@/lib/floor/types';

afterEach(cleanup);

describe('one history model', () => {
  beforeEach(() => window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&c=items'));

  it('sets `at` readably and keeps every other parameter', () => {
    expect(hrefWithAt({ layer: 'item', room: 'characters', kind: 'character', key: 'rivet' }))
      .toBe('/layout?v=cockpit&g=rtai&c=items&at=characters/character:rivet');
    expect(hrefWithAt({ layer: 'plan' }, 'http://x/layout?at=hall&g=rtai')).toBe('/layout?g=rtai');
  });

  it('a pushed layer is popped by Back; a deep-link arrival is replaced by its parent', () => {
    const before = window.history.length;
    navigate({ layer: 'room', room: 'props' });
    expect(window.history.length).toBe(before + 1);
    expect(new URLSearchParams(window.location.search).get('at')).toBe('props');
    window.history.replaceState(null, '', '/layout?g=rtai&at=props');
    navigateBack({ layer: 'plan' });
    expect(new URLSearchParams(window.location.search).get('at')).toBeNull();
  });
});

describe('ways back from a record', () => {
  const at = () => new URLSearchParams(window.location.search).get('at');
  const settle = () => new Promise((r) => { window.addEventListener('popstate', r, { once: true }); });
  const item = (room: string, key: string) => ({ layer: 'item' as const, room, kind: 'character', key });
  beforeEach(() => window.history.replaceState(null, '', '/layout?g=rtai'));

  it('three steps between records are one place: Back lands in the room', async () => {
    navigate({ layer: 'room', room: 'characters' });
    navigate(item('characters', 'a'));
    for (const k of ['b', 'c', 'd']) navigate(item('characters', k), 'replace');
    expect(at()).toBe('characters/character:d');
    const popped = settle();
    navigateBack(parentOf(item('characters', 'd')));
    await popped;
    expect(at()).toBe('characters');
  });

  it('after a link between records Back is the previous record, and the room button is the room it names', async () => {
    navigate({ layer: 'room', room: 'characters' });
    navigate(item('characters', 'a'));
    navigate(item('enemies', 'b'));
    const popped = settle();
    navigateBack(parentOf(item('enemies', 'b')));
    await popped;
    expect(at()).toBe('characters/character:a');
    navigate(item('enemies', 'b'));
    navigateUp({ layer: 'room', room: 'enemies' });
    expect(at()).toBe('enemies');
  });

  it('the room button pops when the room is where the record was opened', async () => {
    navigate({ layer: 'room', room: 'characters' });
    const n = window.history.length;
    navigate(item('characters', 'a'));
    const popped = settle();
    navigateUp({ layer: 'room', room: 'characters' });
    await popped;
    expect(at()).toBe('characters');
    navigate({ layer: 'room', room: 'props' });
    expect(window.history.length).toBe(n + 1);
  });
});

describe('shell keys', () => {
  it('Find is modal over every layer; the Hall keeps `/` for its queue', () => {
    const find = shellScopes({ layer: 'room', room: 'props' }, true, false);
    expect(resolveKey({ key: 'd' }, find)).toBeNull();
    expect(resolveKey({ key: 'ArrowDown' }, find)?.action).toBe('find.next');
    expect(resolveKey({ key: '/' }, shellScopes({ layer: 'hall' }, false, false))?.action).toBe('hall.search');
    expect(resolveKey({ key: '/' }, shellScopes({ layer: 'plan' }, false, false))?.action).toBe('find.open');
  });

  it('every key the plan Key lists is bound on the map', () => {
    const map = FLOOR_BINDINGS.filter((b) => b.scope === 'map' || b.scope === 'global').flatMap((b) => b.keys);
    for (const k of ['1', '2', '3', '/', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', '+', '-', '0', 'd']) expect(map).toContain(k);
  });
});

describe('Hall cell honesty', () => {
  const art = artResolver(null, (p) => p);
  const props = { cell: { x: 0, y: 0, w: 2, h: 2 }, asOf: '2026-12-19T18:36:49Z', tier: 1 as const, narrow: false, art, focusFig: 'decisions' as const, ping: false, onOpen: () => {}, onFocusFig: () => {} };

  it('a game with no decision snapshot shows "no snapshot", never 0', () => {
    const hall: FloorL0['hall'] = { ...floorFixture('pof').l0.hall };
    const { container } = render(<HallCell {...props} hall={hall} demo={false} />);
    const fig = container.querySelector('[data-fig="decisions"]');
    expect(fig?.textContent).toMatch(/No (decision ?)?snapshot/);
    expect(fig?.textContent).toContain('missing, not zero');
  });

  it('invented agents appear only with Demo on, and say Demo', () => {
    const hall = floorFixture('rtai').l0.hall;
    const off = render(<HallCell {...props} hall={hall} demo={false} />).container.querySelector('[data-fig="agents"]');
    expect(off?.textContent).toContain(`${hall.workingAgents.value}agents working`);
    expect(off?.textContent).not.toContain('Demo');
    cleanup();
    const on = render(<HallCell {...props} hall={hall} demo />).container.querySelector('[data-fig="agents"]');
    expect(on?.textContent).toContain('Demo');
    expect(on?.textContent).toContain('invented, not live');
  });
});
