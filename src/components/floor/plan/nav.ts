/** Arrow keys on the plan: the next stop in a direction, from the drawing's own geometry (no element is measured). */
import { CW, type Plan } from './draft';
import type { GroupShape } from './groups';

/** A place the keyboard can stand, with its box in the drawing. */
export interface Stop { id: string; x: number; y: number; w: number; h: number }
export const HALL_FIGS = ['waiting', 'decisions', 'agents'] as const;

/** Every place the keyboard can stand: rooms and the Hall's three figures, or the group cards at the Overview. */
export function stops(plan: Plan, groups: readonly GroupShape[], overview: boolean): Stop[] {
  const h = plan.hall, part = [[0, 0.6], [0.6, 0.2], [0.8, 0.2]];
  const hall = HALL_FIGS.map((f, i) => ({ id: `fig:${f}`, x: h.x * CW, y: h.y + h.h * part[i][0], w: h.w * CW, h: h.h * part[i][1] }));
  if (overview) return [...groups.map((G) => ({ id: `grp:${G.group}`, x: G.rect.x * CW, y: G.rect.y, w: G.rect.w * CW, h: G.rect.h })), ...hall];
  return [...plan.rooms.map((r) => ({ id: `room:${r.id}`, x: r.x * CW, y: r.y, w: r.w * CW, h: r.h })), ...hall];
}

/**
 * The stop the eye would take: the nearest edge that way first, then the one most in line. A place that shares the row
 * (or the column) comes before one that does not, so a wide room above is never skipped for a small one further off.
 */
export function nextStop(list: readonly Stop[], from: string, key: string): Stop | null {
  const a = list.find((s) => s.id === from);
  if (!a) return list[0] ?? null;
  const across = key === 'ArrowRight' || key === 'ArrowLeft', back = key === 'ArrowLeft' || key === 'ArrowUp';
  const lo = (s: Stop) => (across ? s.x : s.y), len = (s: Stop) => (across ? s.w : s.h), side = (s: Stop) => (across ? [s.y, s.y + s.h] : [s.x, s.x + s.w]);
  const mid = (s: Stop) => (side(s)[0] + side(s)[1]) / 2;
  let best: { s: Stop; score: number } | null = null;
  for (const s of list) {
    if (s === a) continue;
    const gap = back ? lo(a) - (lo(s) + len(s)) : lo(s) - (lo(a) + len(a));
    // Its near edge must lie beyond this one's: a neighbour that only starts further on is not "that way".
    if (gap < -0.05) continue;
    const [p, q] = side(a), [u, v] = side(s), off = Math.max(u - q, p - v, 0), inLine = Math.min(q, v) - Math.max(p, u) > 0.05;
    const score = gap * 3 + (inLine ? 0 : 6 + off * 3) + Math.abs(mid(s) - mid(a)) * 0.4;
    if (!best || score < best.score) best = { s, score };
  }
  return best?.s ?? null;
}
