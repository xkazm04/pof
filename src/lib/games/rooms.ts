/**
 * The Cockpit's rooms, DERIVED from what a game declares (client-safe). Spark game-cockpit, 2026-12-13.
 * Replaces the hard-coded `gameId === 'gtai'` voice check in gameHome.tsx.
 */
import type { GameDef } from '@/lib/games/types';

export type RoomId = 'night' | 'art' | 'decisions' | 'voice' | 'combat';

export const ROOM_LABEL: Record<RoomId, string> = {
  night: 'Night',
  art: 'Art',
  decisions: 'Decisions',
  voice: 'Voice',
  combat: 'Combat',
};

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
  return v === 'night' || v === 'art' || v === 'decisions' || v === 'voice' || v === 'combat';
}
