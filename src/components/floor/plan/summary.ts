/**
 * One honest room summary per L0 area (port of the prototype's `app/model.js` `summarize`). Nothing here invents a
 * number: an area that is not measured carries no value, no bar and no percent (`isAreaMeasured`).
 *
 * Not ported (Q0 S10, hard-coded content): the per-game `PROPOSED` areas (proposed areas are read-model areas with
 * state `proposed`), `UNIT` and `ISNOT` (units come from the metric's `unit`, else its label; "what it is not" from the
 * area's note), and `AREA_TO_NODE` (where a recorded problem shows is `blockers.ts`).
 */
import type { FloorShared } from '@/lib/floor/sharedNote';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';
import { AREA_STATE, isAreaMeasured, reportedCount, type AreaState, type StateLook } from '@/lib/floor/states';
import { symbolFor } from './symbols';

/** `unknown`: parts nobody has looked at yet; never counted as to do. `reported`: neither done nor to do (`states.ts`). */
export interface Progress { done: number; partial: number; todo: number; words: readonly [string, string, string]; missed?: boolean; unknown?: number; reported?: number }
export interface RoomImage { path: string; name: string; state?: 'done' | 'reported' | 'partial' | 'todo'; role?: string }

export interface RoomSummary {
  id: string;
  label: string;
  group: string;
  state: AreaState;
  honest: StateLook & { meaning: string };
  symbol: string;
  value?: number;
  valueText: string;
  unit: string;
  money: boolean;
  sub: string;
  /** Shorter wordings of `sub` for a narrow tile that must still say what is wrong; long to short. */
  short?: string[];
  isNot: string;
  isNotShort: string;
  progress?: Progress;
  /** Entries with any production step written, of all entries (a room of records). */
  started?: { n: number; of: number };
  images: RoomImage[];
  /** Pictures kept by Poof of a room that has none of the game's own: shown at Detail, and named as Poof's. */
  kept?: RoomImage[];
  size: number;
  note: string;
  source: string;
  early: boolean;
  perAct?: NonNullable<FloorL0Area['perAct']>;
  tech?: { met: number; missed: number };
  /** The room's entries were made for another game: its counts are not this game's progress. */
  shared?: FloorShared;
  area: FloorL0Area;
}

/** How much of a room of records exists at all ("1 of 32 started"); nothing to say for a single entry under way. */
export function startedWords(s: Pick<RoomSummary, 'started'>): string[] {
  if (!s.started) return [];
  const { n, of } = s.started;
  if (of === 1) return n ? [] : ['not started'];
  return n === of ? [`all ${of} started`] : n === 0 ? ['none started'] : [`${n} of ${of} started`];
}
export function fmt(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return '';
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('en-US');
  if (Math.round(n) !== n) return String(Math.round(n * 10) / 10);
  return String(n);
}

const SINGULAR: Readonly<Record<string, string>> = {
  entries: 'entry', pieces: 'piece', effects: 'effect', poses: 'pose', arenas: 'arena', families: 'family', scripts: 'script',
  places: 'place', props: 'prop', weapons: 'weapon', vehicles: 'vehicle', characters: 'character', indicators: 'indicator', beats: 'beat',
  checks: 'check', moves: 'move', tables: 'table', creatures: 'creature', abilities: 'ability', items: 'item', 'voiced lines': 'voiced line', flows: 'flow', changes: 'change',
  'authored quests': 'authored quest', 'combat-lab enemies': 'combat-lab enemy', 'lore entries': 'lore entry',
};
export function one(unit: string, n: number): string { return n === 1 && SINGULAR[unit] ? SINGULAR[unit] : unit; }
function noun(label: string | undefined, n: number): string {
  const l = (label ?? '').toLowerCase();
  if (l === 'entities') return n === 1 ? 'entry' : 'entries';
  return one(l, n);
}

/** A decision area's state in words ("design still open"); never a number. Says no more than the room's note (`designNote`). */
export function decisionWords(d: FloorL0Area['decisions']): string {
  if (!d) return 'design not started';
  const c = (k: string) => d.counts[k] ?? 0;
  const settled = c('confirmed') + c('locked') + c('evidenced') + c('na');
  if (c('blocked')) return 'design blocked';
  if (c('open') || c('asked')) return 'design still open';
  if (settled >= d.dimensions) return 'design confirmed';
  if (settled > 0) return 'design confirmed in part';
  return 'design drafted, waits for you';
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const bd = (b: Record<string, number> | undefined, k: string) => b?.[k] ?? 0;
/** The keys of a breakdown that splits entries by how far they are; any other breakdown names its own groups. */
export const STATE_KEYS: readonly string[] = ['done', 'reported', 'partial', 'todo', 'na', 'unknown'];
const failWords = (n: number) => (n === 1 ? '1 check fails' : `${n} checks fail`);
const firstClause = (t: string) => t.split(/[;:(]/)[0].trim();

function blank(a: FloorL0Area): RoomSummary {
  return {
    id: a.id, label: a.label, group: a.group, state: a.state, honest: AREA_STATE[a.state], symbol: symbolFor(a),
    valueText: '', unit: '', money: false, sub: '', isNot: '', isNotShort: '', images: [], size: 0,
    note: a.note ?? '', source: a.source ?? '', early: false, area: a, ...(a.shared ? { shared: a.shared } : {}),
  };
}

/**
 * The game's own pictures an area carries (inventory items and roster). With an `images` map a game path is served
 * under its mapped path (and an unmapped one is not shown); without one the game path itself goes to the media route.
 */
function images(a: FloorL0Area, served: FloorL0['images']): RoomImage[] {
  const out: RoomImage[] = [];
  const pathOf = (img: string | undefined) => (img ? (served ? served[img] : img) : undefined);
  for (const it of a.items ?? []) {
    const p = pathOf(it.image);
    if (p) out.push({ path: p, name: it.name, state: it.state });
  }
  for (const r of a.roster ?? []) {
    const p = pathOf(r.image);
    if (p) out.push({ path: p, name: r.name, role: r.role });
  }
  for (const x of a.contents?.shots ?? []) {
    const p = x.poof ? undefined : pathOf(x.path);
    if (p) out.push({ path: p, name: x.name });
  }
  return out;
}

export function summarize(a: FloorL0Area, served: FloorL0['images']): RoomSummary {
  const s = blank(a);
  const m = a.metrics;
  if (a.state === 'no-source') { s.sub = 'nothing measures it yet'; return s; }
  if (a.state === 'not-in-genre') { s.sub = 'deliberately absent'; return s; }
  if (a.state === 'decision-only') { s.sub = decisionWords(a.decisions); return s; }
  if (a.state === 'proposed') { s.sub = 'proposed, no number yet'; return s; }
  s.images = images(a, served);
  if (!s.images.length) {
    const poofs = (a.contents?.shots ?? []).flatMap((x) => { const p = x.poof ? (served ? served[x.path] : x.path) : undefined; return p ? [{ path: p, name: x.name }] : []; });
    if (poofs.length) s.kept = poofs;
  }
  const targets = m.filter((x) => num(x.target) !== undefined);
  // The checks a game runs on itself (`read/ownChecks`): one that passed on another version says nothing about it now.
  // One that says pass and counted nothing (`unverifiable`) says nothing at all.
  const checks = m.filter((x) => x.kind === 'check'), before = checks.filter((x) => x.value === 'passed before').length;
  const empty = checks.filter((x) => x.value === 'unverifiable').length, unsaid = before + empty;
  // A lore room (the read model's codex area): a count of entries and the share of their facets the lore document writes.
  const facets = m.find((x) => x.unit === '%' && x.breakdown?.written !== undefined);

  if (facets && num(m[0]?.value) !== undefined && m[0] !== facets) {
    const v = num(m[0].value) ?? 0;
    const f = facets.breakdown;
    s.value = v; s.unit = m[0].label.toLowerCase(); s.size = bd(m[0].breakdown, 'characters') || v;
    // The area's own note says it ("31% of details written (183 of 598, 166 started)"); its first sentence, never a count.
    s.sub = (a.note ?? '').split(';')[0].trim() || `${num(facets.value) ?? 0}% of details written`;
    s.progress = { done: bd(f, 'written'), partial: bd(f, 'started'), todo: bd(f, 'not written'), words: ['written', 'started', 'not written'], ...(bd(f, 'not known') ? { unknown: bd(f, 'not known') } : {}) };
  } else if (targets.length && a.state === 'measured') {
    let met = 0;
    let missed = 0;
    let fails = 0;
    for (const x of m) {
      const v = num(x.value);
      const t = num(x.target);
      if (v !== undefined && t !== undefined) {
        if (x.better === 'lower' ? v <= t : v >= t) met++; else missed++;
      } else if (x.value === 'fail') fails++;
    }
    s.value = s.size = m.filter((x) => x.kind !== 'alert').length; s.unit = 'indicators';
    const words = missed ? `${missed} of ${met + missed} targets missed` : met ? `${met === 1 || fails ? '' : 'all '}${met} ${met === 1 ? 'target' : 'targets'} met` : fails ? '' : 'recorded, no targets';
    // Beside a failing check nothing says that all is met, and the check stands first when no target is missed.
    s.sub = (missed ? [words, fails ? failWords(fails) : ''] : [fails ? failWords(fails) : '', words]).filter(Boolean).join(' \u00B7 ');
    if (fails) s.short = [...(missed ? [`${missed} missed \u00B7 ${failWords(fails)}`] : []), failWords(fails)];
    s.progress = { done: met, partial: 0, todo: missed + fails, words: ['met', '', 'missed'], missed: true };
    s.tech = { met, missed };
  } else if (checks.length && m.every((x) => x.kind === 'check' || x.kind === 'alert')) {
    const passed = checks.filter((x) => x.value === 'pass').length;
    s.value = s.size = checks.length; s.unit = 'checks';
    s.sub = passed ? `${passed} of ${checks.length} passed` : '';
    s.progress = { done: passed, partial: 0, todo: checks.length - passed - unsaid, words: ['passed', '', 'failed'], missed: true, ...(unsaid ? { unknown: unsaid } : {}) };
  } else if (a.decisions && !m.length && a.state === 'measured') {
    const c = (k: string) => a.decisions?.counts[k] ?? 0;
    const settled = c('confirmed') + c('locked') + c('evidenced') + c('na'), n = a.decisions.dimensions;
    s.value = n; s.unit = n === 1 ? 'decision' : 'decisions'; s.size = n; s.sub = `${settled} of ${n} settled`;
    s.progress = { done: settled, partial: c('proposed'), todo: c('open') + c('asked') + c('blocked'), words: ['settled', 'proposed', 'open'] };
  } else if (m[0]?.label === 'entities' && num(m[0].value) !== undefined) {
    // A catalog room: its records, and how many of them have any production step written.
    const v = num(m[0].value) ?? 0, started = m[0].breakdown?.started;
    s.value = v; s.unit = noun(m[0].label, v); s.size = v; s.early = v === 1;
    if (v && started !== undefined) s.started = { n: started, of: v };
    s.sub = !v ? 'nothing written yet' : s.started ? startedWords(s)[0] ?? 'started' : 'count only, no status source';
  } else if (a.perAct) {
    const beats = m.find((x) => x.label === 'beats');
    const acts = m.find((x) => x.label === 'acts');
    const bv = num(beats?.value);
    if (beats && bv !== undefined) {
      const b = beats.breakdown;
      const av = num(acts?.value);
      s.value = bv; s.unit = 'beats'; s.size = bv;
      const said = bd(b, 'reported');
      s.sub = [`${av !== undefined ? `${av} ${av === 1 ? 'act' : 'acts'} \u00B7 ` : ''}${bd(b, 'done')} built`, reportedCount(said)].filter(Boolean).join(' \u00B7 ');
      s.progress = { done: bd(b, 'done'), partial: bd(b, 'partial'), todo: bd(b, 'todo'), words: ['built', 'partial', 'missing'], ...(said ? { reported: said } : {}) };
      if (said) s.short = [reportedCount(said)];
      s.perAct = a.perAct;
    }
  } else if (a.roster && num(m[0]?.value) !== undefined) {
    let d = 0, p = 0, td = 0, said = 0;
    for (const x of m.slice(1)) { d += bd(x.breakdown, 'done'); p += bd(x.breakdown, 'partial'); td += bd(x.breakdown, 'todo'); said += bd(x.breakdown, 'reported'); }
    const v = num(m[0].value) ?? 0;
    s.value = v; s.unit = 'characters'; s.size = v;
    s.progress = { done: d, partial: p, todo: td, words: ['done', 'partial', 'missing'], ...(said ? { reported: said } : {}) };
    s.sub = [`${d} of ${d + p + td + said} art, motion and sound items done`, reportedCount(said)].filter(Boolean).join(' \u00B7 ');
    if (said) s.short = [reportedCount(said)];
  } else if (m[0]?.label === 'achievements authored' && m[0].breakdown && num(m[0].value) !== undefined) {
    // Only a proven one is done; a report of built is reported done, and a wired one is under way.
    const b = m[0].breakdown, v = num(m[0].value) ?? 0, proven = bd(b, 'proven'), todo = bd(b, 'not built'), said = bd(b, 'reported built');
    s.value = v; s.size = v; s.unit = 'achievements';
    s.progress = { done: proven, partial: v - proven - todo - said, todo, words: ['proven', 'not proven', 'not built'], ...(said ? { reported: said } : {}) };
    s.sub = [`${proven} of ${v} proven`, reportedCount(said)].filter(Boolean).join(' \u00B7 ');
    if (said) s.short = [reportedCount(said)];
  } else if (m[0]?.breakdown && STATE_KEYS.some((k) => m[0].breakdown?.[k] !== undefined) && num(m[0].value) !== undefined) {
    const b = m[0].breakdown;
    const v = num(m[0].value) ?? 0;
    const lab = m[0].label.toLowerCase();
    s.value = v; s.size = v;
    s.unit = m[0].unit ?? (lab.length <= 12 ? lab : 'entries');
    s.progress = { done: bd(b, 'done'), partial: bd(b, 'partial'), todo: bd(b, 'todo'), words: ['done', 'partial', 'missing'], ...(bd(b, 'unknown') ? { unknown: bd(b, 'unknown') } : {}), ...(bd(b, 'reported') ? { reported: bd(b, 'reported') } : {}) };
    const said = reportedCount(bd(b, 'reported'));
    // "Of" counts only what applies: what is not needed is no part of the whole.
    const applies = v - bd(b, 'na'), graded = bd(b, 'done') + bd(b, 'reported') + bd(b, 'partial') + bd(b, 'todo');
    s.sub = v && applies <= 0 ? (v === 1 ? 'not needed' : `all ${v} not needed`) : !graded && a.contents ? 'none graded' : [`${bd(b, 'done')} of ${applies} done`, said].filter(Boolean).join(' \u00B7 ');
    if (said) s.short = [said];
  } else if (a.state === 'partial') {
    const v = num(m[0]?.value);
    if (v !== undefined) {
      s.value = v; s.money = m[0].unit === 'USD'; s.unit = s.money ? 'USD, all games' : m[0].label; s.size = 12; s.sub = m[0].label;
    } else s.sub = 'not counted';
  } else if (m.length) {
    const lead = m[0];
    const lv = num(lead.value);
    const second = num(m[1]?.value);
    // Only counts of one thing are added, and the reader says what a metric counts.
    const same = lead.counts ? m.filter((x) => x.counts === lead.counts && num(x.value) !== undefined) : [];
    if (lv !== undefined && second !== undefined && m[1].label === 'proven') {
      s.value = lv; s.unit = 'voiced lines'; s.size = lv; s.sub = lead.note ?? '';
      s.progress = { done: second, partial: 0, todo: lv - second, words: ['proven', '', 'not proven'] };
    } else if (lv !== undefined && second !== undefined && m[1].of !== undefined) {
      s.value = lv; s.unit = noun(lead.label, lv); s.size = lv; s.sub = `${second} of ${m[1].of} ${m[1].label.toLowerCase()}`;
    } else if (lv !== undefined && same.length > 1) {
      const say = (x: (typeof m)[number]) => `${x.value} ${x.label}`;
      // A metric the reader marks as an alert is something lost: a narrow tile says it before anything else.
      const alerts = m.filter((x) => x.kind === 'alert').map(say);
      s.value = same.reduce((n, x) => n + (num(x.value) ?? 0), 0); s.unit = lead.counts ?? ''; s.size = s.value;
      s.sub = [...same, ...m.filter((x) => !x.counts && x.kind === 'alert')].map(say).join(' \u00B7 ');
      if (alerts.length) s.short = [alerts.join(' \u00B7 ')];
    } else if (lv !== undefined && second !== undefined && !lead.breakdown && !m[1].breakdown) {
      if (lead.unit || m[1].unit) { s.value = m.length; s.unit = 'indicators'; s.size = m.length; s.sub = 'recorded, no targets'; }
      else { s.value = lv; s.unit = noun(lead.label, lv); s.size = lv; s.sub = `${second} ${m[1].label}`; }
    } else if (lv !== undefined) {
      s.value = lv; s.unit = lead.unit ?? noun(lead.label, lv); s.size = lv;
      // A quest room says how final its voices are, in the sentence its rows and pages use.
      const voices = m.find((x) => x.label === 'dialogue lines')?.note;
      s.sub = voices ? voices.replace(/\.$/, '') : a.contents ? (a.damage ? 'could not be read' : 'none graded') : lead.breakdown ? Object.entries(lead.breakdown).map(([k, n]) => `${n} in ${k.replace(/^act/, 'act ')}`).join(' \u00B7 ') : 'count only, no status source';
    }
  }
  // A failing check is counted on the tile whatever it is called (the targets branch has worded its own).
  const fails = s.tech ? 0 : m.filter((x) => x.value === 'fail').length;
  if (fails) { s.sub = [failWords(fails), s.sub].filter(Boolean).join(' \u00B7 '); s.short = [failWords(fails)]; }
  if (unsaid) {
    const rest = [before ? `${before} passed before, may not now` : '', empty ? `${empty} unverifiable` : ''].filter(Boolean).join(' \u00B7 ');
    s.short = s.sub ? [...(s.short ?? []), s.sub, ...(s.short ? [] : [s.sub.split(' \u00B7 ')[0]])] : [before ? 'passed before, may not now' : 'unverifiable'];
    s.sub = [s.sub, rest].filter(Boolean).join(' \u00B7 ');
  }
  if (a.state === 'partial') {
    // What the partial area really is, in its own note's words (the prototype's per-id ISNOT table is not ported).
    const clause = firstClause(a.note ?? '');
    s.isNot = clause ? clause.charAt(0).toUpperCase() + clause.slice(1) : 'Not what the name promises';
    // A tight tile says the part before the first comma, whole; never half a sentence.
    s.isNotShort = s.isNot.split(',')[0].trim();
  }
  if (s.value !== undefined && !/^of /.test(s.unit)) s.unit = one(s.unit, s.value);
  s.valueText = s.value === undefined ? '' : s.money ? `$${Math.round(s.value).toLocaleString('en-US')}` : fmt(s.value);
  return s;
}

export function census(sums: readonly RoomSummary[]): Record<AreaState, number> {
  const c: Record<AreaState, number> = { measured: 0, partial: 0, 'decision-only': 0, 'no-source': 0, 'not-in-genre': 0, proposed: 0 };
  for (const s of sums) c[s.state]++;
  return c;
}

export { isAreaMeasured };
