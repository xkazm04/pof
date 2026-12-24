/**
 * What a room shows at the Plan zoom, decided by measured fit: the box in pixels and the real width of its words go in,
 * the exact lines, sizes and drawings come out. A part that does not fit whole is left out or said shorter; nothing is
 * ever cut. Pure, so the rule is unit-tested without a browser.
 */
import { firstFit, wrap, type Face, type Measure } from './text';
import { fmt, type RoomSummary } from './summary';
import { figureUnits, nameOptions, startedLine, subWordings } from './words';
import type { RoomFlags } from './types';
import { damageSay, failingChecks, failsWords, unsaid, type Unsaid } from './broken';
import { wholeShared } from '@/lib/floor/sharedNote';

export type Shape = 'sq' | 'wide' | 'big';
export type NoteKind = 'sub' | 'partial' | 'state' | 'needs' | 'damage';
export interface Note { kind: NoteKind; lines: string[] }
export type Body =
  | { kind: 'thumbs'; cols: number; size: number; show: number; more: number; head: boolean }
  | { kind: 'acts'; h: number; labels: string[] | null }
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
  /** The quiet corner mark (an agent holds a problem here, or the entries are another game's) and the corner free for it. */
  side: { kind: 'held' | 'shared'; at: 'left' | 'right' | 'inner' } | null;
  bar: boolean;
  body: Body | null;
  /** Broken things no line of the tile says (`broken.ts`): the tile marks them in a corner. */
  marks?: Unsaid[];
}

export const PLAN = { padX: 9, top: 10, bar: 17, foot: 9, note: 16, needs: 20, unitPx: 12.5, notePx: 12 } as const;
/** A small tile gives its edges away first: the symbol and a whole name need them more. */
const SQ = { padX: 5, top: 7, bar: 13, foot: 7, lh12: 14, figure: 23, symbol: 26 } as const;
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
export const hasBar = (s: RoomSummary) => measured(s) && !!s.progress;

export function shapeOf(w: number, h: number): Shape { return h > 1 ? 'big' : w > 1 ? 'wide' : 'sq'; }

function fitFig(s: RoomSummary, px: number, max: number, m: Measure, stack: boolean): PlanSpec['fig'] {
  if (s.value === undefined) return null;
  const n = m(s.valueText, numFace(px)) + 6, units = figureUnits(s);
  // On one line, else the words under the number; the longer wording under it before a shorter one beside it.
  for (const unit of units) {
    if (n + m(unit, UNIT) <= max - 1) return { num: s.valueText, px, unit, stacked: false };
    if (stack && m(unit, UNIT) <= max - 1) return { num: s.valueText, px, unit, stacked: true };
  }
  return { num: s.valueText, px, unit: '', stacked: false };
}

/** The notes a room would like to show, most important first, each as wordings from long to short. */
function wanted(s: RoomSummary, flags: RoomFlags | undefined, unit?: string): { kind: NoteKind; say: string[]; lines: number }[] {
  const out: { kind: NoteKind; say: string[]; lines: number }[] = [];
  if (flags?.needs) out.push({ kind: 'needs', say: [NEEDS], lines: 1 });
  const damage = s.area.damage;
  if (damage) out.push({ kind: 'damage', say: damageSay(damage), lines: 2 });
  // A damaged room's partial words and "nothing written yet" are about the loss, which the line above says.
  if (s.state === 'partial') { if (!damage) out.push({ kind: 'partial', say: [s.isNot, s.isNotShort, 'Partial'], lines: 2 }); }
  else if (!measured(s)) out.push({ kind: 'state', say: [s.honest.short ?? s.honest.word], lines: 1 });
  // A decision's failed check is in no figure of the room, so the line under the name says it first.
  const failed = s.area.decisions?.failing ? failsWords(failingChecks(s).count) : '';
  if (s.state !== 'partial' && (s.sub || failed) && !(damage && !s.value) && !(s.started && !startedLine(s, unit).length)) out.push({ kind: 'sub', say: failed ? [[failed, s.sub].filter(Boolean).join(' \u00B7 '), failed] : subWordings(s), lines: 2 });
  return out;
}
const noteH = (n: Note) => (n.kind === 'needs' ? PLAN.needs : n.lines.length * PLAN.note + (n.kind === 'partial' ? 4 : 0));
export const notesH = (notes: readonly Note[], gap = 3) => notes.reduce((h, n) => h + noteH(n) + gap, 0);

function fitNotes(want: ReturnType<typeof wanted>, max: number, room: number, m: Measure, gap = 3): { notes: Note[]; left: number } {
  const notes: Note[] = [];
  let left = room;
  for (const w of want) {
    const inner = w.kind === 'partial' ? max - CHIP - 14 : w.kind === 'state' ? max - 16 : w.kind === 'needs' ? max - 30 : max;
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
  const spec = shape === 'sq' ? square(s, W, H, flags, m, bar, corner) : shape === 'wide' ? wide(s, W, H, flags, m, bar, corner) : big(s, W, H, flags, m, bar, foot, corner);
  return { ...spec, marks: unsaid(s, spec.notes, spec.body?.kind === 'targets') };
}

/** Which quiet mark the room carries: a held problem says more than a shared catalog. */
const sideKind = (s: RoomSummary, flags: RoomFlags | undefined): 'held' | 'shared' | null => (flags?.held ? 'held' : wholeShared(s.shared) ? 'shared' : null);
/** The right end of the name's line, kept clear for the folded corner and the quiet mark. */
const SIDE = 20, MARK = 14;
/** Is it said how much of the room is started? Nothing to say counts as said. */
const startedSaid = (s: RoomSummary, fig: PlanSpec['fig'], notes: readonly Note[]) => {
  const left = startedLine(s, fig?.unit);
  return !left.length || notes.some((n) => n.kind === 'sub' && left.includes(n.lines.join(' ')));
};

function square(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, corner: boolean): PlanSpec {
  // Two pixels less than the box: a game's theme may draw a heavier edge.
  const max = W - 2 * SQ.padX - 2, inner = H - 2 - SQ.top - (bar ? (H < 80 ? SQ.bar : SQ.bar + 4) : SQ.foot);
  const at12 = nameOptions(s.label).flatMap((n) => { const lines = wrap(n, nameFace(12), max, 3, m, true); return lines ? [{ lines, px: 12, lh: SQ.lh12 as number }] : []; });
  const roomFor = (n: { lines: string[]; lh: number }) => inner - n.lines.length * n.lh - 3;
  // The full name at a good size with a third of the tile left for the symbol; else the longest name that keeps the
  // symbol; else the longest that keeps the count. No name fits whole: the symbol says it, and the label names it.
  let name: PlanSpec['name'] | undefined;
  for (const px of W >= 150 ? [15, 14, 13] : [14, 13]) {
    const lines = wrap(s.label, nameFace(px), max, 2, m, true);
    if (lines && inner - lines.length * nameLh(px) >= Math.max(34, H * 0.34)) { name = { lines, px, lh: nameLh(px) }; break; }
  }
  name ??= at12.find((n) => roomFor(n) >= SQ.symbol) ?? at12.find((n) => roomFor(n) >= 15) ?? at12.at(-1) ?? { lines: [], px: 12, lh: SQ.lh12 };
  let room = roomFor(name);
  const keep = Math.max(38, H * 0.4);
  // One line under the name when the symbol keeps its size: what needs the owner, the state, how much is started, or the count.
  const want = wanted(s, flags).flatMap((w) => (w.kind === 'partial' ? [{ ...w, kind: 'state' as const, say: ['Partial'], lines: 1 }] : w.kind === 'needs' || w.kind === 'damage' || w.kind === 'state' || (w.kind === 'sub' && (s.short || s.area.decisions?.failing || (s.started && s.started.n < s.started.of))) ? [w] : []));
  // Something broken may take the symbol's room (never the count's), and may stand under what needs the owner.
  const broken = !!s.area.damage || failingChecks(s).count > 0;
  const { notes } = fitNotes(want.slice(0, broken ? 2 : 1), max, broken ? room - (s.value !== undefined ? 14 : 0) : room - keep, m, 1);
  room -= notesH(notes, 1);
  let fig: PlanSpec['fig'] = null;
  if (s.value !== undefined && !notes.length && room - SQ.figure >= Math.max(44, H * 0.4)) {
    fig = fitFig(s, 18, max, m, false);
    if (fig?.unit) room -= SQ.figure; else fig = null;
  }
  const small = room < SQ.symbol;
  // No room for a symbol: the count takes its own line, never the corner the name may reach into.
  if (small && s.value !== undefined && !fig && room >= 14) fig = fitFig(s, room >= 18 ? 15 : 12, max, m, false);
  // The corner number is always the number of entries, so money never stands there.
  const badge = s.value !== undefined && !fig && !small && !s.money ? s.valueText : null;
  if (s.money && !fig && room >= 18) fig = fitFig(s, 15, max, m, false);
  // Still no line for the count: the bar gives its place up, the count stays.
  if (s.value !== undefined && !fig && !badge && bar) return square(s, W, H, flags, m, false, corner);
  const artH = small ? 0 : Math.min(s.money && fig ? room - 18 : room, 150), needs = !!flags?.needs && !notes.some((n) => n.kind === 'needs');
  // Without a symbol the name stands in the corner's row: the state's mark shows only beside a name that leaves it room.
  const free = !small || !name.lines.length || m(name.lines[0], nameFace(name.px)) <= max - 30;
  const glyph = corner && !needs && free && !notes.some((n) => n.kind === 'state'), kind = free ? sideKind(s, flags) : null, at = !(glyph || needs) ? 'left' : !badge ? 'right' : null;
  const side = Math.max(badge ? m(badge, BOLD) + 14 + 6 : 0, needs || kind === 'held' ? 23 : glyph || kind ? 18 : 0);
  const art = artH < 20 ? { w: 0, h: 0 } : { w: Math.max(0, Math.min(W - 2 * side - 6, W - 12)), h: artH };
  return { shape: 'sq', art, name, badge, fig, notes, glyph, mark: needs && free, side: kind && at ? { kind, at } : null, bar, body: null };
}

function wide(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, corner: boolean): PlanSpec {
  const kind = sideKind(s, flags), side: PlanSpec['side'] = kind ? { kind, at: s.state === 'partial' ? 'inner' : 'right' } : null;
  const fold = (s.state === 'partial' ? FOLD : 0) + (side ? SIDE : 0), whole = Math.min(H - PLAN.top - (bar ? PLAN.bar : PLAN.foot) + 2, W * 0.36, 150);
  const arts: number[] = [];
  for (let a = whole; a >= 40; a = a > 40 && a < 52 ? 40 : a - 12) arts.push(a);
  const attempt = (names: readonly string[], px: number, withBar: boolean, art: number, air: number, said = false, lost = false): PlanSpec | null => {
    const inner = H - PLAN.top - (withBar ? PLAN.bar : PLAN.foot), max = W - (art ? art + PLAN.padX + 8 + 9 : 2 * PLAN.padX + 2);
    for (const label of names) for (const [size, lines] of [[H >= 110 ? 16 : 15, 1], [15, 2], [14, 1], [14, 2], [13, 1], [13, 2], [12, 1], [12, 2]] as const) {
      const l = wrap(label, nameFace(size), max - fold, lines, m);
      if (!l) continue;
      const name = { lines: l, px: size, lh: nameLh(size) }, fig = fitFig(s, px, max, m, false);
      const left = inner - l.length * name.lh - (fig ? px + 5 : 0);
      if (left < air) continue;
      const { notes } = fitNotes(wanted(s, flags, fig?.unit), max, left - air, m);
      if ((said && !startedSaid(s, fig, notes)) || (lost && !notes.some((n) => n.kind === 'damage'))) continue;
      const mark = !!flags?.needs && !notes.some((n) => n.kind === 'needs'), glyph = corner && !mark && !notes.some((n) => n.kind === 'state' || n.kind === 'partial');
      return { shape: 'wide', art: { w: art, h: art }, name, badge: null, fig, notes, body: null, bar: withBar, glyph, mark, side };
    }
    return null;
  };
  // Give way in this order: the symbol's size, the figure's size, how much is started, a word of the name, the symbol,
  // and last the bar. The figure always stays.
  const names = nameOptions(s.label), big = H < 96 ? 21 : 25;
  // A breath above the bar where there is one to spare; the bar itself is worth more than the breath.
  const lost = !!s.area.damage;
  for (const air of bar ? [3, 0] : [0]) for (const px of [big, 17]) for (const art of arts) { const a = attempt(names, px, bar, art, air, true, lost); if (a) return a; }
  // Lost data is said before the symbol, the figure's size and the bar are kept.
  if (lost) for (const withBar of bar ? [true, false] : [false]) for (const px of [big, 17]) for (const art of [...arts, 0]) { const a = attempt(names, px, withBar, art, 0, false, true); if (a) return a; }
  for (const [withBar, air] of bar ? [[true, 3], [true, 0], [false, 0]] as const : [[false, 0]] as const) {
    for (const px of [big, 17]) for (const art of arts) { const a = attempt(names.slice(0, 1), px, withBar, art, air); if (a) return a; }
    for (const px of [big, 17]) for (const art of arts) { const a = attempt(names, px, withBar, art, air); if (a) return a; }
    for (const px of [big, 17]) { const a = attempt(names, px, withBar, 0, air); if (a) return a; }
  }
  const last = attempt(names, 12, false, 0, 0);
  return last ?? { shape: 'wide', art: { w: 0, h: 0 }, name: { lines: [], px: 12, lh: 15 }, badge: null, fig: fitFig(s, 12, W - 2 * PLAN.padX, m, false), notes: [], glyph: false, mark: false, side: null, bar: false, body: null };
}

function big(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure, bar: boolean, foot: number, corner: boolean): PlanSpec {
  const inner = H - PLAN.top - foot, full = W - 2 * PLAN.padX;
  // What the tile holds below its head, and the height that part asks for at least.
  const body = s.images.length ? 48 : s.perAct ? 56 : s.tech ? 46 : 0;
  const kind = sideKind(s, flags), side: PlanSpec['side'] = kind ? { kind, at: 'left' } : null;
  const attempt = (bodyMin: number, artMax: number, said = false, small = said, lost = false): PlanSpec | null => {
    const headH = inner - bodyMin - (bodyMin ? 8 : 0);
    // The quiet mark stands over the symbol, so the name keeps its whole line.
    const art = Math.min(headH - (side ? MARK : 0), artMax), max = full - art - 12;
    if (art < 44) return null;
    for (const label of small ? nameOptions(s.label) : [s.label]) for (const size of [18, 17, 16, 15, 14, 13]) for (const px of small ? [H >= 210 ? 40 : 32, 24] : [H >= 210 ? 40 : 32]) {
      const l = wrap(label, nameFace(size), max - (s.state === 'partial' ? FOLD : 0), 2, m);
      if (!l) continue;
      const name = { lines: l, px: size, lh: nameLh(size) };
      const fig = fitFig(s, px, max, m, true);
      const left = headH - l.length * name.lh - (fig ? px + 6 + (fig.stacked ? 16 : 0) : 0);
      if (left < 0) continue;
      const { notes } = fitNotes(wanted(s, flags, fig?.unit), max, left, m);
      if ((said && !startedSaid(s, fig, notes)) || (lost && !notes.some((n) => n.kind === 'damage'))) continue;
      const mark = !!flags?.needs && !notes.some((n) => n.kind === 'needs'), glyph = corner && !mark && !notes.some((n) => n.kind === 'state' || n.kind === 'partial');
      const spare = inner - Math.max(art + (side ? MARK : 0), headH - left + notesH(notes)) - 8;
      return {
        shape: 'big', art: { w: art, h: art }, name, badge: null, fig, notes, bar,
        glyph, mark, side,
        body: bodyMin ? fitBody(s, full, spare, m) : null,
      };
    }
    return null;
  };
  const kept = s.area.damage ? attempt(body, Math.min(W * 0.4, 170), false, false, true) ?? attempt(body, 48, false, true, true) ?? attempt(0, 56, false, true, true) : null;
  return kept ?? (body && s.started ? attempt(body, Math.min(W * 0.4, 170), true) ?? attempt(body, 60, true) ?? attempt(body, 48, true) : null)
    ?? (body ? attempt(body, Math.min(W * 0.4, 170)) ?? attempt(body, 60) ?? attempt(body, 60, false, true) ?? attempt(body, 48, false, true) : null) ?? attempt(0, Math.min(W * 0.46, 220)) ?? attempt(0, 56)
    ?? wide(s, W, H, flags, m, bar, corner);
}

function fitBody(s: RoomSummary, w: number, h: number, m: Measure): Body | null {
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

/** Every failing check, then every indicator with a target: met or missed, by the direction the metric names. */
export function targetRows(s: RoomSummary): { k: string; v: string; ok: boolean }[] {
  const failing = s.area.metrics.filter((x) => x.value === 'fail').map((x) => ({ k: x.label, ok: false, v: '\u00D7 fails' }));
  return [...failing, ...s.area.metrics.flatMap((x) => (typeof x.value === 'number' && typeof x.target === 'number'
    ? [{ k: x.label, ok: x.better === 'lower' ? x.value <= x.target : x.value >= x.target, v: `${fmt(x.value)}${x.unit ? ` ${x.unit}` : ''}` }] : []))
    .map((x) => ({ ...x, v: `${x.ok ? '\u2713' : '\u00D7'} ${x.v}` }))];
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
