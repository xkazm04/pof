/**
 * Which box an arrow key goes to: the nearest one in that direction as the eye reads it. Boxes in line with the one
 * left behind come first; one far off to the side is taken only when nothing stands ahead, so no box is out of reach.
 */
import type { Rect } from './layout';

export type Way = 'up' | 'down' | 'left' | 'right';

const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);

export function nearest(from: Rect, boxes: Readonly<Record<string, Rect>>, way: Way, not?: string): string | null {
  const flat = way === 'left' || way === 'right', sign = way === 'right' || way === 'down' ? 1 : -1;
  let best: string | null = null, score = Infinity;
  for (const [id, r] of Object.entries(boxes)) {
    if (id === not) continue;
    const dx = r.x + r.w / 2 - (from.x + from.w / 2), dy = r.y + r.h / 2 - (from.y + from.h / 2);
    const ahead = (flat ? dx : dy) * sign, off = Math.abs(flat ? dy : dx);
    if (ahead < 4) continue;
    const aside = flat ? gap(from.y, from.y + from.h, r.y, r.y + r.h) : gap(from.x, from.x + from.w, r.x, r.x + r.w);
    // Ahead: within a wide cone, or in line with the box itself. The rest rank behind all of these.
    const p = ahead + aside * 2 + off * 0.2 + (aside > 0 && ahead < off * 0.5 ? 1e5 : 0);
    if (p < score) { score = p; best = id; }
  }
  return best;
}
