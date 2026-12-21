/**
 * The numbers of an arms record or a combat sheet (prototype `detail.js` `stats`, `numbers`): the main stats first in
 * a fixed reading order, then the rest; long or nested values stay in the full field list.
 */
import type { JsonValue } from '@/lib/floor/types';
import { arr, human, obj, type StatItem } from './parts';

const MAIN = [
  'damage', 'swing_damage', 'hp', 'health', 'Damage', 'HP', 'Health', 'damage_type', 'range_m', 'reach_m', 'manaCost', 'cooldown', 'move_mps', 'speed', 'speed_mps',
  'Speed', 'Rate', 'Attack Speed', 'rof_hz', 'armor', 'Armor', 'Range', 'magazine', 'reload_s',
];

export type Rec = Record<string, JsonValue>;

/** A record's stat object: its own `stats`, else its combat sheet's, else the first unit's. */
export function statsOf(d: Rec): Rec {
  const sheet = obj(d.sheet);
  return obj(d.stats) ?? obj(sheet?.stats) ?? obj(obj(arr(sheet?.units)[0])?.stats) ?? {};
}

/** Up to `n` scalar stats as [key, value] pairs, main stats first. */
export function numbers(d: Rec, n = 99): [string, string | number | boolean][] {
  const o = statsOf(d);
  const keys = [...new Set([...MAIN, ...Object.keys(o)])];
  const out: [string, string | number | boolean][] = [];
  for (const k of keys) {
    const v = o[k];
    if (v === undefined || v === null || typeof v === 'object' || String(v).length >= 24 || k === 'doc' || k === 'description') continue;
    // An engine identifier (`power_gearbox`, the row's own id) is not a value to read; Sources keeps it.
    if (typeof v === 'string' && (k === 'id' || /^[a-z0-9]+(_[a-z0-9]+)+$/.test(v))) continue;
    out.push([k, v]);
    if (out.length >= n) break;
  }
  return out;
}

/** A stat as a tile: its label without the unit, the value rounded to what a reader uses, the unit apart. */
export function figure(k: string, v: string | number | boolean): StatItem {
  const [label, unit] = human(k).split(' \u00b7 ');
  const seconds = !unit && /_s$/.test(k);
  const value = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? String(Math.round(v * 100) / 100) : v.charAt(0).toUpperCase() + v.slice(1);
  return { label: seconds ? human(k.replace(/_s$/, '')) : label, value, ...(unit ? { unit } : seconds ? { unit: 's' } : {}) };
}
