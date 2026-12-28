/**
 * The test on screen against the one before it, or against the run the owner picks, pair by pair. Pure. It says a difference only where both files say enough: a pair one of them did not measure is not compared, and an enemy that stayed alive in one test only counts when the
 * other number lies within the time that fight was given. Which test ran first comes from their dates, never from a list's order.
 * Why two tests differ is not known here (the game was changed, or the test was set up otherwise), so no word claims it.
 */
import type { CombatResult, CombatValue } from '@/lib/floor/model/combat';
import { cellWord, count, day, shortValue } from './model';

export type Way = 'faster' | 'slower';
/** One pair in the test compared with: what it said, in words, and what became of it. `unsure`: the two can not be compared. */
export interface PairBefore { was: string; way: Way | 'same' | 'unsure' }
export interface PairChange {
  weapon: number;
  enemy: number;
  way: Way;
  was: string;
  /** The seconds between the two; an enemy that stayed alive counts as the time its fight was given. */
  by: number;
}
export interface ViewChanges {
  /** Pairs measured in both tests. */
  pairs: number;
  /** How many of them can not be compared. */
  unsure: number;
  /** The largest difference first. */
  changes: readonly PairChange[];
  /** By the places of the weapon and the enemy in the test on screen; `null` when one of the tests did not measure the pair. */
  pair: (weapon: number, enemy: number) => PairBefore | null;
}
export interface Compared {
  before: CombatResult;
  /** By the id of each way of measuring both tests have. */
  views: ReadonlyMap<string, ViewChanges>;
}

const within = (v: number, limit: number | null): boolean => limit !== null && v <= limit;
/** Two numbers on either side of a rounding are no change: at least half of the last digit shown lies between them. */
const apart = (a: number, b: number): boolean => Math.abs(a - b) >= (Math.min(a, b) < 1 ? 0.005 : Math.max(a, b) < 100 ? 0.05 : 0.5);

function wayOf(was: CombatValue, wasLimit: number | null, now: CombatValue, nowLimit: number | null): PairBefore['way'] | null {
  if (was === null || now === null) return null;
  if (was === 'alive') return now === 'alive' ? 'same' : within(now, wasLimit) ? 'faster' : 'unsure';
  if (now === 'alive') return within(was, nowLimit) ? 'slower' : 'unsure';
  return cellWord(was) === cellWord(now) || !apart(was, now) ? 'same' : now < was ? 'faster' : 'slower';
}

/** Whether `a` ran before `b`; `null` when nobody can tell: no date, the same time, or the same day and one names only the day. */
export function ranBefore(a: CombatResult, b: CombatResult): boolean | null {
  if (!a.ranAt || !b.ranAt) return null;
  const [x, y] = [a, b].map((r) => new Date(r.ranAt!.iso).toISOString());
  const dayOnly = (iso: string) => iso.endsWith('T00:00:00.000Z');
  return x === y || (x.slice(0, 10) === y.slice(0, 10) && (dayOnly(x) || dayOnly(y))) ? null : x < y;
}

function compare(now: CombatResult, was: CombatResult): Compared | null {
  const wAt = new Map(was.weapons.map((x, i) => [x.id, i])), eAt = new Map(was.enemies.map((x, i) => [x.id, i]));
  const down = now.weapons.map((x) => wAt.get(x.id)), across = now.enemies.map((x) => eAt.get(x.id));
  const seconds = (v: CombatValue, limit: number | null) => (v === 'alive' ? limit ?? 0 : v ?? 0);
  const views = new Map<string, ViewChanges>();
  for (const v of now.views) {
    // By its words: one file says "rear" where another says "behind".
    const old = was.views.find((x) => x.label === v.label);
    if (!old) continue;
    const before = (w: number, e: number): CombatValue => { const r = down[w], c = across[e]; return r === undefined || c === undefined ? null : old.rows[r][c]; };
    const pair = (w: number, e: number): PairBefore | null => {
      const a = before(w, e), way = wayOf(a, was.limit, v.rows[w][e], now.limit);
      return way && { was: shortValue(a, was.limit), way };
    };
    let pairs = 0, unsure = 0;
    const changes: PairChange[] = [];
    v.rows.forEach((row, weapon) => row.forEach((value, enemy) => {
      const b = pair(weapon, enemy);
      if (!b) return;
      pairs++;
      if (b.way === 'unsure') unsure++;
      else if (b.way !== 'same') changes.push({ weapon, enemy, way: b.way, was: b.was, by: Math.abs(seconds(before(weapon, enemy), was.limit) - seconds(value, now.limit)) });
    }));
    if (pairs) views.set(v.id, { pairs, unsure, changes: changes.sort((a, b) => b.by - a.by), pair });
  }
  return views.size ? { before: was, views } : null;
}

const pairsOf = (c: Compared): number => [...c.views.values()].reduce((n, v) => n + v.pairs, 0);

export interface Comparisons {
  /** The runs the owner can set the shown one against: every other with a pair of it, unless that one is known to be newer. */
  others: readonly CombatResult[];
  /** What is compared now; `'unknown'`: another test has the same pairs, and nobody can tell which ran first. `null`: nothing. */
  with: Compared | 'unknown' | null;
}

/**
 * `choice`: the id of the run the owner picked, `''` for none, `null` for the test before this one: the newest earlier one that
 * shares at least half as many pairs as any earlier one, so a short run of one weapon in between does not hide the full one.
 */
export function comparisons(results: readonly CombatResult[], shown: CombatResult, choice: string | null = null): Comparisons {
  const found = results.filter((r) => r !== shown).flatMap((r) => { const c = compare(shown, r); return c ? [{ c, first: ranBefore(r, shown) }] : []; })
    .filter((o) => o.first !== false);
  const others = found.map((o) => o.c.before), picked = found.find((o) => o.c.before.id === choice)?.c;
  if (picked || choice === '') return { others, with: picked ?? null };
  const at = (c: Compared) => Date.parse(c.before.ranAt!.iso);
  const earlier = found.filter((o) => o.first).map((o) => o.c).sort((a, b) => at(b) - at(a));
  const most = Math.max(0, ...earlier.map(pairsOf));
  return { others, with: earlier.find((c) => pairsOf(c) * 2 >= most) ?? (found.length ? 'unknown' : null) };
}

/* ------------------------------------------------------------------ in words */

export const testOf = (r: CombatResult): string => `the test of ${r.ranAt ? day(r.ranAt.iso) : 'an unknown day'}`;

export function changeWords(v: ViewChanges): string {
  const n = (way: Way) => v.changes.filter((c) => c.way === way).length, faster = n('faster'), slower = n('slower');
  const both = [faster ? `${faster} killed faster` : '', slower ? `${slower} killed slower` : ''].filter(Boolean).join(', ');
  const all = `${count(v.pairs, 'pair')} measured in both tests`;
  const lost = v.unsure ? ` ${count(v.unsure, 'pair')} can not be compared: the enemy stayed alive in one test, and the other fight was longer or its time is not known.` : '';
  return `${v.changes.length ? `${v.changes.length} of ${all} ${v.changes.length === 1 ? 'is' : 'are'} different: ${both}.` : `None of ${all} is different.`}${lost}`;
}
