/**
 * The pages a room of the Floor Plan opens beside its records: the game's combat lab, its story map, its Voice page
 * and its old picture rounds. A door is shown only in a room the game has, and only where there is something behind it: the combat lab for a room its tables built,
 * the work rooms for a game that has them (`FloorL0.workRooms`), each in the rooms whose reader needs it.
 */
import type { FloorL0 } from '@/lib/floor/types';

export interface RoomDoor { id: string; label: string; href: string; hint: string }

/** The rooms that list lines or the parts who speak them. */
const VOICE_ROOMS: readonly string[] = ['quests', 'dialogue', 'voice-lines', 'characters'];
/** The rooms whose records are pictures of the game. */
const ART_ROOMS: readonly string[] = ['characters', 'enemies', 'props', 'vfx', 'hud', 'cutscenes', 'store'];

export function doorsOf(l0: FloorL0 | null, gameId: string, room: string): RoomDoor[] {
  const area = l0?.areas.find((a) => a.id === room);
  if (!l0 || !area) return [];
  const to = (page: string) => `/${page}?g=${encodeURIComponent(gameId)}&from=${encodeURIComponent(room)}`;
  const has = (w: 'voice' | 'art') => Boolean(l0.workRooms?.includes(w));
  return [
    ...(area.source?.startsWith('combat lab') ? [{ id: 'combat-lab', label: 'Combat lab', href: to('sim'), hint: 'Its tables, time to kill and arena sessions' }] : []),
    ...(room === 'acts' ? [{ id: 'story-map', label: 'Story map', href: to('story'), hint: 'Every act, quest, choice and ending on one wheel' }] : []),
    ...(has('voice') && VOICE_ROOMS.includes(room) ? [{ id: 'voice', label: 'Voice', href: to('voice'), hint: 'Takes to approve and parts to cast' }] : []),
    ...(has('art') && ART_ROOMS.includes(room) ? [{ id: 'art', label: 'Old picture rounds', href: to('art'), hint: 'To look at: pictures are judged in the Hall' }] : []),
  ];
}
