/**
 * Pure helpers every Floor Plan read model shares (ported from the prototype's derivations, `derivations/l1/stage-l1.mjs`):
 * rolling item states into one coverage value, the absent-value rule (drop empty keys), trimming text to a schema's
 * limit, and the L1 row ids the derivations mint (so L1 rows, L2 pages and the L2 index agree on one address).
 */
import type { L1Coverage } from '@/lib/floor/types';
import { finished } from '@/lib/floor/states';

/** Item states (`done | partial | todo | na`, and `reported`: `./claims`) as coverage. */
export function itemCoverage(state: string | undefined): L1Coverage {
  return state === 'done' || state === 'reported' ? state : state === 'partial' ? 'partial' : state === 'todo' ? 'missing' : state === 'na' ? 'n/a' : 'unknown';
}

/**
 * Roll several states into one: none -> unknown; all done -> done; all done or reported, one reported -> reported; all missing -> missing; else partial. `unknown`
 * and `n/a` entries (stored as `na`) are left out first (unknown is not missing), so a row with only unknowns stays
 * unknown and one with only things that do not apply is `n/a`.
 */
export function roll(states: readonly (string | undefined | null)[]): L1Coverage {
  const all = states.map((x) => (x === 'todo' ? 'missing' : x === 'na' ? 'n/a' : x)).filter((x): x is string => !!x);
  const s = all.filter((x) => x !== 'unknown' && x !== 'n/a');
  if (!s.length) return all.length && all.every((x) => x === 'n/a') ? 'n/a' : 'unknown';
  const whole = finished(s);
  if (whole) return whole;
  if (s.every((x) => x === 'missing')) return 'missing';
  return 'partial';
}

/** Drop keys whose value is undefined, null, '' or a non-finite number (absent values are omitted keys). */
export function compact<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out as T;
}

/** Trim to `n` characters with an ellipsis; undefined stays undefined. */
export function trunc(s: unknown, n = 600): string | undefined {
  if (s === undefined || s === null) return undefined;
  const t = String(s).trim();
  if (!t) return undefined;
  return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t;
}

/** Made once: a new formatter costs thirty times what it takes to write one day, and a room writes hundreds. */
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A day as the pages write it: "23 Dec 2026", from an ISO date or instant. */
export function dayWords(iso: string): string {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? 'Invalid Date' : DAY.format(day);
}

/** Count by a key. */
export function tally<T>(items: readonly T[], key: (t: T) => string | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) {
    const k = key(it);
    if (k !== undefined) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** The L1 row ids the derivations mint (prototype `stage-l1.mjs`): one address for L1, L2 and the index. */
export const rowId = {
  /** An inventory item: `<groupId>-<1-based index>`. */
  inventory: (groupId: string, index0: number) => `${groupId}-${index0 + 1}`,
  act: (actId: string) => `act:${actId}`,
  beat: (actId: string, index0: number) => `beat:${actId}:${index0 + 1}`,
  quest: (questId: string) => `quest:${questId}`,
  questBeat: (questId: string, beatId: string) => `qbeat:${questId}:${beatId}`,
} as const;
