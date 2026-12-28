/**
 * Server-only: a game's own collections (`@/lib/game-status/records`) as the plan, the rooms and the pages read them:
 * which rooms they make, their records, and how far a record is. What the writer reported is never graded here; a part
 * reported done whose proof does not stand (`@/lib/game-status/proof`) reads Reported done, not Done.
 */
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { DEFAULT_GROUPS, storedStructure } from './l0/structure';
import type { L1Coverage } from '@/lib/floor/types';
import { listCollections, listGameRecords, type Collection, type GameRecord } from '@/lib/game-status/records';
import type { ProofRead } from '@/lib/game-status/proof';
import { partCoverage } from './claims';
import { roll } from './derive';
import { perRead, type FloorGame } from './game';
import { gameCatalogs } from './l2/catalog';
import { combatTables, questLedgerId } from './sources';
import { storeRead } from './storeRead';

export interface OwnRoom { room: string; label: string; group: string; collection: Collection; count: number }

/** Rooms a file of the game or another write already fills: a collection of the same id gets a room beside it. */
function isTaken(game: FloorGame, id: string): boolean {
  if (id === RULES_ROOM) return true;
  if (game.snapshot?.production?.inventory.some((g) => g.id === id) || gameCatalogs(game).has(id)) return true;
  if (id === 'quests') return questLedgerId(game) !== undefined;
  if (id !== 'enemies' && id !== 'abilities') return false;
  const lab = combatTables(game), t = lab?.tables;
  // A table that can not be read keeps its room, which says so.
  return id === 'enemies' ? !!t?.enemies?.length || !!lab?.unread.has('enemies')
    : !!t?.powers?.length || !!t?.melee?.length || !!lab?.unread.has('powers') || !!lab?.unread.has('melee');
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

export interface RemovedRecord { name: string; at: string; why: string | null; shelf: string }

/** A record that was taken out (`removeRecords` marks it), with what the store kept about that. */
export function removedRecord(game: FloorGame, collection: string, id: string): RemovedRecord | undefined {
  return storeRead<RemovedRecord | undefined>(`a removed record of ${collection}`, undefined, () => game.db.prepare(`
    SELECT coalesce(nullif(r.name, ''), r.id) AS name, r.removed_at AS at, r.removed_why AS why, coalesce(c.one, c.label) AS shelf
    FROM gs_records r JOIN gs_collections c ON c.game_id = r.game_id AND c.id = r.collection
    WHERE r.game_id = ? AND r.collection = ? AND r.id = ? AND r.removed_at IS NOT NULL`).get(game.id, collection, id) as RemovedRecord | undefined);
}

/** The address of a record's page: collection ids hold no dot, so it splits one way. */
export const ownKey = (collection: string, id: string): string => `${collection}.${id}`;

export { partCoverage };

/** A record without parts has no place to name a proof, so done is its writer's word. */
export const statedCoverage = (r: GameRecord, read: ProofRead): L1Coverage => partCoverage(r.state ? { state: r.state } : undefined, read);

/** How far a record is: its parts rolled up. Parts nobody reported on keep it from reading finished. */
export function recordState(c: Collection, r: GameRecord, read: ProofRead): L1Coverage {
  if (!c.parts.length) return statedCoverage(r, read);
  const states = c.parts.map((p) => partCoverage(r.parts?.[p.id], read)), all = roll(states);
  return (all === 'done' || all === 'reported') && states.includes('unknown') ? 'partial' : all;
}
