/** The pieces a room's Detail content is fitted from: rows that wrap, and a grid of pictures. Pure, measured. */
import { wrap, type Face, type Measure } from './text';
import { NOTE_FACE } from './planFit';
import type { RoomImage } from './summary';

export type Tone = 'p' | 'b' | '';
export interface FitRow { lines: string[]; v: string; tone: Tone }
/** One step of a list: its name, what is said about it, and the pieces of its bar. */
export interface StepRow { lines: string[]; words: string; below: boolean; parts: { k: 'done' | 'reported' | 'progress' | 'todo' | 'unknown'; n: number }[] }
export type Section =
  | { kind: 'rows'; title: string; aside: string; columns: FitRow[][]; more: string }
  | { kind: 'steps'; title: string; aside: string; rows: StepRow[]; more: string }
  | { kind: 'split'; title: string; aside: string; rows: { k: string; n: string; pct: number }[]; keyW: number }
  | { kind: 'pics'; title: string; aside: string; cols: number; size: number; show: number; more: number; caps: (string[] | null)[]; list: RoomImage[] }
  | { kind: 'acts'; title: string; aside: string; labels: string[] | null; h: number }
  | { kind: 'words'; paras: string[][] };

export const DETAIL = { padX: 12, top: 23, num: 28, head: 22, row: 23, line: 16, gap: 18 } as const;
export const BOLD: Face = { fam: 'ui', px: 12, w: 600 };
const HEAD: Face = { fam: 'label', px: 12, w: 600, ls: 0.05, caps: true };
export const WORDS: Face = { fam: 'ui', px: 13, w: 400 };
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const headed = (title: string, aside: string, w: number, m: Measure) => m(title, HEAD) + (aside ? m(aside, BOLD) + 12 : 0) <= w;
/** A file-like key as words: "rivalFall" -> "Rival fall". Anything with a space or a capital start is already a name. */
export const readable = (n: string) => (/^[a-z][a-zA-Z0-9]*$/.test(n) ? cap(n.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()) : n);
export const headWidth = (title: string, aside: string, m: Measure) => m(title, HEAD) + m(aside, BOLD) + 16;

export interface RawRow { k: string; v: string; short?: string; tone: Tone }
/** Fits rows into a column: a long name takes a second line, a row that still does not fit says less on the right. */
function fitRows(raw: readonly RawRow[], w: number, h: number, m: Measure): FitRow[] {
  const out: FitRow[] = [];
  let left = h;
  for (const r of raw) {
    let hit: FitRow | null = null;
    for (const v of [r.v, ...(r.short ? [r.short] : [])]) for (const n of [1, 2]) {
      if (hit) break;
      const lines = wrap(r.k, NOTE_FACE, w - m(v, BOLD) - 14, n, m);
      if (lines) hit = { lines, v, tone: r.tone };
    }
    if (!hit) continue;
    const rh = DETAIL.row + (hit.lines.length - 1) * DETAIL.line;
    if (rh > left) break;
    out.push(hit);
    left -= rh;
  }
  return out;
}

/** `total`: how many there are when `raw` is only the first of them; what is not drawn is counted, never cut. */
export function rowsSection(title: string, aside: string, raw: readonly RawRow[], w: number, h: number, m: Measure, total = raw.length): Section | null {
  const head = !headed(title, aside, w, m) ? 0 : DETAIL.head, room = h - head;
  if (!raw.length || room < DETAIL.row) return null;
  const cw = (w - DETAIL.gap) / 2;
  const lay = (space: number): FitRow[][] => {
    const one = fitRows(raw, w, space, m);
    if (one.length === raw.length || w < 390) return [one];
    const left = fitRows(raw, cw, space, m), right = fitRows(raw.slice(left.length), cw, space, m);
    if (left.length + right.length === raw.length) {
      // Everything fits: two even columns read better than a full one and a remainder.
      const half = Math.ceil(raw.length / 2), l = fitRows(raw.slice(0, half), cw, space, m), r = fitRows(raw.slice(half), cw, space, m);
      if (l.length + r.length === raw.length) return [l, r];
    }
    return left.length + right.length > one.length ? [left, right] : [one];
  };
  const count = (c: FitRow[][]) => c.reduce((n, x) => n + x.length, 0);
  let columns = lay(room), more = '';
  if (count(columns) < total) {
    columns = lay(room - 20);
    more = total > raw.length ? `and ${(total - count(columns)).toLocaleString('en-US')} more` : `+${raw.length - count(columns)} more`;
  }
  if (!count(columns)) return null;
  return { kind: 'rows', title: head ? title : '', aside: head ? aside : '', columns, more };
}

export function picsSection(list: RoomImage[], title: string, aside: string, w: number, h: number, m: Measure): Section | null {
  const n = list.length, gp = 6, head = headed(title, aside, w, m) ? DETAIL.head : 0, hh = h - head;
  if (!n || hh < 44) return null;
  let best = { cols: 1, size: 0 };
  for (let rows = 1; rows <= n; rows++) {
    const cols = Math.ceil(n / rows), size = Math.min((w - (cols - 1) * gp) / cols, (hh - (rows - 1) * gp) / rows);
    if (size > best.size) best = { cols, size };
  }
  const MIN = 58;
  let { cols, size } = best, show = n;
  if (size < MIN) {
    // Not all at a readable size: whole rows of them, and the rest as a count.
    const rows = Math.max(1, Math.floor((hh + gp) / (MIN + gp)));
    size = Math.min((hh - (rows - 1) * gp) / rows, 110);
    cols = Math.max(1, Math.round((w + gp) / (size + gp)));
    size = Math.min(size, (w - (cols - 1) * gp) / cols);
    show = Math.min(n, cols * rows);
    if (show < n) show--;
  }
  size = Math.floor(Math.min(size, 190));
  const caps = list.slice(0, show).map((im) => (size >= 104 ? wrap(readable(im.name), NOTE_FACE, size - 12, 2, m) : null));
  return { kind: 'pics', title: head ? title : '', aside: head ? aside : '', cols, size, show, more: n - show, caps, list };
}
