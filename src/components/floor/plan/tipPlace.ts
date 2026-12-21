/**
 * Where the tooltip stands: near its room, never on the room itself or the Hall, and on one neighbour at most. When no
 * such place is beside the room, it takes the nearest free ground outside the building.
 */
import { overlaps, type Rect, type Size } from './geometry';

const EDGE = 10, STEP = 12, AIR = 10;
export interface TipSite { anchor: Rect; hall: Rect; rooms: readonly Rect[]; stage: Size }

/** How many rooms a box lies on (a touch of a few pixels does not count). */
export const covered = (box: Rect, rooms: readonly Rect[]): number => rooms.filter((r) => overlaps(box, r, -3)).length;

export function placeTip(tip: Size, { anchor, hall, rooms, stage }: TipSite): { x: number; y: number } {
  const maxX = Math.max(EDGE, stage.width - tip.width - EDGE), maxY = Math.max(EDGE, stage.height - tip.height - EDGE);
  const xs = [anchor.x + anchor.w + AIR, anchor.x - tip.width - AIR, anchor.x, anchor.x + anchor.w - tip.width], ys = [anchor.y, anchor.y + anchor.h - tip.height, anchor.y + anchor.h + AIR, anchor.y - tip.height - AIR];
  for (let x = EDGE; x < maxX; x += STEP) xs.push(x);
  for (let y = EDGE; y < maxY; y += STEP) ys.push(y);
  xs.push(maxX); ys.push(maxY);
  const cx = anchor.x + anchor.w / 2, cy = anchor.y + anchor.h / 2;
  let best = { x: maxX, y: maxY, cost: Infinity };
  for (const x of xs) for (const y of ys) {
    if (x < EDGE || y < EDGE || x > maxX || y > maxY) continue;
    const dx = Math.max(x - cx, cx - x - tip.width, 0), dy = Math.max(y - cy, cy - y - tip.height, 0);
    let cost = Math.hypot(dx, dy);
    if (cost >= best.cost) continue;
    const box = { x, y, w: tip.width, h: tip.height };
    if (overlaps(box, anchor, 4)) cost += 4000;
    if (overlaps(box, hall, -3)) cost += 4000;
    const n = covered(box, rooms);
    cost += n > 1 ? 2000 * (n - 1) : n * 60;
    if (cost < best.cost) best = { x, y, cost };
  }
  return { x: best.x, y: best.y };
}
