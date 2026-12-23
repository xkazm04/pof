/**
 * Server-only: what `/voice` and `/art` need before they render: the game the address names, the id its room is kept
 * under (`workRoomId`), the place to go back to and the game's own theme. A page with no room to show gets the reason.
 */
import { themeStyle } from '@/components/workroom/themeStyle';
import type { WorkroomFrame } from '@/components/workroom/Workroom';
import { floorGame } from '@/lib/floor/read/game';
import { readGameTheme } from '@/lib/floor/read/theme';
import { oneOf, placeOf, type Query } from '@/lib/floor/pageBack';
import { logger } from '@/lib/logger';
import { workRoomId, type WorkRoom } from './workrooms';

/** What a game without the room is told. */
const NONE: Readonly<Record<WorkRoom, string>> = {
  voice: 'has no voice work in Poof: no takes to approve and no parts to cast.',
  art: 'has no art rounds in Poof: its game definition names no art folder.',
};

export type OpenWorkroom = { frame: WorkroomFrame } & ({ dataId: string; reason: null } | { dataId: null; reason: string });

export function openWorkroom(room: WorkRoom, q: Query): OpenWorkroom {
  const asked = oneOf(q.g);
  const lost = (reason: string): OpenWorkroom => ({ frame: { gameId: null, title: '', from: null, theme: null }, dataId: null, reason });
  if (!asked) return lost('No game named: open this page from a room of the game’s Floor Plan.');
  const game = floorGame(asked, { snapshot: null });
  if (!game.ok) return lost(`The game “${asked}” cannot be opened: ${game.error.error}`);
  const theme = readGameTheme(game.data.root);
  if (!theme.ok) logger.warn(`[${room}] the game's theme is not used: ${theme.error}`);
  const frame: WorkroomFrame = { gameId: asked, title: game.data.def.title, from: placeOf(oneOf(q.from)), theme: theme.ok ? themeStyle(theme.data) : null };
  const dataId = workRoomId(game.data, room);
  return dataId ? { frame, dataId, reason: null } : { frame, dataId: null, reason: `${game.data.def.title} ${NONE[room]}` };
}
