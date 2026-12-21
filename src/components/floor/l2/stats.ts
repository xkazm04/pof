/**
 * The numbers of an arms record or a combat sheet: the ones `units.ts` can name, in its reading order; what it cannot
 * name (engine ids, notes to programmers) stays with the whole record under Sources.
 */
import type { JsonValue } from '@/lib/floor/types';
import { arr, human, obj, str, type StatItem } from './parts';
import { ORDER, figure, partOf } from './units';

export { figure };
export type Rec = Record<string, JsonValue>;

/** A record's stat object: its own `stats`, else its combat sheet's, else the first unit's. */
export function statsOf(d: Rec): Rec {
  const sheet = obj(d.sheet);
  return obj(d.stats) ?? obj(sheet?.stats) ?? obj(obj(arr(sheet?.units)[0])?.stats) ?? {};
}

interface Named { key: string; part?: string; item: StatItem }

/** Every stat with a name, in reading order; a time given twice (ticks and seconds) once. */
function named(d: Rec): Named[] {
  const o = statsOf(d);
  const rank = (k: string) => ORDER.indexOf(partOf(k).key);
  return Object.entries(o).flatMap(([k, v]): Named[] => {
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return [];
    if (/_ticks$/.test(k) && o[k.replace(/_ticks$/, '_s')] !== undefined) return [];
    const item = figure(k, v);
    const { part } = partOf(k);
    return item ? [{ key: k, item, ...(part ? { part } : {}) }] : [];
  }).sort((a, b) => rank(a.key) - rank(b.key));
}

/** Up to `n` of the record's own figures, main ones first. */
export const numbers = (d: Rec, n = 99): StatItem[] => named(d).filter((x) => !x.part).slice(0, n).map((x) => x.item);

/** The figures of each part of a move that has its own ("In a duel"). */
export function partNumbers(d: Rec): { title: string; items: StatItem[] }[] {
  const out = new Map<string, StatItem[]>();
  for (const x of named(d)) if (x.part) out.set(x.part, [...(out.get(x.part) ?? []), x.item]);
  return [...out].map(([title, items]) => ({ title, items }));
}

/** What sort of thing it is, in the game's own classes. */
export function classOf(d: Rec): StatItem[] {
  const of = [['Element', d.element], ['Type', d.spellKind ?? d.subtype], ['Tier', d.tier], ['Rarity', d.rarity], ['Group', d.group], ['Archetype', obj(d.header)?.archetype]] as const;
  return of.flatMap(([label, v]) => (str(v) ? [{ label, value: human(str(v) ?? '') }] : []));
}

/** Display ratings from 0 to 100: how a creature compares, never numbers of the fight. */
const RATING: Readonly<Record<string, string>> = { HP: 'Health', ATK: 'Attack', DEF: 'Defence', SPD: 'Speed', INT: 'Intelligence' };
export const RATED = 'Ratings, 0 to 100';
export const ratingsOf = (d: Rec): StatItem[] =>
  Object.entries(obj(obj(d.sheet)?.ratings) ?? {}).flatMap(([label, v]) => (typeof v === 'number' ? [{ label: RATING[label] ?? label, value: String(v) }] : []));
