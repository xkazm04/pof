/**
 * The places a room of the Floor Plan opens beside its records: the game's Combat lab, its Story map, its Voice page
 * and its old picture rounds. A door is shown only in a room the game has, and only where there is something behind it: the Combat lab when the game has a combat test,
 * the work rooms for a game that has them (`FloorL0.workRooms`), each in the rooms whose reader needs it.
 */
import type { FloorL0 } from '@/lib/floor/types';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import { STORY_ROOM } from '@/lib/floor/story/room';
import { floorHref, type FloorAt } from '@/lib/floor/url';

/** `at`: a place of the Floor Plan itself, followed in the app; else a page of its own. */
export interface RoomDoor { id: string; label: string; href: string; hint: string; at?: FloorAt }

/** The rooms whose records the Combat lab measures. */
export const COMBAT_ROOMS: readonly string[] = ['weapons', 'enemies', 'abilities'];
const COMBAT_LAB: FloorAt = { layer: 'room', room: COMBAT_ROOM };
/** The rooms whose records the Story map lays out. */
const STORY_ROOMS: readonly string[] = ['quests', 'acts'];
const STORY_MAP: FloorAt = { layer: 'room', room: STORY_ROOM };

/** The rooms that list lines or the parts who speak them. */
const VOICE_ROOMS: readonly string[] = ['quests', 'dialogue', 'voice-lines', 'characters'];
/** The rooms whose records are pictures of the game. */
const ART_ROOMS: readonly string[] = ['characters', 'enemies', 'props', 'vfx', 'hud', 'cutscenes', 'store'];

export function doorsOf(l0: FloorL0 | null, gameId: string, room: string, tested = false): RoomDoor[] {
  const area = l0?.areas.find((a) => a.id === room);
  if (!l0 || !area) return [];
  const to = (page: string) => `/${page}?g=${encodeURIComponent(gameId)}&from=${encodeURIComponent(room)}`;
  const has = (w: 'voice' | 'art') => Boolean(l0.workRooms?.includes(w));
  return [
    ...(tested && COMBAT_ROOMS.includes(room) ? [{ id: 'combat-lab', label: 'Combat lab', href: floorHref({ gameId, at: COMBAT_LAB }), at: COMBAT_LAB, hint: 'How long each weapon takes to kill each enemy, as the game measured it' }] : []),
    ...(STORY_ROOMS.includes(room) ? [{ id: 'story-map', label: 'Story map', href: floorHref({ gameId, at: STORY_MAP }), at: STORY_MAP, hint: 'Every quest on one board: what comes first and what it opens' }] : []),
    ...(has('voice') && VOICE_ROOMS.includes(room) ? [{ id: 'voice', label: 'Voice', href: to('voice'), hint: 'Takes to approve and parts to cast' }] : []),
    ...(has('art') && ART_ROOMS.includes(room) ? [{ id: 'art', label: 'Old picture rounds', href: to('art'), hint: 'To look at: pictures are judged in the Hall' }] : []),
  ];
}
