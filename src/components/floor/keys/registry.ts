/**
 * The keymap registry: one normaliser for a key press, one resolver over the scope stack, and the conflict report.
 * Bindings live in `bindings.ts`; the hook that listens lives in `useFloorKeys.ts` (the only raw `keydown` listener
 * the Floor Plan has, by gate).
 */
import { FLOOR_BINDINGS, MODAL_SCOPES, type KeyBinding, type KeyScope, type KeySurface } from './bindings';

export interface KeyPress {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  getModifierState?: (key: 'AltGraph') => boolean;
}

/**
 * A press as a combo string: `Mod+` for Ctrl or Cmd, `Alt+`, then `Shift+` only where Shift is not already in the
 * character (`Shift+n`, `Shift+Tab`; but `?`, `+`, `!` stay bare), letters lowercased, the space bar as `Space`.
 */
export function comboOf(e: KeyPress): string {
  const k = e.key === ' ' ? 'Space' : e.key;
  const single = k.length === 1;
  const letter = single && /[a-z]/i.test(k);
  const parts: string[] = [];
  // On many European layouts `[`, `]` and `/` are typed with AltGr, which Windows reports as Ctrl+Alt: the character counts.
  const typed = single && !letter && e.getModifierState?.('AltGraph') === true;
  if (!typed && (e.ctrlKey || e.metaKey)) parts.push('Mod');
  if (!typed && e.altKey) parts.push('Alt');
  if (e.shiftKey && (letter || !single) && k !== 'Space') parts.push('Shift');
  parts.push(letter ? k.toLowerCase() : k);
  return parts.join('+');
}

export interface KeyContext {
  /** The active scopes, outermost first: `['map', 'room']`, `['map', 'room', 'item']`, `['map', 'hall', 'dialog']`. */
  scopes: readonly KeyScope[];
  /** The surface showing in a scope (`room: 'lore'`). */
  surfaces?: Partial<Record<KeyScope, KeySurface>>;
  /** Focus is in a text field: only `inInputs` bindings fire. */
  inInput?: boolean;
}

function bindingIn(bindings: readonly KeyBinding[], scope: KeyScope | 'global', surface: KeySurface | undefined, combo: string): KeyBinding | undefined {
  const of = (s: KeySurface | undefined) => bindings.find((b) => b.scope === scope && b.surface === s && b.keys.includes(combo));
  return (surface ? of(surface) : undefined) ?? of(undefined);
}

/** The binding a press triggers, or null. The top scope only; then a global key, unless the top scope is modal. */
export function resolveKey(press: KeyPress, ctx: KeyContext, bindings: readonly KeyBinding[] = FLOOR_BINDINGS): KeyBinding | null {
  const top = ctx.scopes[ctx.scopes.length - 1];
  if (!top) return null;
  const combo = comboOf(press);
  const usable = (b: KeyBinding | undefined) => (b && (!ctx.inInput || b.inInputs) ? b : null);
  const own = bindingIn(bindings, top, ctx.surfaces?.[top], combo);
  if (own) return usable(own);
  if (MODAL_SCOPES.includes(top)) return null;
  return usable(bindingIn(bindings, 'global', undefined, combo));
}

export interface KeyConflict { scope: string; surface: string; combo: string; actions: string[] }
export interface KeyMeaning { combo: string; actions: string[]; where: string[] }

/**
 * Conflicts: one combo with two actions in the same scope and surface (must be none). Meanings: one combo with
 * several actions across scopes, which the scopes keep apart; each must be listed in `KEY_DECISIONS` for review.
 */
export function keyReport(bindings: readonly KeyBinding[] = FLOOR_BINDINGS): { conflicts: KeyConflict[]; meanings: KeyMeaning[] } {
  const buckets = new Map<string, Map<string, Set<string>>>();
  const across = new Map<string, { actions: Set<string>; where: Set<string> }>();
  for (const b of bindings) {
    const bucket = `${b.scope}|${b.surface ?? '*'}`;
    const m = buckets.get(bucket) ?? new Map<string, Set<string>>();
    buckets.set(bucket, m);
    for (const k of b.keys) {
      m.set(k, (m.get(k) ?? new Set<string>()).add(b.action));
      const a = across.get(k) ?? { actions: new Set<string>(), where: new Set<string>() };
      a.actions.add(b.action);
      a.where.add(b.surface ? `${b.scope}/${b.surface}` : b.scope);
      across.set(k, a);
    }
  }
  const conflicts: KeyConflict[] = [];
  for (const [bucket, m] of buckets) {
    const [scope, surface] = bucket.split('|');
    for (const [combo, actions] of m) if (actions.size > 1) conflicts.push({ scope, surface, combo, actions: [...actions] });
  }
  const meanings = [...across].filter(([, a]) => a.actions.size > 1).map(([combo, a]) => ({ combo, actions: [...a.actions].sort(), where: [...a.where] }));
  return { conflicts, meanings: meanings.sort((x, y) => x.combo.localeCompare(y.combo)) };
}

/**
 * The prototype's key conflicts (Q0 section 4) and how the scopes resolve each, for the owner's review. `changed`
 * marks a binding the owner could use in the prototype that no longer does the same thing.
 */
export const KEY_DECISIONS: readonly { combos: readonly string[]; resolution: string; changed: boolean }[] = [
  { combos: ['Escape'], resolution: 'One step back toward the plan, from the top scope: dialog, Find, Hall ladder, Desk, room (search first; the Stripboard keeps its input/selection/filter ladder), map (lens, wing, fit). Same seven ladders, now ordered by scope.', changed: false },
  { combos: ['/'], resolution: 'Find everywhere (global), except in the Hall, which keeps / for its queue search as in the prototype; Mod+K opens Find from the Hall too.', changed: false },
  { combos: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], resolution: 'Switch game on the plan and in a room (the digit on the game\'s tab). In the Hall 1-9 choose (or listen); in the match compare 1/2 pick. The Desk no longer switches the game under an open record (Q0 S13 leak).', changed: true },
  { combos: ['+', '=', '-', '0'], resolution: 'Plan zoom on the map; zoom of the map, diagram or picture on a record that has one.', changed: false },
  { combos: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], resolution: 'Per surface: spatial on the plan, strip/rows on the Punchcard (Up = +1 kept as the prototype has it; owner to confirm), grid on the Stripboard, items in the Hall, hits in Find, filmstrip in the compare. On a record they move a zone map (Shift: further) and walk a diagram, only while focus is on it or nowhere; sliders, clips and tabs keep them, and records step with the brackets.', changed: false },
  { combos: ['Enter', 'Space'], resolution: 'Open on the plan; open the row / activate in a room; confirm (Enter) and play (Space) in the Hall; open the hit in Find; play both in the compare.', changed: false },
  { combos: ['f'], resolution: 'Search the surface you are on: room search, board search; on the Desk, Browse records.', changed: false },
  { combos: ['n'], resolution: 'Next hole on the Stripboard; next problem on the Story map; write a note in the Hall. The prototype walks every missing cell, not the 21 named holes NOTES describes: owner to say which.', changed: false },
  { combos: ['Shift+n'], resolution: 'The previous one of what n walks: the hole on the Stripboard, the problem on the Story map.', changed: false },
  { combos: ['[', ']'], resolution: 'Previous/next of what is open: the room in its wing, the record on the Desk, the item in the Hall. On the Desk they step records and never switch the room under the open one (Q0 S13 leak).', changed: true },
  { combos: ['Home', 'End'], resolution: 'Strip ends on the Punchcard; row ends on the Stripboard.', changed: false },
  { combos: ['PageUp', 'PageDown'], resolution: '10 rows on the Stripboard, 8 hits in Find, as in the prototype (owner may want one step size).', changed: false },
  { combos: ['?'], resolution: 'Shortcuts of the current view, everywhere, and again to close them. On the Desk it now shows the Desk keys instead of leaking to the plan legend.', changed: true },
  { combos: ['d'], resolution: 'Demo agents on the plan and in a room only; in a room it no longer wipes the room filters (Q0 S13 bug); the Desk and the Hall ignore it (it leaked / was a dead key).', changed: true },
  { combos: ['Mod+k'], resolution: 'Opens Find anywhere, closes it when it is open (the browser would otherwise take the key).', changed: false },
  { combos: ['Mod+Enter'], resolution: 'Confirm from the note field in the Hall; the prototype threw on Ctrl+Enter in the edit draft (Q0 S13).', changed: false },
];
