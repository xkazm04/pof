/**
 * Where a recorded problem shows on the plan. The decision it is about finds its room first (the room lists that decision),
 * then the area of the same name; a problem no room holds shows on the Hall. Every problem has exactly one place, so the
 * plan never says fewer than the game has.
 */
import type { FloorL0 } from '@/lib/floor/types';
import { roomOfDimension } from '@/lib/floor/read/l0/roomDimensions';
import type { RoomSummary } from './summary';
import type { RoomFlags } from './types';

/** A recorded problem as the plan names it; `id` is its entry in the Hall, `room` the room that holds it. */
export interface Problem {
  id: string; name: string; title: string; room?: string;
  /** Only the owner can move it; who acts next, in words; when it was opened, as recorded. */
  asks: boolean; who: string; openedAt: string;
}
export interface PlacedProblems {
  flags: Map<string, RoomFlags>;
  /** The problems no room holds. */
  hall: { asks: Problem[]; held: Problem[] };
  /** Every problem only the owner can move, most urgent first, wherever it shows. */
  asks: Problem[];
  /** The problems of each room that holds one, the owner's first. */
  byRoom: Map<string, Problem[]>;
}

export function placeBlockers(l0: Pick<FloorL0, 'gameId' | 'blockers'>, sums: readonly RoomSummary[]): PlacedProblems {
  const out: PlacedProblems = { flags: new Map(), hall: { asks: [], held: [] }, asks: [], byRoom: new Map() };
  const byId = new Map(sums.map((s) => [s.id, s]));
  for (const b of [...(l0.blockers ?? [])].sort((x, y) => x.rank - y.rank)) {
    // An answered problem waits for the agent, not for the owner: it is held, under its own title.
    const ask = !!b.action?.needsHuman && !b.answered;
    const agent = b.action?.needsHuman ? b.owner : b.action?.who ?? b.owner;
    const who = ask ? 'You act' : b.answered ? 'You answered; an agent acts next' : agent && agent !== 'unassigned' ? `${agent} acts` : 'Nobody is named to act';
    const p: Problem = { id: `${l0.gameId}:problem:${b.id}`, name: ask ? b.action?.what ?? b.title : b.title, title: b.title, asks: ask, who, openedAt: b.openedAt };
    const room = roomOfDimension(b.dimension, (id) => !!byId.get(id)?.area.decisions) ?? (byId.has(b.area) ? b.area : null);
    if (room) p.room = room;
    if (ask) out.asks.push(p);
    if (!room) { (ask ? out.hall.asks : out.hall.held).push(p); continue; }
    const cur = out.flags.get(room) ?? { needs: false, asks: 0, held: 0 };
    if (ask) { cur.needs = true; cur.asks++; } else cur.held++;
    out.flags.set(room, cur);
    const list = out.byRoom.get(room) ?? [];
    out.byRoom.set(room, ask ? [...list.filter((x) => x.asks), p, ...list.filter((x) => !x.asks)] : [...list, p]);
  }
  return out;
}
