/**
 * What a room shows at the Detail zoom, decided by measured fit (see `planFit.ts`): the symbol is dropped, the head
 * keeps the name and the figure, and the rest of the box goes to the richest thing the room really holds: the game's own
 * pictures, its acts, its targets, or, for an unmeasured room, the reason it has no number.
 */
import { reportedCount } from '@/lib/floor/states';
import { wholeSentences, wrap, type Face, type Measure } from './text';
import { BOLD, DETAIL, WORDS, cap, headed, headWidth, picsSection, readable, rowsSection, type RawRow, type Section } from './detailRows';
import { contentsSections } from './detailContents';

/** `top` of `DETAIL`: the padding and the wing's word above the name. */
export { DETAIL, readable, type FitRow, type Section, type Tone } from './detailRows';
import { decisionWords, fmt, STATE_KEYS, type RoomSummary } from './summary';
import { CHIP, NEEDS, NOTE_FACE, actLabels, nameFace, nameLh, targetRows, type Note } from './planFit';
import { figureUnits, nameOptions, startedLine, subWordings } from './words';
import type { RoomFlags } from './types';
import { damageSay, failingChecks, failsWords } from './broken';

export interface DetailSpec {
  name: { lines: string[]; px: number; lh: number };
  fig: { num: string; unit: string } | null;
  notes: Note[];
  sections: { w: number; s: Section }[];
  bar: boolean;
}

const STATE_WORD = { done: 'Done', reported: 'Reported done', partial: 'Partial', todo: 'Missing' } as const;
/** A note that names a file, a route or an internal id is a source line, not a sentence for a reader. */
const internal = (t: string) => /\/api\/|[a-z]_[a-z]|\b[a-z]+\.[a-z]{2,}\b|\b[A-Z]+_[A-Z]+\b/.test(t);

function acts(s: RoomSummary, w: number, h: number, m: Measure): Section | null {
  if (!s.perAct || h < 80) return null;
  const aside = s.progress ? [`${s.progress.done} of ${s.value} built`, reportedCount(s.progress.reported ?? 0)].filter(Boolean).join(', ') : '';
  const head = headed('Beats per act', aside, w, m);
  return { kind: 'acts', title: head ? 'Beats per act' : '', aside: head ? aside : '', labels: actLabels(s.perAct.map((a) => a.label), w, m), h: Math.min(h - (head ? DETAIL.head : 0), 210) };
}

function splits(s: RoomSummary, w: number, h: number, m: Measure): Section[] {
  const out: Section[] = [];
  let left = h;
  for (const x of s.area.metrics) {
    const b = x.breakdown;
    if (!b || STATE_KEYS.some((k) => k in b)) continue;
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
  let left = H - DETAIL.top - Math.max(name.lines.length * name.lh + (fig ? 9 : 0), fig ? DETAIL.num + 2 : 0) - 4 - (on ? 19 : 10);
  const notes: Note[] = [];
  const note = (kind: Note['kind'], texts: readonly string[], maxLines: number, inset: number, extra: number) => {
    for (const t of texts) {
      const l = t ? wrap(t, kind === 'sub' ? NOTE_FACE : BOLD, w - inset, maxLines, m) : null;
      if (l && l.length * DETAIL.line + extra < left) { notes.push({ kind, lines: l }); left -= l.length * DETAIL.line + extra; return; }
    }
  };
  if (flags?.needs) note('needs', [NEEDS], 1, 30, 9);
  // A decision's failed check stands in no section below, and only a list of the game's own (or a room with no count) words its loss there.
  const fails = failingChecks(s);
  if (s.area.decisions?.failing) note('damage', [fails.count === 1 ? `${fails.names[0]} fails` : `${failsWords(fails.count)}: ${fails.names.slice(0, 2).join(', ')}${fails.count > 2 ? ` and ${fails.count - 2} more` : ''}`, failsWords(fails.count)], 2, 0, 5);
  if (s.area.damage && on && !s.area.contents) note('damage', damageSay(s.area.damage), 2, 0, 5);
  if (s.state === 'partial') note('partial', [s.isNot, s.isNotShort, 'Partial'], 2, CHIP + 14, 9);
  else if (!on) note('state', [s.honest.short ?? s.honest.word], 1, 18, 5);
  else if (!s.started || startedLine(s, fig?.unit).length) note('sub', subWordings(s), 2, 0, 5);
  left -= 6;
  return { name, fig, notes, sections: sections(s, w, left, m, on), bar: on && !!s.progress };
}

function sections(s: RoomSummary, w: number, h: number, m: Measure, on: boolean): DetailSpec['sections'] {
  if (!on) return reason(s, w, h, m).map((x) => ({ w, s: x }));
  const half = (w - DETAIL.gap) / 2, out: DetailSpec['sections'] = [];
  const add = (x: Section | null, width = w) => { if (x) out.push({ w: width, s: x }); return !!x; };
  if (s.area.contents) { for (const x of contentsSections(s, s.area.contents, w, h, m)) add(x); return out; }
  if (s.images.length) {
    const rest = entries(s), pics = (width: number) => picsSection(s.images, 'The game\u2019s own pictures', String(s.images.length), width, h, m);
    if (w >= 420 && rest.length > 1) {
      const p = pics(half * 1.2), pw = p?.kind === 'pics' ? Math.max(p.cols * (p.size + 6), p.title ? Math.min(half * 1.2, headWidth(p.title, p.aside, m)) : 0) : 0;
      add(p, pw);
      add(entriesSection('Without a picture', rest, w - pw - DETAIL.gap, h, m), w - pw - DETAIL.gap - 1);
    } else add(pics(w));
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
