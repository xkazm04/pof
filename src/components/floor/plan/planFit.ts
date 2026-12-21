/**
 * What a room shows at the Plan zoom, decided by measured fit: the box in pixels and the real width of its words go in,
 * the exact lines, sizes and drawings come out. A part that does not fit whole is left out or said shorter; nothing is
 * ever cut. Pure, so the rule is unit-tested without a browser.
 */
import { firstFit, wrap, type Face, type Measure } from './text';
import { fmt, tally, type RoomSummary } from './summary';
import type { RoomFlags } from './types';

export type Shape = 'sq' | 'wide' | 'big';
export type NoteKind = 'sub' | 'partial' | 'state' | 'needs' | 'blocked';
export interface Note { kind: NoteKind; lines: string[] }
export type Body =
  | { kind: 'thumbs'; cols: number; size: number; show: number; more: number; head: boolean }
  | { kind: 'acts'; h: number; labels: string[] | null }
  | { kind: 'steps'; h: number; words: string[] }
  | { kind: 'targets'; rows: { k: string; v: string; ok: boolean }[] };
export interface PlanSpec {
  shape: Shape;
  /** The symbol's box, px; 0 when there is no room for it. */
  art: { w: number; h: number };
  name: { lines: string[]; px: number; lh: number };
  /** The count in the corner of a small tile. */
  badge: string | null;
  fig: { num: string; px: number; unit: string; stacked: boolean } | null;
  notes: Note[];
  /** The state's glyph in the corner, when the state's word is not on the tile. */
  glyph: boolean;
  /** The corner mark of a room that needs the owner, when the words do not fit. */
  mark: boolean;
  bar: boolean;
  body: Body | null;
}

export const PLAN = { padX: 9, top: 10, bar: 17, foot: 9, note: 16, needs: 20, unitPx: 12.5, notePx: 12 } as const;
/** A small tile gives its edges away first: the symbol and a whole name need them more. */
const SQ = { padX: 5, top: 7, bar: 14, foot: 7, lh12: 14, figure: 23 } as const;
/** A partial room's folded corner: the name keeps clear of it. */
const FOLD = 14;
export const NOTE_FACE: Face = { fam: 'ui', px: PLAN.notePx, w: 400 };
const BOLD: Face = { fam: 'ui', px: PLAN.notePx, w: 600 };
const UNIT: Face = { fam: 'ui', px: PLAN.unitPx, w: 400 };
export const nameFace = (px: number): Face => ({ fam: 'ui', px, w: 650 });
export const nameLh = (px: number) => Math.round(px * 1.22);
const numFace = (px: number): Face => ({ fam: 'display', px, w: 400, ls: 0.01 });
/** A partial note sits in a tinted chip: its inner padding and border, both sides. */
export const CHIP = 14;
export const NEEDS = 'Needs you';

const measured = (s: RoomSummary) => s.state === 'measured' || s.state === 'partial';
export const hasBar = (s: RoomSummary) => measured(s) && (!!s.steps?.length || !!s.progress);

export function shapeOf(w: number, h: number): Shape { return h > 1 ? 'big' : w > 1 ? 'wide' : 'sq'; }

function fitName(s: RoomSummary, sizes: readonly number[], max: number, maxLines: number, m: Measure, balance: boolean) {
  for (const px of sizes) {
    const lines = wrap(s.label, nameFace(px), max, maxLines, m, balance);
    if (lines) return { lines, px, lh: nameLh(px) };
  }
  // A word wider than the tile at the smallest size: its own letters decide where it breaks (the full name is in the label).
  const px = sizes[sizes.length - 1], f = nameFace(px), out: string[] = [];
  let line = '';
  for (const c of s.label) { if (m(`${line}${c}-`, f) > max - 1) { out.push(/[ /]$/.test(line) ? line.trim() : `${line}-`); line = ''; } line += c; }
  return { lines: [...out, line.trim()].slice(0, maxLines), px, lh: nameLh(px) };
}

function fitFig(s: RoomSummary, px: number, max: number, m: Measure, stack: boolean): PlanSpec['fig'] {
  if (s.value === undefined) return null;
  const n = m(s.valueText, numFace(px)) + 6, short = s.money ? 'USD' : s.unit.split(' ').pop() ?? '';
  for (const unit of [s.unit, short]) if (unit && n + m(unit, UNIT) <= max - 1) return { num: s.valueText, px, unit, stacked: false };
  if (stack) for (const unit of [s.unit, short]) if (unit && m(unit, UNIT) <= max - 1) return { num: s.valueText, px, unit, stacked: true };
  return { num: s.valueText, px, unit: '', stacked: false };
}

/** The notes a room would like to show, most important first, each as wordings from long to short. */
function wanted(s: RoomSummary, flags: RoomFlags | undefined, steps: boolean): { kind: NoteKind; say: string[]; lines: number }[] {
  const out: { kind: NoteKind; say: string[]; lines: number }[] = [];
  if (flags?.needs) out.push({ kind: 'needs', say: [NEEDS], lines: 1 });
  if (s.state === 'partial') out.push({ kind: 'partial', say: [s.isNot, s.isNotShort, 'Partial'], lines: 2 });
  else if (!measured(s)) out.push({ kind: 'state', say: [s.honest.word, s.honest.short ?? s.honest.word], lines: 1 });
  if (s.steps?.length) {
    const t = tally(s.steps);
    if (!steps) out.push({ kind: 'sub', say: [`${t.proven} of ${t.of} steps proven`, `${t.proven} of ${t.of} proven`], lines: 1 });
    if (t.blocked && !steps) out.push({ kind: 'blocked', say: [`${t.blocked} blocked`], lines: 1 });
  } else if (s.state !== 'partial' && s.sub) out.push({ kind: 'sub', say: [s.sub, s.sub.split(/ \u00B7 | \(/)[0]], lines: 2 });
  return out;
}
const noteH = (n: Note) => (n.kind === 'needs' ? PLAN.needs : n.lines.length * PLAN.note + (n.kind === 'partial' ? 4 : 0));
export const notesH = (notes: readonly Note[], gap = 3) => notes.reduce((h, n) => h + noteH(n) + gap, 0);

function fitNotes(want: ReturnType<typeof wanted>, max: number, room: number, m: Measure, gap = 3): { notes: Note[]; left: number } {
  const notes: Note[] = [];
  let left = room;
  for (const w of want) {
    const inner = w.kind === 'partial' ? max - CHIP - 14 : w.kind === 'state' || w.kind === 'blocked' ? max - 16 : w.kind === 'needs' ? max - 30 : max;
    for (let n = Math.min(w.lines, 2); n > 0; n--) {
      const lines = firstFit(w.say, w.kind === 'sub' ? NOTE_FACE : BOLD, inner, n, m);
      if (!lines) continue;
      const note: Note = { kind: w.kind, lines };
      if (noteH(note) + gap > left) continue;
      notes.push(note);
      left -= noteH(note) + gap;
      break;
    }
  }
  return { notes, left };
}

export function planSpec(s: RoomSummary, cell: { w: number; h: number }, W: number, H: number, flags: RoomFlags | undefined, m: Measure): PlanSpec {
  const shape = shapeOf(cell.w, cell.h), bar = hasBar(s), foot = bar ? PLAN.bar : PLAN.foot;
  const corner = s.state !== 'measured';
  if (shape === 'sq') return square(s, W, H, flags, m, bar, corner);
  return shape === 'wide' ? wide(s, W, H, flags, m, bar, foot, corner) : big(s, W, H, flags, m, bar, foot, corner);
}

function square(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, corner: boolean): PlanSpec {
  const max = W - 2 * SQ.padX, inner = H - SQ.top - (bar ? (H < 80 ? SQ.bar : SQ.bar + 3) : SQ.foot);
  // The largest name that leaves the symbol at least a third of the tile.
  let name = { ...fitName(s, [12], max, 3, m, true), lh: SQ.lh12 as number };
  for (const px of W >= 150 ? [15, 14, 13] : [14, 13]) {
    const lines = wrap(s.label, nameFace(px), max, 2, m, true);
    if (lines && inner - lines.length * nameLh(px) >= Math.max(34, H * 0.34)) { name = { lines, px, lh: nameLh(px) }; break; }
  }
  let room = inner - name.lines.length * name.lh - 3;
  const keep = Math.max(38, H * 0.4);
  // One line under the name when the symbol keeps its size: what needs the owner, the state, or the count with its unit.
  const want = wanted(s, flags, false).filter((w) => w.kind === 'needs' || w.kind === 'state' || w.kind === 'partial').map((w) => (w.kind === 'partial' ? { ...w, kind: 'state' as const, say: ['Partial'], lines: 1 } : w));
  const { notes } = fitNotes(want.slice(0, 1), max, room - keep, m, 1);
  room -= notesH(notes, 1);
  let fig: PlanSpec['fig'] = null;
  if (s.value !== undefined && !notes.length && room - SQ.figure >= Math.max(44, H * 0.4)) {
    fig = fitFig(s, 18, max, m, false);
    if (fig?.unit) room -= SQ.figure; else fig = null;
  }
  const small = room < 20;
  // No room for a symbol: the count takes its own line, never the corner the name may reach into.
  if (small && s.value !== undefined && !fig && room >= 16) fig = fitFig(s, 15, max, m, false);
  const badge = s.value !== undefined && !fig && !small ? s.valueText : null;
  const side = badge ? m(badge, BOLD) + 14 + 6 : corner || flags?.needs ? 16 : 0;
  const artH = small ? 0 : Math.min(room, 150), artW = Math.max(0, Math.min(W - 2 * side - 6, W - 12));
  return {
    shape: 'sq', art: small ? { w: 0, h: 0 } : { w: artW, h: artH }, name, badge, fig, notes,
    glyph: corner && !notes.some((n) => n.kind === 'state'), mark: !!flags?.needs && !notes.some((n) => n.kind === 'needs'), bar, body: null,
  };
}

function wide(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, foot: number, corner: boolean): PlanSpec {
  const fold = s.state === 'partial' ? FOLD : 0, whole = Math.min(H - PLAN.top - foot + 2, W * 0.36, 150);
  // Give way in this order: the symbol, the figure's size, one line for the name, and last the bar.
  for (const withBar of bar ? [true, false] : [false]) for (const px of [H < 96 ? 21 : 25, 17]) {
    const inner = H - PLAN.top - (withBar ? PLAN.bar : PLAN.foot);
    for (let art = whole; art >= 40; art = art > 40 && art < 52 ? 40 : art - 12) {
      const max = W - art - PLAN.padX - 8 - 9;
      for (const [size, lines] of [[H >= 110 ? 16 : 15, 1], [15, 2], [14, 1], [14, 2], [13, 1], [13, 2], [12, 1], [12, 2]] as const) {
        const l = wrap(s.label, nameFace(size), max - fold, lines, m);
        if (!l) continue;
        const name = { lines: l, px: size, lh: nameLh(size) };
        const fig = fitFig(s, px, max, m, false);
        const left = inner - l.length * name.lh - (fig ? px + 5 : 0);
        if (left < 0) continue;
        const { notes } = fitNotes(wanted(s, flags, false), max, left, m);
        return {
          shape: 'wide', art: { w: art, h: art }, name, badge: null, fig, notes, body: null, bar: withBar,
          glyph: corner && !notes.some((n) => n.kind === 'state' || n.kind === 'partial'), mark: !!flags?.needs && !notes.some((n) => n.kind === 'needs'),
        };
      }
    }
  }
  return { shape: 'wide', art: { w: 0, h: 0 }, name: fitName(s, [12], W - 2 * PLAN.padX - fold, 2, m, false), badge: null, fig: null, notes: [], glyph: corner, mark: !!flags?.needs, bar: false, body: null };
}

function big(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, foot: number, corner: boolean): PlanSpec {
  const steps = !!s.steps?.length;
  const inner = H - PLAN.top - (steps ? 10 : foot), full = W - 2 * PLAN.padX;
  // What the tile holds below its head, and the height that part asks for at least.
  const body = steps ? 40 : s.images.length ? 48 : s.perAct ? 56 : s.tech ? 46 : 0;
  const attempt = (bodyMin: number, artMax: number): PlanSpec | null => {
    const headH = inner - bodyMin - (bodyMin ? 8 : 0);
    const art = Math.min(headH, artMax), max = full - art - 12;
    if (art < 44) return null;
    for (const size of [18, 17, 16, 15, 14, 13]) {
      const l = wrap(s.label, nameFace(size), max - (s.state === 'partial' ? FOLD : 0), 2, m);
      if (!l) continue;
      const name = { lines: l, px: size, lh: nameLh(size) }, px = H >= 210 ? 40 : 32;
      const fig = fitFig(s, px, max, m, true);
      const left = headH - l.length * name.lh - (fig ? px + 6 + (fig.stacked ? 16 : 0) : 0);
      if (left < 0) continue;
      const { notes } = fitNotes(wanted(s, flags, steps), max, left, m);
      const spare = inner - Math.max(art, headH - left + notesH(notes)) - 8;
      return {
        shape: 'big', art: { w: art, h: art }, name, badge: null, fig, notes, bar: bar && !steps,
        glyph: corner && !notes.some((n) => n.kind === 'state' || n.kind === 'partial'), mark: !!flags?.needs && !notes.some((n) => n.kind === 'needs'),
        body: bodyMin ? fitBody(s, full, spare, m) : null,
      };
    }
    return null;
  };
  return (body ? attempt(body, Math.min(W * 0.4, 170)) ?? attempt(body, 60) : null) ?? attempt(0, Math.min(W * 0.46, 220)) ?? attempt(0, 56)
    ?? wide(s, W, H, flags, m, bar, foot, corner);
}

function fitBody(s: RoomSummary, w: number, h: number, m: Measure): Body | null {
  if (s.steps?.length) {
    const t = tally(s.steps);
    const all = [`${t.proven} of ${t.of} steps proven`, ...(t.blocked ? [`${t.blocked} blocked`] : []), ...(t.waiting ? [`${t.waiting} not checked yet`] : [])];
    let words = all;
    while (words.length > 1 && words.reduce((x, q) => x + m(q, BOLD) + 18, 0) > w) words = words.slice(0, -1);
    return { kind: 'steps', h: Math.min(18, Math.max(12, h - 22)), words };
  }
  if (s.images.length && h >= 40) {
    const head = h >= 74, room = h - (head ? 18 : 0), size = Math.max(36, Math.min(room, 64)), cols = Math.max(1, Math.floor((w + 5) / (size + 5)));
    const rows = Math.max(1, Math.floor((room + 5) / (size + 5))), cells = cols * rows, n = s.images.length, show = n > cells ? cells - 1 : n;
    return { kind: 'thumbs', cols, size: Math.floor((w - (cols - 1) * 5) / cols) <= room ? Math.floor((w - (cols - 1) * 5) / cols) : size, show, more: n - show, head };
  }
  if (s.perAct && h >= 46) return { kind: 'acts', h: Math.min(h, 110), labels: h >= 62 ? actLabels(s.perAct.map((a) => a.label), w, m) : null };
  if (s.tech && h >= 40) {
    const rows = targetRows(s).filter((x) => m(x.k, NOTE_FACE) + m(x.v, BOLD) + 14 <= w).slice(0, Math.floor(h / 21));
    return rows.length ? { kind: 'targets', rows } : null;
  }
  return null;
}

/** Every indicator with a target, as a row: met or missed, by the direction the metric names. */
export function targetRows(s: RoomSummary): { k: string; v: string; ok: boolean }[] {
  return s.area.metrics.flatMap((x) => (typeof x.value === 'number' && typeof x.target === 'number'
    ? [{ k: x.label, ok: x.better === 'lower' ? x.value <= x.target : x.value >= x.target, v: `${fmt(x.value)}${x.unit ? ` ${x.unit}` : ''}` }] : []))
    .map((x) => ({ ...x, v: `${x.ok ? '\u2713' : '\u00D7'} ${x.v}` }));
}

/** "Act one: The Clock-Out" -> "Act 1". */
function actName(label: string): string {
  const n = /^act\s+(\d+|one|two|three|four|five|six)\b/i.exec(label);
  const words: Readonly<Record<string, string>> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6' };
  return n ? `Act ${words[n[1].toLowerCase()] ?? n[1]}` : label;
}
/** One label per act under its column: the names, else short forms, else none (the bars never carry half a label). */
export function actLabels(labels: readonly string[], w: number, m: Measure): string[] | null {
  const col = w / labels.length - 3, full = labels.map(actName);
  const short = full.map((l) => (/^act \d+$/i.test(l) ? l : /-/.test(l) ? l.split('-').map((x) => x.charAt(0)).join('-') : l.length > 6 ? `${l.slice(0, 3)}.` : l));
  return [full, short].find((set) => set.every((l) => m(l, NOTE_FACE) <= col)) ?? null;
}
