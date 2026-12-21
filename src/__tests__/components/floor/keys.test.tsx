import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { FLOOR_BINDINGS, KEY_DECISIONS, KEY_SCOPES, comboOf, keyReport, resolveKey, useFloorKeys, type KeyHandlers } from '@/components/floor/keys';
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
});
