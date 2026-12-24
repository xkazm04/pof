/**
 * The work rooms with a page of their own: `/voice` (approve takes, cast parts) and `/art` (old art rounds, to look at).
 * A room's stores and routes are kept under a built-in game's id, so a registered game reaches them when it is bound to
 * the same folder (`FloorGame.dataIds`: RTAI is `rtai`, its voice store is `gtai`'s). The plan carries the answer
 * (`FloorL0.workRooms`), so the Floor Plan shows a door only where there is a room behind it.
 */
import { builtInGame } from '@/lib/games/registry';
import type { FloorGame } from '@/lib/floor/read/game';

export const WORK_ROOMS = ['voice', 'art'] as const;
export type WorkRoom = (typeof WORK_ROOMS)[number];

/** The id a game's room is kept under, or null when the game has no such room. */
export function workRoomId(game: Pick<FloorGame, 'dataIds'>, room: WorkRoom): string | null {
  return game.dataIds.find((id) => Boolean(builtInGame(id)?.[room])) ?? null;
}

/** The plan's field: which work rooms the game has. Absent for a game with none. */
export function workRoomsOf(game: Pick<FloorGame, 'dataIds'>): { workRooms?: WorkRoom[] } {
  const workRooms = WORK_ROOMS.filter((r) => workRoomId(game, r) !== null);
  return workRooms.length ? { workRooms } : {};
}
