/**
 * The Cockpit's tabs, DERIVED from what the game declares (pure). `Overview` first, then one tab per
 * `roomsOf(game)` in that order. The address's `room=` selects a tab; an unknown room, or a room this game
 * does not have (a link carried across a game switch), falls back to Overview — never a blank panel.
 */
import { ROOM_LABEL, isRoomId, roomsOf, type RoomId } from '@/lib/games/rooms';
import type { GameDef } from '@/lib/games/types';

export type CockpitTab = 'overview' | RoomId;

/** `ui/TabBar` paints with the app theme's text tokens; this scopes them to the lab theme (as the Voice room does). */
export const LAB_TABBAR_SCOPE: Record<string, string> = {
  '--text': 'var(--lab-ink-deep)', '--text-muted': 'var(--lab-muted)',
  '--color-text': 'var(--lab-ink-deep)', '--color-text-muted': 'var(--lab-muted)',
  // The count chip fills with the border token; the app's dark one hid the number on the light lab floor.
  '--border': 'var(--lab-accent-bg)',
};

export function cockpitTabs(game: GameDef): { id: CockpitTab; label: string }[] {
  return [{ id: 'overview', label: 'Overview' }, ...roomsOf(game).map((r) => ({ id: r, label: ROOM_LABEL[r] }))];
}

/** The tab `room` (the `room=` param) selects for `game`. */
export function activeCockpitTab(room: string | null, game: GameDef): CockpitTab {
  return isRoomId(room) && roomsOf(game).includes(room) ? room : 'overview';
}
