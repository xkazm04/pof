/**
 * The earlier values of one reading against its current one. Pure. Fewer than two dated readings make no trend. Points
 * are placed by the time they were read, never evenly, and nothing is judged for an indicator that has no direction.
 */
import { dayWords } from '../../l2/asset/words';
import { fmt } from '../model/text';

export interface Reading { at: string; value: number }

export interface Trend {
  /** `x` and `y` as shares of the drawing (0..1); `y` grows downwards. */
  points: { x: number; y: number }[];
  targetY?: number;
  /** The whole trend in words: first, last, and better or worse where the indicator has a direction. */
  words: string;
}

interface Source { history?: readonly Reading[]; value?: string | number; at?: string; unit?: string; target?: number; better?: 'higher' | 'lower' }

export function trendOf(f: Source): Trend | undefined {
  const now = typeof f.value === 'number' && f.at ? [{ at: f.at, value: f.value }] : [];
  const read = [...(f.history ?? []), ...now].map((r) => ({ ...r, t: Date.parse(r.at) })).filter((r) => !Number.isNaN(r.t)).sort((a, b) => a.t - b.t);
  if (read.length < 2) return undefined;
  const first = read[0], last = read[read.length - 1];
  const values = [...read.map((r) => r.value), ...(f.target === undefined ? [] : [f.target])];
  const low = Math.min(...values), high = Math.max(...values);
  const x = (t: number) => (last.t === first.t ? 0.5 : (t - first.t) / (last.t - first.t));
  const y = (v: number) => (high === low ? 0.5 : (high - v) / (high - low));
  const said = (r: Reading) => `${fmt(r.value)}${f.unit ? ` ${f.unit}` : ''} on ${dayWords(r.at)}`;
  const change = last.value === first.value ? 'no change' : !f.better ? undefined : (last.value > first.value) === (f.better === 'higher') ? 'better' : 'worse';
  return {
    points: read.map((r) => ({ x: x(r.t), y: y(r.value) })),
    ...(f.target === undefined ? {} : { targetY: y(f.target) }),
    words: `First ${said(first)}, last ${said(last)}${change ? `: ${change}` : ''}.`,
  };
}
