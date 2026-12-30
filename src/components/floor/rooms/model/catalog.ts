/**
 * One room's collection, indexed once (the prototype's `catalog.js` `indexArea`, rows only): each row becomes an
 * `Entry` with its owner-facet states, its gap/unknown flags, its pattern signature and a prepared search haystack.
 * Built once per collection (memoised by the caller), so a keystroke only runs the compiled matcher over the index
 * (Q0 risk 4: the prototype rebuilt the whole table per keystroke).
 */
import type { Facet, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { isGap, normalizeState, rollupCoverage, type CoverageState } from '@/lib/floor/states';
import { norm } from './text';

/** Row fields a filter or a `field:value` search may name (the prototype's `filterKeys`). */
export const FILTER_KEYS = ('type subtype rarity tier family class area zone category element kind group side status role faction '
  + 'difficulty act acts state origin lifecycle equip minRarity itemTypes levelRange designStatus body weapon signature weaponKind '
  + 'damageType block trigger hidden speaker lineClass quest unlockAct level itemLevel').split(' ');

/** A field a game's own collection names is a filter while its values are few words, not numbers or sentences. */
const FILTER_VALUES = 24;
function filterKeysOf(c: FloorL1): readonly string[] {
  const own = (c.columns ?? []).filter((k) => !FILTER_KEYS.includes(k) && c.rows.every((r) => typeof r[k] !== 'number') && new Set(c.rows.map((r) => r[k])).size <= FILTER_VALUES);
  return own.length ? [...own, ...FILTER_KEYS] : FILTER_KEYS;
}

export interface Entry {
  /** Position in the collection's rows. */
  index: number;
  id: string;
  name: string;
  sub: string;
  row: Row;
  /** One state per owner facet, in facet order. */
  states: L1Coverage[];
  /** The pattern signature: one letter per owner facet. */
  sig: string;
  gap: boolean;
  unsure: boolean;
  any: boolean;
  /** How far the record as a whole is, where the reader says so (a game's own records): what its tile and page say. */
  record?: L1Coverage;
  /** Its stored content can not be read. It is not merely unknown: it is in view, first. */
  damaged: boolean;
  /** A Diablo I reference row: values only, do not ship. */
  ref: boolean;
  fields: Record<string, string[]>;
  nn: string;
  code: string;
  mid: string;
  tail: string;
  tight: string;
  search: string;
}

export interface RoomIndex {
  collection: FloorL1;
  /** The columns: the owner facets, or (a collection with none) its production steps. */
  fs: Facet[];
  /** Per column: at least one row carries a measured state (else every cell would only say Unknown). */
  measured: boolean[];
  /** Raw production steps, shown as the Pipeline spark. */
  steps: Facet[];
  entries: Entry[];
  /** Story collections: the act rows, and everything that is not an act. */
  acts: Entry[];
  storyEntries: Entry[];
  hasActs: boolean;
  /** Records with a measured gap (a story room counts its beats and quests, not the acts that roll them up). */
  gaps: number;
  refs: number;
  /** Filterable fields with more than one value, values sorted. */
  options: [string, string[]][];
  /** Every record ordered by progress, facet by facet (done first): the coverage strip's x axis. */
  scan: Entry[];
}

export const isRowGap = (s: L1Coverage | undefined): boolean => s !== undefined && isGap(normalizeState(s));
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function cover(row: Row, key: string): L1Coverage {
  return row.coverage[key] ?? 'unknown';
}

function entryOf(row: Row, index: number, fs: readonly Facet[], keys: readonly string[]): Entry {
  const ref = row.origin === 'diablo1-ingest';
  const states = fs.map((f) => cover(row, f.key));
  const fields: Record<string, string[]> = {};
  for (const k of keys) {
    const v = row[k];
    if (v === undefined || v === null) continue;
    fields[k.toLowerCase()] = (Array.isArray(v) ? v : [v]).map((x) => norm(x));
  }
  // Never the id: an internal key is not a description (it stays searchable through `code`).
  const sub = text(row.subtitle) || text(row.role) || text(row.description);
  const more = [row.tags, row.beat, row.category, row.key].flat().filter((x) => typeof x === 'string').join(' ');
  const nn = norm(row.name);
  const mid = norm([sub, ...Object.values(fields).flat(), more, ref ? 'diablo i reference' : ''].join(' '));
  const tail = norm([row.description, row.text, row.body, row.question, row.note, row.iconBrief, row.provenance].map(text).join(' '));
  const code = norm(typeof row.code === 'string' ? `${row.code} ${row.id}` : row.id);
  const tight = nn.replace(/ /g, '');
  const damaged = row.unreadable === true;
  const record = typeof row.record === 'string' ? (row.record as L1Coverage) : undefined;
  return {
    index, id: row.id, name: row.name, sub, row, states, record, damaged,
    sig: states.map((s) => s[0]).join(''),
    // A step nobody reported on leaves the record unfinished, also where no record has a report of that step.
    gap: damaged || (record ? isRowGap(record) : states.some(isRowGap)),
    unsure: !damaged && (record ? record === 'unknown' : states.includes('unknown')),
    any: states.some((s) => s !== 'n/a' && s !== 'unknown'),
    ref, fields, nn, code, mid, tail, tight,
    search: ` ${[nn, code, mid, tail, tight, ...row.searchWords?.map(norm) ?? []].join(' ')}`,
  };
}

/** Progress order of a state: what exists reads first, so every strip track fills from the left. */
export const STATE_RANK: Readonly<Record<L1Coverage, number>> = { done: 0, reported: 1, partial: 2, missing: 3, unknown: 4, 'n/a': 5 };

function byProgress(entries: readonly Entry[]): Entry[] {
  const key = new Map(entries.map((d) => [d, d.states.map((s) => STATE_RANK[s]).join('')]));
  const of = (d: Entry) => key.get(d) ?? '';
  return [...entries].sort((x, y) => (of(x) < of(y) ? -1 : of(x) > of(y) ? 1 : x.index - y.index));
}

/** Index a collection. Pure; the caller memoises it per collection object. */
export function indexRoom(collection: FloorL1): RoomIndex {
  const owner = collection.facets.filter((f) => f.group !== 'step');
  const stepFacets = collection.facets.filter((f) => f.group === 'step');
  const fs = owner.length ? owner : stepFacets;
  const steps = owner.length ? stepFacets : [];
  const keys = filterKeysOf(collection);
  const entries = collection.rows.map((r, i) => entryOf(r, i, fs, keys));
  const hasActs = entries.some((d) => d.row.kind === 'act');
  const storyEntries = hasActs ? entries.filter((d) => d.row.kind !== 'act') : entries;
  // The acts head the list and are never rows of it: a choice only they hold would empty it.
  const options = new Map<string, Set<string>>();
  for (const { row: r } of storyEntries) {
    for (const k of keys) {
      const v = r[k];
      if (v === undefined || v === null) continue;
      const set = options.get(k) ?? new Set<string>();
      for (const x of Array.isArray(v) ? v : [v]) set.add(String(x));
      options.set(k, set);
    }
  }
  const measured = fs.map((_, i) => entries.some((d) => d.states[i] !== 'unknown' && d.states[i] !== 'n/a'));
  // A column nothing measures is the room's fact (the mast names it), not every record's: only a hole in a measured
  // column makes a record unknown.
  if (measured.includes(true)) for (const d of entries) if (!d.record && !d.damaged) d.unsure = d.states.some((s, i) => s === 'unknown' && measured[i]);
  return {
    collection, fs, steps, entries, hasActs,
    measured,
    acts: hasActs ? entries.filter((d) => d.row.kind === 'act') : [],
    storyEntries,
    gaps: storyEntries.filter((d) => d.gap).length,
    refs: entries.filter((d) => d.ref).length,
    options: [...options].filter(([, v]) => v.size > 1).map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))]),
    scan: fs.length ? byProgress(storyEntries) : [],
  };
}

/** An entry's states rolled up into one (an act's beats, a sequence chip). */
export function rollupEntry(d: Entry): CoverageState {
  return rollupCoverage(d.states.map((s) => normalizeState(s)));
}

/* ------------------------------------------------------------------ search */

const STATE_TERMS = ['missing', 'partial', 'done', 'reported', 'unknown', 'n/a'];

/**
 * Compiles a room search (the prototype's `compile`): words match names first, then codes, fields and long text;
 * `missing:art`, `incomplete:any`, `rarity:rare`, `has:image` and quoted values narrow it. Returns a scorer:
 * -1 = no match, otherwise a relevance score. `own`: the fields the collection names itself.
 */
export function compileSearch(q: string, fs: readonly Facet[], own: readonly string[] = []): (d: Entry) => number {
  const predicates: ((d: Entry) => boolean)[] = [];
  const tokens: string[] = [];
  for (const raw of q.toLowerCase().match(/(?:[^\s"\u201C\u201D]+|"[^"]*"|\u201C[^\u201D]*\u201D)+/g) ?? []) {
    const term = raw.replace(/["\u201C\u201D]/g, '');
    const m = /^([a-z][\w-]*):(.+)$/.exec(term);
    if (m) {
      const [, k, rawV] = m;
      const v = norm(rawV);
      const flat = v.replace(/ /g, '');
      if (STATE_TERMS.includes(k) || k === 'incomplete') {
        predicates.push((d) => fs.some((f) => (['any', 'all', ''].includes(v) || norm(f.key).replace(/ /g, '') === flat || norm(f.label) === v)
          && (k === 'incomplete' ? isRowGap(d.row.coverage[f.key]) : d.row.coverage[f.key] === k))
          || (k === 'incomplete' && ['any', 'all', ''].includes(v) && d.gap));
        continue;
      }
      if (k === 'has' && v === 'image') { predicates.push((d) => Boolean(d.row.image)); continue; }
      if (FILTER_KEYS.some((f) => f.toLowerCase() === k) || own.some((f) => f.toLowerCase() === k)) { predicates.push((d) => Boolean(d.fields[k]?.includes(v))); continue; }
    }
    if (term === 'incomplete') { predicates.push((d) => d.gap); continue; }
    if (term === 'unknown') { predicates.push((d) => d.unsure); continue; }
    if (term === 'missing' || term === 'partial' || term === 'done' || term === 'reported') { predicates.push((d) => d.states.includes(term)); continue; }
    if (term === 'complete') { predicates.push((d) => d.any && !d.gap && !d.unsure && !d.states.includes('reported')); continue; }
    tokens.push(...norm(term).split(' ').filter(Boolean));
  }
  const phrase = tokens.join(' ');
  return (d) => {
    for (const test of predicates) if (!test(d)) return -1;
    let score = 0;
    for (const w of tokens) {
      if (!d.search.includes(w)) return -1;
      score += d.nn === w || d.tight === w ? 100 : d.nn.startsWith(w) ? 68 : d.nn.includes(` ${w}`) ? 48 : d.nn.includes(w) ? 36
        : d.code.startsWith(w) ? 25 : d.mid.includes(w) ? 20 : d.tail.includes(w) ? 11 : 4;
    }
    if (phrase) score += d.nn === phrase ? 130 : d.code === phrase ? 122 : d.nn.startsWith(phrase) ? 42 : d.nn.includes(phrase) ? 22 : 0;
    return score;
  };
}

/* ------------------------------------------------------------------ filters */

/** Active filters: `@<facet>` = a coverage state or `gap`; `picture` = yes/no; any other key = a field value. */
export type Filters = Readonly<Record<string, string>>;

export function passes(d: Entry, filters: Filters): boolean {
  for (const [k, v] of Object.entries(filters)) {
    if (k.startsWith('@')) {
      const s = d.row.coverage[k.slice(1)];
      if (v === 'gap' ? !isRowGap(s) : s !== v) return false;
    } else if (k === 'picture') {
      if (Boolean(d.row.image) !== (v === 'yes')) return false;
    } else {
      const x = d.row[k];
      if (!(Array.isArray(x) ? x : [x]).map(String).includes(v)) return false;
    }
  }
  return true;
}
