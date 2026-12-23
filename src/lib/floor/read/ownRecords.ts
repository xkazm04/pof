/**
 * Server-only: a game's own collections (`@/lib/game-status/records`) as the plan, the rooms and the pages read them:
 * which rooms they make, their records, and how far a record is. What the writer reported is never graded here.
 */
import { DEFAULT_GROUPS, storedStructure } from './l0/structure';
import type { L1Coverage } from '@/lib/floor/types';
import { listCollections, listGameRecords, type Collection, type GameRecord } from '@/lib/game-status/records';
import type { StoredPart } from '@/lib/game-status/recordShape';
import { itemCoverage, roll } from './derive';
import { perRead, type FloorGame } from './game';
import { gameCatalogs } from './l2/catalog';
import { combatTables, questLedgerId } from './sources';
import { storeRead } from './storeRead';

export interface OwnRoom { room: string; label: string; group: string; collection: Collection; count: number }

/** Rooms a file of the game or another write already fills: a collection of the same id gets a room beside it. */
function isTaken(game: FloorGame, id: string): boolean {
  if (game.snapshot?.production?.inventory.some((g) => g.id === id) || gameCatalogs(game).has(id)) return true;
  if (id === 'quests') return questLedgerId(game) !== undefined;
  if (id !== 'enemies' && id !== 'abilities') return false;
  const t = combatTables(game)?.tables;
  return id === 'enemies' ? !!t?.enemies?.length : !!t?.powers?.length || !!t?.melee?.length;
}

/** The rooms this game's own collections make, in the order they were first written. */
export const ownRooms = (game: FloorGame): OwnRoom[] => perRead(game, 'own-rooms', () => {
  const all = storeRead('the records of the game', [], () => listCollections(game.db, game.id));
  if (!all.length) return [];
  const groups = new Set([...DEFAULT_GROUPS, ...(storedStructure(game)?.structure.groups ?? [])].map((g) => g.id));
  return all.map(({ count, ...c }) => {
    const taken = isTaken(game, c.id);
    return { room: taken ? `${c.id}-records` : c.id, label: taken ? `${c.label} (recorded)` : c.label, group: groups.has(c.group) ? c.group : 'assets', collection: c, count };
  });
});

export const ownRoom = (game: FloorGame, room: string): OwnRoom | undefined => ownRooms(game).find((r) => r.room === room);

export const ownRecords = (game: FloorGame, collection: string): GameRecord[] =>
  perRead(game, `own-records:${collection}`, () => storeRead(`the records of ${collection}`, [], () => listGameRecords(game.db, game.id, collection)));

/** The address of a record's page: collection ids hold no dot, so it splits one way. */
export const ownKey = (collection: string, id: string): string => `${collection}.${id}`;

export const partCoverage = (p: StoredPart | undefined): L1Coverage => itemCoverage(p?.state);

/** How far a record is: its parts rolled up. Parts nobody reported on keep it from reading done. */
export function recordState(c: Collection, r: GameRecord): L1Coverage {
  if (!c.parts.length) return itemCoverage(r.state);
  const states = c.parts.map((p) => partCoverage(r.parts?.[p.id])), all = roll(states);
  return all === 'done' && states.includes('unknown') ? 'partial' : all;
}
