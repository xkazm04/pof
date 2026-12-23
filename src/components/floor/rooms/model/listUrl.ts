/**
 * A room's list state in the address, so Back, a reload and a pasted link all return to the same rows. The state is
 * written in plain parameters beside the shell's own (`list=<collection>` names whose they are: a parameter left over
 * from another room is ignored and cleaned up); only what differs from the room's default view is written.
 *
 * Where the reader was inside the list (the row opened, the scroll offset) is not worth a link: it goes into that
 * history entry's state, and is read back once when the entry returns.
 */
import type { PunchView, Mode, Show } from './view';

const KEYS = ['list', 'q', 'show', 'sort', 'page', 'as', 'act', 'pattern', 'f'] as const;
const SHOWS: readonly Show[] = ['all', 'gaps', 'clear', 'reported', 'unknown'];
const MODES: readonly Mode[] = ['entries', 'patterns', 'pictures', 'cards', 'acts'];

/** `search` with this room's list state in place of any other. `always` names the list even in its default view (a
 *  room's second list: without its name the address would open the first). */
export function writeList(search: string, node: string, v: PunchView, def: PunchView, always = false): string {
  const p = new URLSearchParams(search);
  for (const k of KEYS) p.delete(k);
  const own: [string, string][] = [];
  if (v.q) own.push(['q', v.q]);
  if (v.show !== def.show) own.push(['show', v.show]);
  if (v.order !== def.order) own.push(['sort', v.order]);
  if (v.page > 0) own.push(['page', String(v.page + 1)]);
  if (v.mode !== def.mode) own.push(['as', v.mode]);
  if (v.act) own.push(['act', v.act]);
  if (v.pattern) own.push(['pattern', v.pattern]);
  for (const [k, x] of Object.entries(v.filter)) own.push(['f', `${k}:${x}`]);
  if (own.length || always) { p.set('list', node); for (const [k, x] of own) p.append(k, x); }
  return readable(p);
}

/** `at` keeps its readable `/` and `:` (the shell writes them so). */
const readable = (p: URLSearchParams): string => p.toString().replace(/(^|&)at=([^&]*)/, (_, a: string, b: string) => `${a}at=${b.replace(/%2F/gi, '/').replace(/%3A/gi, ':')}`);

/** `search` without any list's state. */
export function dropList(search: string): string {
  const p = new URLSearchParams(search);
  for (const k of KEYS) p.delete(k);
  return readable(p);
}

/** Whose list state the address carries. */
export const listOwner = (search: string): string | null => new URLSearchParams(search).get('list');

/** The view the address asks for, over the room's default; anything unreadable falls back to the default. */
export function readList(search: string, node: string, def: PunchView): PunchView {
  const p = new URLSearchParams(search);
  if (p.get('list') !== node) return def;
  const show = p.get('show') as Show | null;
  const mode = p.get('as') as Mode | null;
  const page = Number(p.get('page'));
  const filter: Record<string, string> = {};
  for (const f of p.getAll('f')) {
    const at = f.indexOf(':');
    if (at > 0) filter[f.slice(0, at)] = f.slice(at + 1);
  }
  return {
    ...def,
    q: p.get('q') ?? '',
    show: show && SHOWS.includes(show) ? show : def.show,
    order: p.get('sort') ?? def.order,
    page: Number.isInteger(page) && page > 1 ? page - 1 : 0,
    mode: mode && MODES.includes(mode) ? mode : def.mode,
    act: p.get('act'),
    pattern: p.get('pattern'),
    filter,
  };
}

/* ------------------------------------------------------------------ the row the reader opened */

export interface Place { node: string; id: string; top: number }
const PLACE = 'floorPlace';

export function readPlace(state: unknown, node: string): Place | null {
  if (!state || typeof state !== 'object' || !(PLACE in state)) return null;
  const x = (state as Record<string, unknown>)[PLACE];
  if (!x || typeof x !== 'object') return null;
  const { node: n, id, top } = x as Record<string, unknown>;
  return n === node && typeof id === 'string' && typeof top === 'number' ? { node, id, top } : null;
}

export function withPlace(state: unknown, place: Place): Record<string, unknown> {
  return { ...(state && typeof state === 'object' ? state : {}), [PLACE]: place };
}

export function withoutPlace(state: unknown): unknown {
  if (!state || typeof state !== 'object' || !(PLACE in state)) return state;
  const next: Record<string, unknown> = { ...state };
  delete next[PLACE];
  return next;
}
