/**
 * What a room's table shows beside the coverage columns, and which presentation a room opens in. Both are read from
 * the collection's own rows, never from a game or room id:
 *  - attribute columns: the fields a game's own collection names (`collection.columns`), else the short category fields most rows carry and that tell rows apart (rarity, tier, HP), so a
 *    value is scanned down a column instead of read out of a sentence;
 *  - `defaultMode`: acts for a story room, cards for a handful of records, pictures when the rows are pictures and
 *    coverage has next to nothing to compare, else the table.
 */
import type { Row } from '@/lib/floor/types';
import type { Entry, RoomIndex } from './catalog';
import { byName, cap, fieldText, label } from './text';

/** In the order the columns read. */
const ATTRIBUTE_KEYS = ['rarity', 'tier', 'type', 'kind', 'side', 'subtype', 'role', 'element', 'weapon', 'level', 'hp', 'body', 'family', 'surface', 'minRarity', 'manaCost'] as const;
/** Story kinds lead their row's line instead. */
const SKIP_KIND = new Set(['act', 'beat', 'quest', 'quest-beat']);

export interface AttributeColumn { key: string; label: string; width: number; numeric: boolean }

const scalar = (v: unknown): v is string | number => typeof v === 'number' || (typeof v === 'string' && v !== '');

/** The field columns worth a column: carried by most rows, more than one value, each value short. */
export function attributeColumns(idx: RoomIndex): AttributeColumn[] {
  const rows = idx.entries.map((d) => d.row);
  if (idx.hasActs || !rows.length) return [];
  const out: AttributeColumn[] = [];
  for (const key of idx.collection.columns ?? ATTRIBUTE_KEYS) {
    const values = rows.map((r) => r[key]).filter(scalar);
    if (values.length < rows.length * 0.6) continue;
    if (key === 'kind' && values.some((v) => SKIP_KIND.has(String(v)))) continue;
    const distinct = new Set(values.map(String));
    if (distinct.size < 2) continue;
    const longest = Math.max(...[...distinct].map((v) => v.length));
    if (longest > 22) continue;
    const numeric = values.every((v) => typeof v === 'number');
    const chars = Math.max(numeric ? 3 : longest, label(key).length + 2);
    out.push({ key, label: label(key), width: Math.min(150, Math.max(62, Math.round(chars * 7.6) + 24)), numeric });
  }
  return out;
}

/** As many of `cols` as fit in `room` px, in order. */
export function fitColumns(cols: readonly AttributeColumn[], room: number): AttributeColumn[] {
  let left = room;
  const out: AttributeColumn[] = [];
  for (const c of cols) {
    if (c.width > left) break;
    left -= c.width;
    out.push(c);
  }
  return out;
}

/** A row's line without the parts a column already shows ("Common · Weapon · Sword" beside Rarity and Type). */
export function lineWithout(sub: string, row: Row, cols: readonly AttributeColumn[]): string {
  if (!cols.length || !sub) return sub;
  const shown = new Set(cols.map((c) => String(row[c.key] ?? '').toLowerCase()));
  const parts = sub.split(' \u00B7 ');
  // "Hub / hub" beside a Type column says Hub three times.
  const said = (p: string) => p.toLowerCase().split(' / ').every((x) => shown.has(x) || shown.has(x.replace(/^tier /, '')));
  const rest = parts.filter((p) => !said(p));
  return rest.join(' \u00B7 ');
}

/** Rarity has an order of its own; every other text reads A to Z. */
const RARITY = ['common', 'magic', 'uncommon', 'rare', 'epic', 'legendary', 'unique'];

/** Compares two rows by a field; a row without the field sorts last in either direction. */
export function compareField(key: string, desc: boolean): (x: Entry, y: Entry) => number {
  const rank = (v: string) => RARITY.indexOf(v.toLowerCase());
  return (x, y) => {
    const a = x.row[key];
    const b = y.row[key];
    if (!scalar(a) || !scalar(b)) return Number(!scalar(a)) - Number(!scalar(b));
    let n: number;
    if (typeof a === 'number' && typeof b === 'number') n = a - b;
    else if (/rarity/i.test(key) && rank(String(a)) >= 0 && rank(String(b)) >= 0) n = rank(String(a)) - rank(String(b));
    else n = byName(String(a), String(b));
    return desc ? -n : n;
  };
}

/** What a sort puts first, pressed once and pressed again: a rarity has ranks, a number a size, a text its letters. */
const FIRST = {
  text: ['A to Z', 'Z to A'],
  numeric: ['lowest first', 'highest first'],
  rarity: ['most common first', 'rarest first'],
  coverage: ['gaps first', 'done first'],
} as const;
export type SortKind = keyof typeof FIRST;

export const sortKind = (a: { key: string; numeric: boolean }): SortKind => (/rarity/i.test(a.key) ? 'rarity' : a.numeric ? 'numeric' : 'text');
export const sortWords = (kind: SortKind, desc: boolean): string => FIRST[kind][desc ? 1 : 0];

export function attributeText(row: Row, key: string): string {
  const v = row[key];
  if (!scalar(v)) return '';
  // One token is a data value (`turret_gun`, `QuestGiver`): it reads as words.
  return typeof v === 'string' && /^[\w-]+$/.test(v) ? label(v) : cap(fieldText(v, key));
}

/** A filter's value as the room says it: an act by its name, a yes or no as one, a token (`quest-beat`) as words. */
export function filterWords(idx: RoomIndex, key: string, v: string): string {
  const act = /act$/i.test(key) ? idx.acts.find((d) => String(d.row.act) === v)?.name : undefined;
  if (act) return act;
  if (v === 'true' || v === 'false') return v === 'true' ? 'Yes' : 'No';
  return key !== 'origin' && /^[a-z][\w-]*$/i.test(v) ? label(v) : cap(fieldText(v, key));
}

/* ------------------------------------------------------------------ presentation */

/** Up to this many records a room shows cards: a table of three rows compares nothing. */
export const CARDS_UP_TO = 6;

export function picturesOf(idx: RoomIndex): number {
  return idx.entries.reduce((n, d) => n + (d.row.image ? 1 : 0), 0);
}

/** The rows are pictures: most carry one, and one column at most is measured. */
export function pictureFirst(idx: RoomIndex): boolean {
  return idx.entries.length > CARDS_UP_TO && picturesOf(idx) >= idx.entries.length * 0.5 && idx.measured.filter(Boolean).length <= 1;
}

export type Mode = 'entries' | 'patterns' | 'pictures' | 'cards' | 'acts';

export function defaultMode(idx: RoomIndex): Mode {
  // One or two acts are headings over their records, not an overview.
  if (idx.hasActs) return idx.acts.length > 2 ? 'acts' : 'entries';
  if (idx.entries.length <= CARDS_UP_TO) return 'cards';
  return pictureFirst(idx) ? 'pictures' : 'entries';
}

/** The presentations worth offering for this room, the default first; one alone means no switch. */
export function modesOf(idx: RoomIndex): Mode[] {
  const first = defaultMode(idx);
  const out: Mode[] = [first];
  if (idx.hasActs && first !== 'acts') out.push('acts');
  if (first !== 'entries') out.push('entries');
  if (first !== 'pictures' && picturesOf(idx) >= idx.entries.length * 0.5 && !idx.hasActs && first !== 'cards') out.push('pictures');
  if (first !== 'cards' && new Set(idx.entries.map((d) => d.sig)).size > 1) out.push('patterns');
  return out;
}
