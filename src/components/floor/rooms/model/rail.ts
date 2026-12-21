/**
 * What the room rail and hero read from the plan (the prototype's `l1.js` `rail`, `planSvg`, `artFor`): the room's
 * honest summary, its wing's rooms in plan order with their figure, and the drafted plan the "You are here" locator
 * draws. Built on the plan package's own summary and draft (`../plan`), so the rail and the L0 plan never disagree
 * about a figure or a position (Q0 D09: the plan miniature was drawn three times).
 */
import type { FloorL0 } from '@/lib/floor/types';
import { isAreaMeasured } from '@/lib/floor/states';
import { summarize, type RoomSummary } from '../../plan/summary';
import { draft, type PlacedRoom, type Plan } from '../../plan/draft';
import { MERGED_ROOMS } from './story';

/** The short wing name the eyebrow and the rail use (`Story`, not `Story and progression`). */
const WING_SHORT: Readonly<Record<string, string>> = { equipment: 'Equipment', story: 'Story', assets: 'Assets', gameplay: 'Gameplay', core: 'Core' };

export function wingLabel(l0: FloorL0 | null, group: string): string {
  return WING_SHORT[group] ?? l0?.groups.find((g) => g.id === group)?.label ?? group;
}

export interface RoomPlan {
  plan: Plan;
  sums: RoomSummary[];
  byId: Map<string, PlacedRoom>;
}

/** The game's rooms as the plan drafts them, merged rooms folded into their host. */
export function roomPlan(l0: FloorL0): RoomPlan {
  const ids = new Set(l0.areas.map((a) => a.id));
  const sums = l0.areas.filter((a) => !(MERGED_ROOMS[a.id] && ids.has(MERGED_ROOMS[a.id]))).map((a) => summarize(a, l0.images));
  const plan = draft(sums);
  return { plan, sums, byId: new Map(plan.rooms.map((r) => [r.id, r])) };
}

/** The rooms of one wing in plan order (top to bottom, left to right), as the rail lists them. */
export function wingRooms(rp: RoomPlan, group: string): PlacedRoom[] {
  return rp.plan.rooms.filter((r) => r.group === group).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The rail's figure for a room: its value text, or nothing (then its honesty glyph shows, never a 0). */
export function railFigure(s: RoomSummary): string | null {
  return isAreaMeasured(s.state) && s.value !== undefined ? s.valueText : null;
}

/** Previous / next room in the wing, wrapping (the prototype's `[` `]`). */
export function neighbour(rooms: readonly PlacedRoom[], id: string, step: 1 | -1): PlacedRoom | null {
  const i = rooms.findIndex((r) => r.id === id);
  if (i < 0 || rooms.length < 2) return null;
  return rooms[(i + step + rooms.length) % rooms.length];
}
