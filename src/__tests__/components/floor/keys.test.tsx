import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { FLOOR_BINDINGS, KEY_DECISIONS, KEY_SCOPES, comboOf, keyReport, keycap, liveKeys, resolveKey, shortcutsFor, useFloorKeys, type KeyHandlers } from '@/components/floor/keys';
import type { KeyContext } from '@/components/floor/keys';

afterEach(cleanup);

const press = (key: string, mods: { ctrlKey?: boolean; shiftKey?: boolean; metaKey?: boolean } = {}) => ({ key, ...mods });
const action = (key: string, ctx: KeyContext, mods = {}) => resolveKey(press(key, mods), ctx)?.action ?? null;

describe('keymap registry', () => {
  it('normalises presses into combos', () => {
    expect(comboOf(press('K', { ctrlKey: true }))).toBe('Mod+k');
    expect(comboOf(press('k', { metaKey: true }))).toBe('Mod+k');
    expect(comboOf(press('N', { shiftKey: true }))).toBe('Shift+n');
    expect(comboOf(press('?', { shiftKey: true }))).toBe('?');
    expect(comboOf(press(' '))).toBe('Space');
    expect(comboOf(press('Enter', { ctrlKey: true }))).toBe('Mod+Enter');
  });

  it('conflict report: no combo has two actions in one scope and surface', () => {
    expect(keyReport().conflicts).toEqual([]);
  });

  it('every key with several meanings across scopes is listed for the owner', () => {
    const listed = new Set(KEY_DECISIONS.flatMap((d) => d.combos));
    const unlisted = keyReport().meanings.filter((m) => !listed.has(m.combo));
    expect(unlisted).toEqual([]);
  });

  it('every binding names a known scope and its prototype source', () => {
    for (const b of FLOOR_BINDINGS) {
      expect([...KEY_SCOPES, 'global']).toContain(b.scope);
      expect(b.source.length).toBeGreaterThan(0);
      expect(b.keys.length).toBeGreaterThan(0);
    }
  });

  it('resolves in the top scope only: the Desk no longer leaks room and plan keys', () => {
    const desk: KeyContext = { scopes: ['map', 'room', 'item'] };
    expect(action('[', desk)).toBe('item.prev');
    expect(action(']', desk)).toBe('item.next');
    expect(action('ArrowRight', desk)).toBeNull();
    expect(action('1', desk)).toBeNull();
    expect(action('d', desk)).toBeNull();
    expect(action('Escape', desk)).toBe('item.back');
    expect(action('f', desk)).toBe('item.browse');
    expect(action(']', { scopes: ['map', 'room'] })).toBe('room.next');
  });

  it('global keys apply under non-modal scopes, unless the scope binds the key itself', () => {
    expect(action('/', { scopes: ['map'] })).toBe('find.open');
    expect(action('/', { scopes: ['map', 'room'], surfaces: { room: 'record-collection' } })).toBe('room.search');
    expect(action('/', { scopes: ['map', 'room', 'item'] })).toBe('find.open');
    expect(action('/', { scopes: ['map', 'hall'] })).toBe('hall.search');
    expect(action('k', { scopes: ['map', 'hall'] }, { ctrlKey: true })).toBe('find.open');
    expect(action('/', { scopes: ['map', 'find'] })).toBeNull();
    expect(action('?', { scopes: ['map', 'hall', 'dialog'] })).toBeNull();
  });

  it('a surface binding wins over the scope-wide one', () => {
    expect(action('f', { scopes: ['map', 'room'] })).toBe('room.search');
    expect(action('f', { scopes: ['map', 'room'], surfaces: { room: 'lore' } })).toBe('lore.search');
    expect(action('1', { scopes: ['map', 'hall', 'dialog'], surfaces: { dialog: 'match' } })).toBe('match.pick');
    expect(action('0', { scopes: ['map', 'room', 'item'], surfaces: { item: 'questmap' } })).toBe('questmap.fit');
  });

  it('only inInputs bindings fire while typing', () => {
    const typing: KeyContext = { scopes: ['map', 'hall'], inInput: true };
    expect(action('n', typing)).toBeNull();
    expect(action('/', typing)).toBeNull();
    expect(action('Escape', typing)).toBe('hall.back');
    expect(action('Enter', typing, { ctrlKey: true })).toBe('hall.confirm');
  });
});

function Probe({ ctx, handlers }: { ctx: Omit<KeyContext, 'inInput'>; handlers: KeyHandlers }) {
  useFloorKeys(ctx, handlers);
  return <input aria-label="note" />;
}

describe('useFloorKeys', () => {
  it('calls the handler of the resolved action and prevents the default', () => {
    const back = vi.fn();
    render(<Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': back }} />);
    const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    window.dispatchEvent(e);
    expect(back).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('hands the press to the handler, after the binding', () => {
    const back = vi.fn();
    render(<Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': back }} />);
    const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(press);
    expect(back).toHaveBeenCalledWith(expect.objectContaining({ action: 'room.back' }), press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('ignores a key typed into a field unless the binding allows it, and unbound actions', () => {
    const next = vi.fn();
    const { container } = render(<Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.next': next }} />);
    const input = container.querySelector('input');
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
    expect(next).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }));
    expect(next).toHaveBeenCalledTimes(1);
    const e = new KeyboardEvent('keydown', { key: '[', cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it('an open dialog takes the keys from the views behind it; the surface answers before the shell', () => {
    const leave = vi.fn(), clear = vi.fn(), close = vi.fn();
    const { rerender } = render(<><Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': leave }} /></>);
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    rerender(<><Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': leave }} /><Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': clear }} /></>);
    esc();
    expect([leave.mock.calls.length, clear.mock.calls.length]).toEqual([0, 1]);
    rerender(<><Probe ctx={{ scopes: ['map', 'room'] }} handlers={{ 'room.back': leave }} /><Probe ctx={{ scopes: ['map', 'room', 'dialog'] }} handlers={{ 'dialog.close': close }} /></>);
    esc();
    expect([leave.mock.calls.length, close.mock.calls.length]).toEqual([0, 1]);
  });

  it('a part of the page answers before the page, whichever mounted first, and hands on what it does not need', () => {
    const back = vi.fn(), clear = vi.fn();
    let picked = true;
    render(<><Probe ctx={{ scopes: ['map', 'room', 'item'], surfaces: { item: 'diagram' } }} handlers={{ get 'diagram.clear'() { return picked ? clear : undefined; } }} /><Probe ctx={{ scopes: ['map', 'room', 'item'] }} handlers={{ 'item.back': back }} /></>);
    const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    esc();
    expect([clear.mock.calls.length, back.mock.calls.length]).toEqual([1, 0]);
    picked = false;
    esc();
    expect([clear.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);
  });

  it('a focused button keeps Enter in Find, and a native slider keeps its arrows', () => {
    const go = vi.fn(), next = vi.fn();
    const { container } = render(<><Probe ctx={{ scopes: ['map', 'find'] }} handlers={{ 'find.go': go, 'find.next': next }} /><button type="button">Close</button><input type="range" /></>);
    const press = (el: Element | null, key: string) => el?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press(container.querySelector('button'), 'Enter');
    press(container.querySelector('[type=range]'), 'ArrowDown');
    expect([go.mock.calls.length, next.mock.calls.length]).toEqual([0, 0]);
    press(container.querySelector('input'), 'Enter');
    press(container.querySelector('input'), 'ArrowDown');
    expect([go.mock.calls.length, next.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('the shortcuts dialog', () => {
  it('names every key in plain words: no internal or prototype term reaches the owner', () => {
    for (const b of FLOOR_BINDINGS) for (const t of [b.label, b.line ?? '']) expect(t, b.action).not.toMatch(/prototype|desk|lens|strip [+-]|hit|registry|scope|\bL[012]\b/i);
  });

  it('merges the rows that say one thing, and stops at the number of games', () => {
    const [plan, any] = shortcutsFor({ scopes: ['map'] }, { games: 4 });
    expect(plan.title).toBe('On the plan');
    expect(plan.rows.find((r) => r.label === 'Switch game')?.keys).toEqual(['1 \u2013 4']);
    expect(plan.rows.find((r) => r.label === 'Move between rooms')?.keys).toHaveLength(4);
    expect(any.rows.map((r) => r.keys)).toContainEqual(['/', 'Ctrl K']);
    expect(shortcutsFor({ scopes: ['map', 'room', 'item'] }).flatMap((g) => g.rows).find((r) => r.label === 'Previous or next record')?.keys).toEqual(['[', ']']);
    expect(keycap('Mod+k', true)).toBe('\u2318 K');
  });

  it('covers every bound key of every view', () => {
    for (const scope of KEY_SCOPES) {
      const caps = shortcutsFor({ scopes: [scope] }).flatMap((g) => g.rows).flatMap((r) => r.keys).join(' ');
      for (const b of FLOOR_BINDINGS.filter((x) => x.scope === scope && !x.surface)) for (const key of b.keys) if (key !== '=' && !/^[2-8]$/.test(key)) expect(caps, `${scope} ${key}`).toContain(keycap(key));
    }
  });

  it('gives a map or a diagram on a record a group of its own, with only the keys it has', () => {
    const groups = (handlers: KeyHandlers, item: 'questmap' | 'diagram') => {
      render(<Probe ctx={{ scopes: ['map', 'room', 'item'], surfaces: { item } }} handlers={{ 'item.back': () => {}, ...handlers }} />);
      const view = liveKeys();
      const out = shortcutsFor(view, { has: view.has }).map((g) => [g.title, ...g.rows.map((r) => `${r.label}: ${r.keys.join(' ')}`)]);
      cleanup();
      return out;
    };
    const no = () => {};
    const [zone, record] = groups({ 'questmap.zoomIn': no, 'questmap.up': no, 'questmap.down': no, 'questmap.left': no, 'questmap.right': no, 'questmap.leftFar': no }, 'questmap');
    expect(zone).toEqual(['On a map or diagram', 'Zoom in: +', 'Move the map: \u2191 \u2193 \u2190 \u2192', 'Move it in larger steps: Shift \u2190']);
    expect(record).toEqual(['On a record', 'One step back: Esc']);
    expect(groups({ 'diagram.fit': no }, 'diagram')[0]).toEqual(['On a map or diagram', 'Fit it to the page: 0']);
    expect(groups({}, 'questmap').map((g) => g[0])).toEqual(['On a record']);
  });

  it('leaves out what the open view has not wired', () => {
    render(<Probe ctx={{ scopes: ['map', 'room'], surfaces: { room: 'lore' } }} handlers={{ 'lore.search': () => {} }} />);
    const view = liveKeys();
    expect(shortcutsFor(view, { has: view.has }).flatMap((g) => g.rows).map((r) => r.label)).toEqual(['Search the board']);
  });
});
