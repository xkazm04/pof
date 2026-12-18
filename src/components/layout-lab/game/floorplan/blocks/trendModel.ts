/**
 * The pure reading behind a `trend` block: the newest point, how old it is, where it stands against the target, and
 * which way it moved over the series, all computed by Poof from the agent's points (the agent writes no verdict). The
 * SVG path is laid out on a 0..100 box. No React, no clock.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { STALE_DAYS } from '../pulseModel';

export type TrendB = Extract<ViewBlock, { type: 'trend' }>;
type Pt = TrendB['points'][number];

export interface TrendRead {
  newest: Pt; first: Pt;
  /** Days from the newest point to the snapshot's asOf; null without an asOf. */
  ageDays: number | null; stale: boolean;
  /** Against the target in the block's `better` direction; null without a target. */
  meets: boolean | null;
  /** Over the series (mean of the last third vs the first third). */
  moved: 'better' | 'worse' | 'flat';
  min: number; max: number;
  /** Polyline points on a 100 x 100 box (y down), and the target's y. */
  line: Array<[number, number]>; targetY: number | null;
  fails: number;
  /** Of the newest `recent` points (at most `RECENT`), how many missed the target; null without a target. */
  recent: number; recentMisses: number | null;
}

/** How many of the newest points the room's "missed" count looks at. */
export const RECENT = 20;

const hits = (b: TrendB, v: number) => b.target === undefined || (b.better === 'up' ? v >= b.target : v <= b.target);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

export function readTrend(b: TrendB, asOf?: string): TrendRead {
  const pts = [...b.points].sort((x, y) => x.at.localeCompare(y.at));
  const newest = pts[pts.length - 1];
  const first = pts[0];
  const vals = pts.map((p) => p.value);
  const lo = Math.min(...vals, b.target ?? Infinity);
  const hi = Math.max(...vals, b.target ?? -Infinity);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  const min = lo - pad;
  const max = hi + pad;
  const y = (v: number) => 100 - (100 * (v - min)) / (max - min);
  const t0 = Date.parse(first.at);
  const span = Math.max(1, Date.parse(newest.at) - t0);
  const line = pts.map((p): [number, number] => [(100 * (Date.parse(p.at) - t0)) / span, y(p.value)]);
  const third = Math.max(1, Math.floor(pts.length / 3));
  const a = mean(vals.slice(0, third));
  const z = mean(vals.slice(-third));
  const tol = Math.max(Math.abs(a), Math.abs(z), 1e-9) * 0.02;
  const up = z - a;
  const moved = Math.abs(up) <= tol ? 'flat' : (up > 0) === (b.better === 'up') ? 'better' : 'worse';
  const ageMs = asOf ? Date.parse(asOf) - Date.parse(`${newest.at}T00:00:00Z`) : NaN;
  const ageDays = Number.isFinite(ageMs) ? Math.max(0, Math.floor(ageMs / 86_400_000)) : null;
  return {
    newest, first, ageDays, stale: ageDays !== null && ageDays > STALE_DAYS,
    meets: b.target === undefined ? null : b.better === 'up' ? newest.value >= b.target : newest.value <= b.target,
    moved, min, max, line, targetY: b.target === undefined ? null : y(b.target), fails: pts.filter((p) => p.fail).length,
    recent: Math.min(RECENT, pts.length), recentMisses: b.target === undefined ? null : pts.slice(-RECENT).filter((p) => !hits(b, p.value)).length,
  };
}

export const fmtV = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) < 10 ? 2 : 1 });

/** "meets the 60 fps target", "misses the 8.3 ms target". */
export function targetWords(b: TrendB, r: TrendRead): string {
  if (r.meets === null || b.target === undefined) return '';
  return `${r.meets ? 'meets' : 'misses'} the ${fmtV(b.target)} ${b.unit} target`;
}

/** "8 of the last 20 missed", or "" when none missed or there is no target. */
export function missWords(r: TrendRead): string {
  return r.recentMisses ? `${r.recentMisses} of the last ${r.recent} missed` : '';
}

/** "better over 60 points", "worse over 60 points", "flat over 60 points". */
export function movedWords(b: TrendB, r: TrendRead): string {
  const n = b.points.length;
  return r.moved === 'flat' ? `flat over ${n} points` : `${r.moved} over ${n} points`;
}
