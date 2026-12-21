/**
 * The Cockpit's rooms, DERIVED from what a game declares (client-safe). Spark game-cockpit, 2026-12-13.
 */
import type { GameDef } from '@/lib/games/types';

export const ROOM_LABEL = {
  night: 'Night',
  art: 'Art',
  decisions: 'Decisions',
  voice: 'Voice',
  combat: 'Combat',
  /**
   * No game has this room since the built-in Blueprint cockpit (its Cast sheets) retired on 2026-12-21: `roomsOf`
   * never lists it, so an old `room=cast` link still parses (`labRoute.ts`) and lands on Overview.
   */
  cast: 'Cast',
} as const;

export type RoomId = keyof typeof ROOM_LABEL;

/** The rooms `game` has, in tab order. */
export function roomsOf(game: GameDef): RoomId[] {
  const rooms: RoomId[] = [];
  if (game.nights) rooms.push('night');
  if (game.art) rooms.push('art');
  if (game.decisions) rooms.push('decisions');
  if (game.voice) rooms.push('voice');
  if (game.combatLab) rooms.push('combat');
  return rooms;
}

export function isRoomId(v: string | null | undefined): v is RoomId {
  return typeof v === 'string' && Object.hasOwn(ROOM_LABEL, v);
}
