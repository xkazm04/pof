/** Pure geometry of the encounter page: metres to plan units (north up), the shared seconds scale, tidy axis ticks. */
import type { Arena, Point, Wave } from '@/lib/floor/model/l2/encounter';

/** The plan's drawing box and the room's side inside it. */
export const BOX = 440, ROOM = 392;
const EDGE = (BOX - ROOM) / 2;

export const place = (sideM: number) => ([x, y]: Point): Point => [EDGE + ((x + sideM / 2) / sideM) * ROOM, EDGE + ((sideM / 2 - y) / sideM) * ROOM];
export const length = (sideM: number) => (m: number) => (m / sideM) * ROOM;

export type Wall = 'north' | 'east' | 'south' | 'west';
/** Where the way in is drawn: at its own point, on the wall when the point lies behind it, and the wall it is nearest to. */
export function doorway(sideM: number, [x, y]: Point): { wall: Wall; at: Point } {
  const half = sideM / 2, inside = (v: number) => Math.max(-half, Math.min(half, v));
  const wall: Wall = Math.abs(y) >= Math.abs(x) ? (y >= 0 ? 'north' : 'south') : x > 0 ? 'east' : 'west';
  return { wall, at: [inside(x), inside(y)] };
}

/** The second each enemy of a wave appears, counted from the end of the wave before it. */
export const arrivals = (w: Pick<Wave, 'count' | 'everyS' | 'delayS'>): number[] => Array.from({ length: w.count }, (_, i) => (w.delayS ?? 0) + i * (w.everyS ?? 0));

/** When a growing disc starts (earliest, latest) and is full, in a wave whose number is above the first. */
export function growth(a: Pick<Arena, 'hazards'>, w: Pick<Wave, 'delayS'>, index: number): { from: number; to: number; full: number; radius: number; before: number } | undefined {
  const h = a.hazards.find((x) => x.radii && x.growS !== undefined && x.radii[index] !== undefined && index > 0);
  if (!h?.radii || h.growS === undefined) return undefined;
  const d = h.delaysS ?? [0], at = w.delayS ?? 0;
  return { from: at + Math.min(...d), to: at + Math.max(...d), full: at + Math.max(...d) + h.growS, radius: h.radii[index], before: h.radii[index - 1] };
}

/** One scale for every wave's clock, in whole seconds. */
export function clockLength(a: Pick<Arena, 'hazards' | 'waves'>): number {
  return Math.ceil(Math.max(4, ...a.waves.flatMap((w, i) => [...arrivals(w), growth(a, w, i)?.full ?? 0])));
}

/** Round tick values covering `min`..`max`, about `n` of them. */
export function ticks(min: number, max: number, n = 4): number[] {
  const span = max - min || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step * 0.999; v += step) out.push(Number(v.toFixed(6)));
  // One value on a round mark (the only chain of a game) still needs a scale with two ends.
  if (out.length < 2) out.push(Number((out[0] + step).toFixed(6)));
  return out;
}
