'use client';

/**
 * The shell's keys, through the keymap registry (never a listener of its own): the scope stack for the place on
 * screen, and the handlers the shell owns. Esc on a record, the lore board or the Hall belongs to that surface (it clears
 * its own search, rail or note first, then calls back into the one history model); the shell owns the plan, Find,
 * the global keys, the shell actions a room shares (game switch, previous / next room), and Esc on the
 * Punchcard room, which binds none of its own.
 *
 * The FloorApp mounts before any surface, so its listener runs first: Find, when open, takes its keys before a surface
 * below it sees them (the `find` scope is modal).
 */
import { FLOOR_BINDINGS, useFloorKeys, type KeyHandlers } from '../keys';
import type { KeyScope, KeySurface } from '../keys';
import type { FloorAt } from '@/lib/floor/url';

/** The games a number key opens: what the keymap binds, never a list of its own. */
const GAME_KEYS: readonly number[] = [...new Set(FLOOR_BINDINGS.filter((b) => b.action.startsWith('game.switch.')).map((b) => Number(b.action.slice(12))))];

export interface ShellKeyActions {
  openFind: () => void;
  sendThought: () => void;
  help: () => void;
  mapBack: () => void;
  switchGame: (n: number) => void;
  demo: () => void;
  zoom: (dir: 'in' | 'out' | 'fit') => void;
  move: (key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') => void;
  open: () => void;
  roomStep: (dir: -1 | 1) => void;
  /** Esc on the Punchcard room, which binds none of its own: leave its search field first, then go back. */
  roomBack: () => void;
  findClose: () => void;
  findMove: (delta: number) => void;
  findGo: () => void;
}

export function shellScopes(at: FloorAt, findOpen: boolean, loreRoom: boolean, own?: KeySurface): { scopes: KeyScope[]; surfaces: Partial<Record<KeyScope, KeySurface>> } {
  // A row or record of the story, or a choice in a place with a board of its own, is still in its room, never a Desk record: the board answers under `room`.
  const scopes: KeyScope[] = at.layer === 'plan' ? ['map'] : at.layer === 'room' || (at.layer === 'item' && (loreRoom || own)) ? ['map', 'room'] : at.layer === 'item' ? ['map', 'room', 'item'] : ['map', 'hall'];
  if (findOpen) scopes.push('find');
  const surfaces: Partial<Record<KeyScope, KeySurface>> = {};
  if (at.layer === 'room' || at.layer === 'item') surfaces.room = loreRoom ? 'lore' : own ?? 'punchcard';
  if (at.layer === 'item' && at.kind === 'questmap') surfaces.item = 'questmap';
  return { scopes, surfaces };
}

export function useShellKeys(at: FloorAt, findOpen: boolean, loreRoom: boolean, a: ShellKeyActions, own?: KeySurface): void {
  const ctx = shellScopes(at, findOpen, loreRoom, own);
  const top = ctx.scopes[ctx.scopes.length - 1];
  const h: KeyHandlers = { 'find.open': a.openFind, 'thought.send': a.sendThought };
  // `?` lists the keys of the open place; the Hall shows its own list.
  if (top === 'map' || top === 'room' || top === 'item') h.help = a.help;
  if (top === 'map') {
    Object.assign(h, {
      'map.back': a.mapBack, 'demo.toggle': a.demo, 'zoom.in': () => a.zoom('in'), 'zoom.out': () => a.zoom('out'), 'zoom.fit': () => a.zoom('fit'),
      'map.up': () => a.move('ArrowUp'), 'map.down': () => a.move('ArrowDown'), 'map.left': () => a.move('ArrowLeft'), 'map.right': () => a.move('ArrowRight'),
      'map.open': a.open,
    } satisfies KeyHandlers);
  }
  if (top === 'map' || top === 'room') for (const n of GAME_KEYS) h[`game.switch.${n}`] = () => a.switchGame(n);
  if (top === 'room') Object.assign(h, { 'room.back': a.roomBack, 'room.prev': () => a.roomStep(-1), 'room.next': () => a.roomStep(1) } satisfies KeyHandlers);
  if (top === 'find') {
    Object.assign(h, {
      'find.close': a.findClose, 'find.go': a.findGo, 'find.prev': () => a.findMove(-1), 'find.next': () => a.findMove(1),
      'find.pageUp': () => a.findMove(-8), 'find.pageDown': () => a.findMove(8),
    } satisfies KeyHandlers);
  }
  useFloorKeys(ctx, h);
}
