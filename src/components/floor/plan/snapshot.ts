/**
 * What a view looks like to React: the level, each room's box (tier, shape, size class), the Hall's tier and each
 * group card's size class. The view itself changes every animation frame; a snapshot changes only when one of these
 * keys does (the prototype's `renderRoom` cache key, `app.js:514-516`), so React re-renders on input change only.
 */
import type { Plan } from './draft';
import { CW } from './draft';
import { cellRect, gap, hallTier, levelFor, shapeOf, tierOf, type GroupShape, type Level, type View } from './geometry';
import type { RoomBox } from './RoomTile';
import type { GroupBox } from './GroupTile';

export interface Snapshot {
  level: Level;
  zoomed: boolean;
  rooms: Readonly<Record<string, RoomBox>>;
  hall: { t: 0 | 1 | 2 | 3; narrow: boolean };
  groups: Readonly<Record<string, GroupBox>>;
}

export function snapshotFor(v: View, fitK: number, plan: Plan, groups: readonly GroupShape[], prev: Snapshot | null, fontsKey = ''): Snapshot {
  const ratio = v.k / fitK;
  const level = levelFor(ratio, prev?.level ?? 'plan');
  let changed = !prev || prev.level !== level;
  const rooms: Record<string, RoomBox> = {};
  for (const room of plan.rooms) {
    const old = prev?.rooms[room.id];
    if (level === 'overview' && old) { rooms[room.id] = old; continue; }
    const q = cellRect(room, v);
    const tier = tierOf(q.w, q.h);
    const shape = level === 'detail' ? 'detail' : shapeOf(room, tier, q.w);
    const extra = shape === 'detail' || shape === 'big' || tier >= 2 ? `|${Math.round(q.w / 40)}x${Math.round(q.h / 40)}` : '';
    const key = `${level}${tier}${shape}${extra}${q.h < 92 ? 'c' : ''}`;
    if (old && old.key === key) { rooms[room.id] = old; continue; }
    rooms[room.id] = { W: q.w, H: q.h, tier, shape, key };
    changed = true;
  }
  const hq = cellRect(plan.hall, v);
  const hall = { t: hallTier(hq.h), narrow: hq.w < 236 };
  if (!prev || prev.hall.t !== hall.t || prev.hall.narrow !== hall.narrow) changed = true;
  const groupsOut: Record<string, GroupBox> = {};
  const pad = Math.max(6, gap(v.k));
  for (const G of groups) {
    const old = prev?.groups[G.group];
    if (level !== 'overview' && old) { groupsOut[G.group] = old; continue; }
    const cw = G.rect.w * CW * v.k - 2 * pad, ch = G.rect.h * v.k - 2 * pad;
    const key = `${Math.round(cw / 12)}x${Math.round(ch / 12)}${fontsKey}`;
    if (old && old.key === key) { groupsOut[G.group] = old; continue; }
    groupsOut[G.group] = { cw, ch, key };
    changed = true;
  }
  const zoomed = ratio > 1.12 || level === 'detail';
  if (prev && prev.zoomed !== zoomed) changed = true;
  if (!changed && prev) return prev;
  return { level, zoomed, rooms, hall: prev && prev.hall.t === hall.t && prev.hall.narrow === hall.narrow ? prev.hall : hall, groups: groupsOut };
}
