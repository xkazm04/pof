/**
 * The shortcuts of one view, in the words the dialog shows: one row per `line`, the view's own keys first and the
 * ones that work anywhere last. Built from the bindings, less the actions no surface on the page has wired (`has`),
 * so the dialog neither misses a key nor lists a dead one.
 */
import { FLOOR_BINDINGS, type KeyBinding, type KeyScope, type KeySurface } from './bindings';
import type { KeyContext } from './registry';

export interface ShortcutRow { keys: string[]; label: string }
export interface ShortcutGroup { title: string; rows: ShortcutRow[] }

const KEYCAP: Readonly<Record<string, string>> = { Escape: 'Esc', ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192', PageUp: 'Page Up', PageDown: 'Page Down', '-': '\u2212' };
const TITLE: Readonly<Record<KeyScope, string>> = { map: 'On the plan', room: 'In a room', item: 'On a record', hall: 'In the Hall', find: 'In Find', dialog: 'In this window' };
const SURFACE: Partial<Record<KeySurface, string>> = { lore: 'On the lore board', story: 'On the Story map', lorerecord: 'On a story record', questmap: 'On a map or diagram', diagram: 'On a map or diagram', picture: 'On a picture', steps: 'On a production step', match: 'Comparing' };

/** `Mod+Shift+k` as keycaps ("Ctrl K"; on a Mac the command key). */
export function keycap(combo: string, mac = false): string {
  if (combo.endsWith('+')) return combo; // the plus key itself
  return combo.split('+').map((p) => (p === 'Mod' ? (mac ? '\u2318' : 'Ctrl') : KEYCAP[p] ?? (p.length === 1 ? p.toUpperCase() : p))).join(' ');
}

/** Surfaces that are one part of a page: their keys stand in a group of their own, before the page's. */
const PART: ReadonlySet<KeySurface> = new Set<KeySurface>(['questmap', 'diagram', 'picture', 'steps']);

const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const arrow = (k: string) => ARROWS.indexOf(k.replace('Shift+', ''));
const isDigit = (k: string) => /^[1-9]$/.test(k);

export function shortcutsFor(ctx: Pick<KeyContext, 'scopes' | 'surfaces'>, opts: { games?: number; mac?: boolean; has?: (action: string) => boolean; bindings?: readonly KeyBinding[] } = {}): ShortcutGroup[] {
  const top = ctx.scopes[ctx.scopes.length - 1];
  if (!top) return [];
  const surface = ctx.surfaces?.[top];
  const all = opts.bindings ?? FLOOR_BINDINGS;
  const of = (scope: KeyScope | 'global', s?: KeySurface) => all.filter((b) => b.scope === scope && b.surface === s);
  const taken = new Set<string>();
  const rows = (list: readonly KeyBinding[]): ShortcutRow[] => {
    const out = new Map<string, string[]>();
    for (const b of list) {
      if (opts.has && !opts.has(b.action)) continue;
      if (b.action.startsWith('game.switch.') && Number(b.keys[0]) > (opts.games ?? 9)) continue;
      const free = b.keys.filter((k) => !taken.has(k) && k !== '='); // `=` is the plus key without Shift
      if (!free.length) continue;
      const label = b.line ?? b.label;
      out.set(label, [...(out.get(label) ?? []), ...free]);
    }
    for (const b of list) for (const k of b.keys) taken.add(k);
    return [...out].map(([label, all]) => {
      const keys = [...all].sort((a, b) => arrow(a) - arrow(b));
      const digits = keys.filter(isDigit);
      const caps = digits.length > 2 ? [`${digits[0]} \u2013 ${digits[digits.length - 1]}`, ...keys.filter((k) => !isDigit(k)).map((k) => keycap(k, opts.mac))] : keys.map((k) => keycap(k, opts.mac));
      return { label, keys: caps };
    });
  };
  const part = surface ? rows(of(top, surface)) : [], page = rows(of(top));
  const title = (surface && SURFACE[surface]) ?? TITLE[top];
  const own = surface && PART.has(surface) ? [{ title, rows: part }, { title: TITLE[top], rows: page }] : [{ title, rows: [...part, ...page] }];
  const any = top === 'find' || top === 'dialog' ? [] : rows(of('global'));
  return [...own, { title: 'Anywhere', rows: any }].filter((g) => g.rows.length > 0);
}
