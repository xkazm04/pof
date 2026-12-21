/**
 * What a room shows at the Detail zoom, decided by measured fit (see `planFit.ts`): the symbol is dropped, the head
 * keeps the name and the figure, and the rest of the box goes to the richest thing the room really holds: the game's own
 * pictures, its production steps, its acts, its targets, or, for an unmeasured room, the reason it has no number.
 */
import { wholeSentences, wrap, type Face, type Measure } from './text';
import { LADDER, decisionWords, fmt, stepLook, tally, type RoomSummary, type StepLook } from './summary';
import { CHIP, NEEDS, NOTE_FACE, actLabels, nameFace, nameLh, targetRows, type Note } from './planFit';
import { figureUnits, nameOptions, startedLine, stepLine, type StepWord } from './words';
import type { RoomFlags } from './types';
import { SHARED_WORD, sharedNote } from '@/lib/floor/sharedNote';

export type Tone = 'p' | 'b' | 'w' | '';
export interface FitRow { lines: string[]; mid?: string; v: string; tone: Tone; pip?: StepLook }
export type Section =
  | { kind: 'rows'; title: string; aside: string; columns: FitRow[][]; more: string; mid: boolean }
  | { kind: 'split'; title: string; aside: string; rows: { k: string; n: string; pct: number }[]; keyW: number }
  | { kind: 'pics'; title: string; aside: string; cols: number; size: number; show: number; more: number; caps: (string[] | null)[] }
  | { kind: 'acts'; title: string; aside: string; labels: string[] | null; h: number }
  | { kind: 'words'; paras: string[][] };
export interface DetailSpec {
  name: { lines: string[]; px: number; lh: number };
  fig: { num: string; unit: string } | null;
  notes: Note[];
  /** The step marks under the head, with the tally in words. */
  steps: { words: StepWord[]; width: number } | null;
  sections: { w: number; s: Section }[];
  bar: boolean;
}

/** `top`: the padding and the wing's word above the name. */
export const DETAIL = { padX: 12, top: 23, num: 28, head: 22, row: 23, line: 16, gap: 18 } as const;
const BOLD: Face = { fam: 'ui', px: 12, w: 600 };
const HEAD: Face = { fam: 'label', px: 12, w: 600, ls: 0.05, caps: true };
const WORDS: Face = { fam: 'ui', px: 13, w: 400 };
const STATE_WORD = { done: 'Done', partial: 'Partial', todo: 'Missing' } as const;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** A note that names a file, a route or an internal id is a source line, not a sentence for a reader. */
const internal = (t: string) => /\/api\/|[a-z]_[a-z]|\b[a-z]+\.[a-z]{2,}\b|\b[A-Z]+_[A-Z]+\b/.test(t);

const headed = (title: string, aside: string, w: number, m: Measure) => m(title, HEAD) + (aside ? m(aside, BOLD) + 12 : 0) <= w;

interface RawRow { k: string; mid?: string; v: string; short?: string; tone: Tone; pip?: StepLook }
/** Fits rows into a column: a long name takes a second line, a row that still does not fit says less on the right. */
function fitRows(raw: readonly RawRow[], w: number, h: number, m: Measure): FitRow[] {
  const out: FitRow[] = [];
  const midW = Math.max(0, ...raw.map((r) => (r.mid ? m(r.mid, NOTE_FACE) + 16 : 0))), valW = Math.max(0, ...raw.map((r) => m(r.v, BOLD)));
  const longest = Math.max(0, ...raw.map((r) => m(r.k, NOTE_FACE)));
  const mid = midW > 0 && longest + midW + valW + 46 <= w;
  let left = h;
  for (const r of raw) {
    const lead = r.pip ? 20 : 0;
    let hit: FitRow | null = null;
    for (const v of [r.v, ...(r.short ? [r.short] : [])]) for (const n of [1, 2]) {
      if (hit) break;
      const lines = wrap(r.k, NOTE_FACE, w - lead - (mid ? midW + 8 : 0) - m(v, BOLD) - 14, n, m);
      if (lines) hit = { lines, v, tone: r.tone, ...(mid && r.mid ? { mid: r.mid } : {}), ...(r.pip ? { pip: r.pip } : {}) };
    }
    if (!hit) continue;
    const rh = DETAIL.row + (hit.lines.length - 1) * DETAIL.line;
    if (rh > left) break;
    out.push(hit);
    left -= rh;
  }
  return out;
}

function rowsSection(title: string, aside: string, raw: readonly RawRow[], w: number, h: number, m: Measure, noun = 'more', headless = false): Section | null {
  const head = headless || !headed(title, aside, w, m) ? 0 : DETAIL.head, room = h - head;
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
  if (count(columns) < raw.length) { columns = lay(room - 20); more = `+${raw.length - count(columns)} ${noun}`; }
  if (!count(columns)) return null;
  return { kind: 'rows', title: head ? title : '', aside: head ? aside : '', columns, more, mid: columns.some((c) => c.some((r) => r.mid)) };
}

function stepRows(s: RoomSummary, w: number, h: number, m: Measure): Section | null {
  const say = (k: StepLook, level: string) => (k === 'blocked' ? 'Partial, not passed' : k === 'waiting' ? 'Partial, not checked' : k === 'proven' ? '\u2713 Done' : k === 'todo' ? 'Missing' : `Partial, ${LADDER[level] ?? level}`);
  const tone = (k: StepLook): Tone => (k === 'blocked' ? 'b' : k === 'waiting' ? 'w' : k === 'proven' ? 'p' : '');
  const raw = (s.steps ?? []).map((x): RawRow => {
    const k = stepLook(x), engine = s.area.health?.stepList.find((q) => q.step === x.step)?.engine;
    return { k: x.step, v: say(k, x.level), ...(k === 'proven' || k === 'todo' ? {} : { short: 'Partial' }), tone: tone(k), pip: k, ...(engine ? { mid: engine } : {}) };
  });
  const all = rowsSection('Steps', '', raw, w, h, m, 'more steps', true);
  if (!all) {
    // Room for one line: the first step a check turned down, or the first nobody has checked.
    const first = raw.find((r) => r.pip === 'blocked') ?? raw.find((r) => r.pip === 'waiting') ?? raw[0], full = fitRows([first], w, h, m);
    // Its mark says the state when the word has no room.
    const one = full.length ? full : fitRows([{ ...first, v: '', short: '' }], w, h, m);
    return one.length ? { kind: 'rows', title: '', aside: '', columns: [one], more: '', mid: false } : null;
  }
  if (all.kind !== 'rows' || !all.more) return all;
  // Not all of them fit: the ones a check turned down come first, and the heading says so.
  const bad = raw.filter((r) => r.pip === 'blocked');
  if (!bad.length || h < DETAIL.head + DETAIL.row + 20) return bad.length ? rowsSection('', '', bad, w, h, m, 'more not passed', true) ?? all : all;
  const sec = rowsSection('Not passed', '', bad.map((r) => ({ ...r, v: '', pip: 'blocked' as const })), w, h, m, 'more');
  return sec ?? all;
}

function pics(s: RoomSummary, w: number, h: number, m: Measure): Section | null {
  const n = s.images.length, gp = 6, title = 'The game\u2019s own pictures', head = headed(title, String(n), w, m) ? DETAIL.head : 0, hh = h - head;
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
  const caps = s.images.slice(0, show).map((im) => (size >= 104 ? wrap(readable(im.name), NOTE_FACE, size - 12, 2, m) : null));
  return { kind: 'pics', title: head ? title : '', aside: head ? String(n) : '', cols, size, show, more: n - show, caps };
}

function acts(s: RoomSummary, w: number, h: number, m: Measure): Section | null {
  if (!s.perAct || h < 80) return null;
  const aside = s.progress ? `${s.progress.done} of ${s.value} built` : '';
  const head = headed('Beats per act', aside, w, m);
  return { kind: 'acts', title: head ? 'Beats per act' : '', aside: head ? aside : '', labels: actLabels(s.perAct.map((a) => a.label), w, m), h: Math.min(h - (head ? DETAIL.head : 0), 210) };
}

function splits(s: RoomSummary, w: number, h: number, m: Measure): Section[] {
  const out: Section[] = [];
  let left = h;
  for (const x of s.area.metrics) {
    const b = x.breakdown;
    if (!b || ['done', 'todo', 'partial'].some((k) => k in b)) continue;
    const keys = Object.keys(b), need = DETAIL.head + keys.length * 21 + 8, title = cap(x.label);
    const aside = x.of && typeof x.value === 'number' ? (x.unit === '%' ? `${x.value}% of ${x.of}` : `${x.value} of ${x.of}`) : `${x.value ?? ''}${x.unit ? ` ${x.unit}` : ''}`;
    const names = keys.map((k) => cap(k.replace(/^act(\d)/, 'act $1'))), keyW = Math.ceil(Math.max(...names.map((k) => m(k, NOTE_FACE)))) + 2;
    if (need > left || !headed(title, aside, w, m) || keyW > w - 90) continue;
    const max = Math.max(...keys.map((k) => b[k])) || 1;
    out.push({ kind: 'split', title, aside, keyW, rows: keys.map((k, i) => ({ k: names[i], n: String(b[k]), pct: (100 * b[k]) / max })) });
    left -= need;
  }
  return out;
}

/** A file-like key as words: "rivalFall" -> "Rival fall". Anything with a space or a capital start is already a name. */
export const readable = (n: string) => (/^[a-z][a-zA-Z0-9]*$/.test(n) ? cap(n.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()) : n);
/** Entries that all stand in one state say it once, in the heading. */
function entriesSection(title: string, rows: readonly RawRow[], w: number, h: number, m: Measure): Section | null {
  const one = rows.length > 1 && rows.every((r) => r.v === rows[0].v), aside = one ? `${rows.length}, all ${rows[0].v.replace(/^\u2713 /, '')}` : String(rows.length);
  return rowsSection(title, aside, one && headed(title, aside, w, m) ? rows.map((r) => ({ ...r, v: '', short: '' })) : rows, w, h, m);
}
const entries = (s: RoomSummary): RawRow[] => (s.area.items ?? []).filter((i) => !i.image).map((i) => ({ k: readable(i.name), v: `${i.state === 'done' ? '\u2713 ' : ''}${STATE_WORD[i.state]}`, short: STATE_WORD[i.state], tone: i.state === 'done' ? 'p' : '' }));
const measures = (s: RoomSummary): RawRow[] => s.area.metrics.filter((x) => x.value !== undefined && !x.breakdown && !(x.value === s.value && s.area.metrics.length === 1))
  .map((x) => ({ k: cap(x.label), v: typeof x.value === 'number' ? (x.unit === 'USD' ? `$${Math.round(x.value).toLocaleString('en-US')}` : `${fmt(x.value)}${x.unit ? ` ${x.unit}` : ''}`) : String(x.value), tone: '' }));

/** Why a room has no number: its own words, whole sentences only, never an internal id. */
function reason(s: RoomSummary, w: number, h: number, m: Measure): Section[] {
  const d = s.area.decisions, out: Section[] = [], paras: string[][] = [];
  const why = s.state === 'decision-only' ? cap(decisionWords(d)) : s.state === 'not-in-genre' ? 'Left out on purpose for this kind of game.' : s.state === 'proposed' ? 'A proposal: nothing builds it yet.' : 'Nothing measures it yet.';
  let left = h;
  for (const [t, bold] of [[why, true], [s.note && !internal(s.note) ? `${cap(s.note)}${/[.!?]$/.test(s.note) ? '' : '.'}` : '', false]] as const) {
    const l = t ? wholeSentences(t, bold ? { ...WORDS, w: 600 } : WORDS, w, Math.min(5, Math.floor(left / 18)), m) : [];
    if (l.length) { paras.push(l); left -= l.length * 18 + 7; }
  }
  if (paras.length) out.push({ kind: 'words', paras });
  if (d && s.state === 'decision-only') {
    const rows = Object.entries(d.counts).filter(([, n]) => n > 0).map(([k, n]): RawRow => ({ k: `${cap(k)}`, v: String(n), tone: '' }));
    const sec = rowsSection('Decisions', `${d.dimensions}`, rows, w, left, m);
    if (sec) out.push(sec);
  }
  return out;
}

export function detailSpec(s: RoomSummary, W: number, H: number, flags: RoomFlags | undefined, m: Measure): DetailSpec {
  const w = W - 2 * DETAIL.padX, on = s.state === 'measured' || s.state === 'partial';
  const num: Face = { fam: 'display', px: DETAIL.num, w: 400, ls: 0.01 };
  let name: DetailSpec['name'] | null = null, fig: DetailSpec['fig'] = null;
  for (const unit of s.value === undefined ? [''] : [...figureUnits(s), '']) {
    const fw = s.value === undefined ? 0 : m(s.valueText, num) + (unit ? 6 + m(unit, { fam: 'ui', px: 12.5, w: 400 }) : 0) + 14;
    for (const [px, n] of [[17, 1], [15, 1], [15, 2], [14, 2], [13, 2], [13, 3]] as const) {
      if (name) break;
      const lines = wrap(s.label, nameFace(px), w - fw, n, m);
      if (lines) { name = { lines, px, lh: nameLh(px) }; fig = s.value === undefined ? null : { num: s.valueText, unit }; }
    }
    if (name) break;
  }
  name ??= { lines: nameOptions(s.label).map((n) => wrap(n, nameFace(12), w, 3, m)).find((l) => l) ?? [], px: 12, lh: 15 };
  // The name's first line stands on the figure's baseline, about 9 px down.
  let left = H - DETAIL.top - Math.max(name.lines.length * name.lh + (fig ? 9 : 0), fig ? DETAIL.num + 2 : 0) - 4 - (on && !s.steps?.length ? 19 : 10);
  const notes: Note[] = [];
  const note = (kind: Note['kind'], texts: readonly string[], maxLines: number, inset: number, extra: number) => {
    for (const t of texts) {
      const l = t ? wrap(t, kind === 'sub' ? NOTE_FACE : BOLD, w - inset, maxLines, m) : null;
      if (l && l.length * DETAIL.line + extra < left) { notes.push({ kind, lines: l }); left -= l.length * DETAIL.line + extra; return; }
    }
  };
  if (flags?.needs) note('needs', [NEEDS], 1, 30, 9);
  if (s.state === 'partial') note('partial', [s.isNot, s.isNotShort, 'Partial'], 2, CHIP + 14, 9);
  else if (!on) note('state', [s.honest.short ?? s.honest.word], 1, 18, 5);
  else if (s.steps?.length) note('sub', startedLine(s, fig?.unit), 1, 0, 5);
  else note('sub', [s.sub, s.sub.split(/ \u00B7 | \(/)[0]], 2, 0, 5);
  if (s.shared) note('sub', [sharedNote(s.shared), SHARED_WORD], 2, 0, 5);
  let steps: DetailSpec['steps'] = null;
  if (s.steps?.length && left > 40) {
    steps = { words: stepLine(tally(s.steps), w, BOLD, 14, m), width: Math.min(w, s.steps.length * 38) };
    left -= 44;
  }
  left -= 6;
  return { name, fig, notes, steps, sections: sections(s, w, left, m, on), bar: on && !steps && !!s.progress };
}

function sections(s: RoomSummary, w: number, h: number, m: Measure, on: boolean): DetailSpec['sections'] {
  if (!on) return reason(s, w, h, m).map((x) => ({ w, s: x }));
  const half = (w - DETAIL.gap) / 2, out: DetailSpec['sections'] = [];
  const add = (x: Section | null, width = w) => { if (x) out.push({ w: width, s: x }); return !!x; };
  if (s.steps?.length) { add(stepRows(s, w, h, m)); return out; }
  if (s.images.length) {
    const rest = entries(s);
    if (w >= 420 && rest.length > 1) {
      const p = pics(s, half * 1.2, h, m), pw = p?.kind === 'pics' ? Math.max(p.cols * (p.size + 6), p.title ? Math.min(half * 1.2, m(p.title, HEAD) + m(p.aside, BOLD) + 16) : 0) : 0;
      add(p, pw);
      add(entriesSection('Without a picture', rest, w - pw - DETAIL.gap, h, m), w - pw - DETAIL.gap - 1);
    } else add(pics(s, w, h, m));
    if (out.length) return out;
  }
  if (s.perAct && add(acts(s, w, h, m))) return out;
  const split = splits(s, w, h, m);
  if (split.length) { for (const x of split) add(x); return out; }
  if (s.tech) { add(rowsSection('Targets', `${s.tech.met} of ${s.tech.met + s.tech.missed} met`, targetRows(s).sort((a, b) => Number(a.ok) - Number(b.ok)).map((x) => ({ k: x.k, v: x.v, tone: x.ok ? 'p' : 'b' })), w, h, m)); if (out.length) return out; }
  const list = entries(s);
  if (list.length && add(entriesSection('Entries', list, w, h, m))) return out;
  const ms = measures(s);
  if (ms.length) add(rowsSection('Measures', '', ms, w, h, m));
  return out;
}
