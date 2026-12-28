/** What the Combat lab works out from the answer: words for a number, the order of the grid and how dark a cell is. Pure. */
import type { CombatResult, CombatValue } from '@/lib/floor/model/combat';

export type SortBy = 'name' | 'fastest' | 'slowest';

/** A number of seconds as short as it can be said: "0.4", "12", "0.05". Under a second in hundredths: 0.12 and 0.07 are not both 0.1. */
export const secs = (v: number): string => (v === 0 ? '0' : v < 0.005 ? '<0.01' : v < 1 ? String(Math.round(v * 100) / 100) : v < 100 ? String(Math.round(v * 10) / 10) : Math.round(v).toLocaleString('en-US'));

export const alive = (limit: number | null): string => (limit === null ? 'still alive when the time ran out' : `alive after ${secs(limit)} s`);

/** The whole of what one pair says, for a screen reader, a list and a message. */
export const sayValue = (v: CombatValue, limit: number | null): string => (v === null ? 'not measured' : v === 'alive' ? alive(limit) : `${secs(v)} ${secs(v) === '1' ? 'second' : 'seconds'}`);
export const shortValue = (v: CombatValue, limit: number | null): string => (v === null ? 'not measured' : v === 'alive' ? alive(limit) : `${secs(v)} s`);
/** What a cell shows: a number, the word "alive", or a dash for a pair nobody measured. */
export const cellWord = (v: CombatValue): string => (v === null ? '\u2013' : v === 'alive' ? 'alive' : secs(v));

/** Alive is slower than any number; a pair nobody measured has no place in an order. */
export const rank = (v: CombatValue): number | null => (v === null ? null : v === 'alive' ? Number.POSITIVE_INFINITY : v);

/** The middle of the measured values of a row or column; `null` when none is measured. */
export function median(values: readonly CombatValue[]): number | null {
  const n = values.map(rank).filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!n.length) return null;
  const mid = n.length >> 1;
  return n.length % 2 ? n[mid] : (n[mid - 1] + n[mid]) / 2;
}

/** By key, fastest or slowest first; not measured is always last; ties keep the order of the names. */
export function compareKeys(a: number | null, b: number | null, by: 'fastest' | 'slowest'): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return by === 'fastest' ? (a < b ? -1 : 1) : (a < b ? 1 : -1);
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The indexes of `names` in the order asked for. `keys`: what each one is sorted by, when not by name. */
export function order(names: readonly string[], by: SortBy, keys: (i: number) => number | null): number[] {
  const named = names.map((_, i) => i).sort((a, b) => byName.compare(names[a], names[b]));
  if (by === 'name') return named;
  const k = named.map(keys), at = new Map(named.map((i, n) => [i, k[n]]));
  return named.sort((a, b) => compareKeys(at.get(a) ?? null, at.get(b) ?? null, by));
}

/* ------------------------------------------------------------------ the shade */

export const SHADES = 5;
export interface Scale {
  /** The step, 1 to `SHADES`, of a number of this grid. */
  step: (v: number) => number;
  /** What each step holds, for the key; only the steps that have a number. */
  steps: { step: number; from: number; to: number }[];
}

/** Steps with about as many numbers each, so one very slow pair does not turn the rest into one colour. */
export function scaleOf(rows: readonly (readonly CombatValue[])[]): Scale {
  const n = rows.flat().filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
  const cuts = Array.from({ length: SHADES - 1 }, (_, i) => n[Math.floor(((i + 1) * n.length) / SHADES)] ?? 0);
  const step = (v: number) => 1 + cuts.filter((c) => v > c).length;
  const steps = new Map<number, { step: number; from: number; to: number }>();
  for (const v of n) {
    const s = step(v), got = steps.get(s);
    if (got) got.to = v; else steps.set(s, { step: s, from: v, to: v });
  }
  return { step, steps: [...steps.values()] };
}

/* ------------------------------------------------------------------ the test */

export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const day = (iso: string): string => DAY.format(new Date(iso));

/** A test run in a list of them; the day first, since a long name is cut off at its end. */
export const runLabel = (r: Pick<CombatResult, 'title' | 'ranAt'>): string => `${r.ranAt ? day(r.ranAt.iso) : 'No date'}: ${r.title}`;

/** The day of the run and who says so. Never the age of a file. */
export const dateWords = (ran: CombatResult['ranAt']): string =>
  (ran ? `Run on ${day(ran.iso)}, ${ran.from === 'file' ? 'as the result file says' : 'as the game\u2019s history says'}.` : 'The date of this test is not recorded.');

export function runsWords(r: Pick<CombatResult, 'runs' | 'middle'>): string {
  const kind = r.middle === 'median' ? 'the middle one' : r.middle === 'mean' ? 'the average' : null;
  if (!r.runs) return kind ? `Each number is ${kind} of the runs; the file does not say how many runs.` : 'The file does not say how many runs are behind a number.';
  const { least, most } = r.runs;
  const many = least === most ? count(least, 'run') : `${least} to ${most} runs`;
  return kind ? `Each number is ${kind} of ${many}.` : `${many} behind each number; the file does not say whether it is the middle one or the average.`;
}

export interface AlivePair { weapon: number; enemy: number }
export function alivePairs(rows: readonly (readonly CombatValue[])[]): AlivePair[] {
  return rows.flatMap((row, weapon) => row.flatMap((v, enemy) => (v === 'alive' ? [{ weapon, enemy }] : [])));
}

export interface Ranked { i: number; v: CombatValue }
/** The measured values, fastest first; the pairs nobody measured are counted apart. */
export function ranked(values: readonly CombatValue[]): { measured: Ranked[]; missing: number } {
  const measured = values.map((v, i) => ({ i, v })).filter((x) => x.v !== null).sort((a, b) => compareKeys(rank(a.v), rank(b.v), 'fastest'));
  return { measured, missing: values.length - measured.length };
}
