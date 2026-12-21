/**
 * What React draws at a zoom: the level, each room's box, the Hall's tier and each group card's box. A gesture moves and
 * scales the drawn building as one picture (`useView`); a snapshot is taken only when the zoom comes to rest or crosses
 * a level, so no frame of a pan or a zoom renders React or lays anything out.
 */
import { CW, type Plan } from './draft';
import { cellRect, gap, hallTier, type Level } from './geometry';
import type { GroupShape } from './groups';

/** The world drawn at one zoom: `k` px per cell height. */
export interface Drawn { k: number; level: Level }
export interface RoomBox { W: number; H: number; detail: boolean }
export interface GroupBox { cw: number; ch: number }
export interface Snapshot extends Drawn {
  rooms: Readonly<Record<string, RoomBox>>;
  hall: { t: 0 | 1 | 2 | 3; W: number; H: number };
  groups: Readonly<Record<string, GroupBox>>;
}

export function snapshotFor(d: Drawn, plan: Plan, groups: readonly GroupShape[], prev: Snapshot | null): Snapshot {
  const v = { k: d.k, tx: 0, ty: 0 }, rooms: Record<string, RoomBox> = {}, out: Record<string, GroupBox> = {};
  for (const r of plan.rooms) {
    const q = cellRect(r, v), old = prev?.rooms[r.id];
    // At the Overview the rooms are folded away: they keep what they last drew.
    if (d.level === 'overview' && old) { rooms[r.id] = old; continue; }
    const box = { W: Math.floor(q.w), H: Math.floor(q.h), detail: d.level === 'detail' };
    rooms[r.id] = old && old.W === box.W && old.H === box.H && old.detail === box.detail ? old : box;
  }
  const pad = Math.max(6, gap(d.k));
  for (const G of groups) {
    const old = prev?.groups[G.group];
    if (d.level !== 'overview' && old) { out[G.group] = old; continue; }
    const box = { cw: Math.floor(G.rect.w * CW * d.k - 2 * pad), ch: Math.floor(G.rect.h * d.k - 2 * pad) };
    out[G.group] = old && old.cw === box.cw && old.ch === box.ch ? old : box;
  }
  const h = cellRect(plan.hall, v);
  return { k: d.k, level: d.level, rooms, groups: out, hall: { t: hallTier(h.h), W: Math.floor(h.w), H: Math.floor(h.h) } };
}
