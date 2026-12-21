/** Arrow keys on the plan: the next stop in a direction, from the drawing's own geometry (no element is measured). */
import { CW, type Plan } from './draft';
import type { GroupShape } from './groups';

export interface Stop { id: string; x: number; y: number }

/** Every place the keyboard can stand: rooms and the Hall's two figures, or the group cards at the Overview. */
export function stops(plan: Plan, groups: readonly GroupShape[], overview: boolean): Stop[] {
  const h = plan.hall, hall = (['decisions', 'agents'] as const).map((f, i) => ({ id: `fig:${f}`, x: (h.x + h.w / 2) * CW, y: h.y + h.h * (0.28 + 0.44 * i) }));
  if (overview) return [...groups.map((G) => ({ id: `grp:${G.group}`, x: (G.rect.x + G.rect.w / 2) * CW, y: G.rect.y + G.rect.h / 2 })), ...hall];
  return [...plan.rooms.map((r) => ({ id: `room:${r.id}`, x: (r.x + r.w / 2) * CW, y: r.y + r.h / 2 })), ...hall];
}

/** The nearest stop that way; straying sideways costs more than going further. */
export function nextStop(list: readonly Stop[], from: string, key: string): Stop | null {
  const a = list.find((s) => s.id === from);
  if (!a) return list[0] ?? null;
  let best: { s: Stop; score: number } | null = null;
  for (const s of list) {
    const dx = s.x - a.x, dy = s.y - a.y, across = key === 'ArrowRight' || key === 'ArrowLeft';
    const along = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : -dy;
    if (s === a || along <= 0.04) continue;
    const score = along + Math.abs(across ? dy : dx) * 2.2;
    if (!best || score < best.score) best = { s, score };
  }
  return best?.s ?? null;
}
