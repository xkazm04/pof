/**
 * `FloorL1`: one room's collection (`GET /api/games/[gameId]/floor/l1/[room]`), dispatched by the room's data:
 * a snapshot inventory group, the characters, acts (with quests), quests (with dialogue and voice), the dialogue lines
 * (the Quests room's merged guest), the achievements, the combat lab's enemies and abilities, tech, the decision rooms,
 * the economy (its decision cards plus the items written in `production.economy`), LLM spend, one of the game's own
 * collections, its imported asset files, what changed in its folder, or a catalog of a
 * catalog game. A room no source fills answers `null`, whether the plan draws it (the page shows the room's honest summary)
 * or not (the route contract: `FloorSource.l1` is `FloorL1 | null`, so a missing room is an absence, not an error).
 *
 * Only real rows: the synthetic scale set stays a dev fixture (decision 6) and never comes from here.
 */
import type { FloorL0Area, FloorL1 } from '@/lib/floor/types';
import { CARRY_ROOM } from '@/lib/series/wire';
import { found, type FloorBuild } from '../serve';
import { sayInRoom } from '../damage';
import type { FloorGame } from '../game';
import { roomOfCatalog } from '../l0/catalogAreas';
import { catalogsOf } from '../l2/catalog';
import { derivedAreas } from '../l0';
import { sharedRows } from '../l0/sharedCatalog';
import { SHARED_WORD, sharedNote } from '@/lib/floor/sharedNote';
import { applyStructure, storedStructure } from '../l0/structure';
import { abilitiesCollection, enemiesCollection } from './combat';
import { economyItems, questRows, questsCollection } from './story';
import { catalogCollection } from './catalog';
import { economyFlowsCollection } from './moneyFlows';
import { llmCostCollection } from './spend';
import { ASSET_ROOM } from '../assetFiles';
import { HISTORY_ROOM, historyCollection } from '../gameHistory';
import { ownRoom } from '../ownRecords';
import { assetFilesCollection, ownCollection } from './ownRecords';
import { achievementsCollection, dialogueCollection, withEconomyRows } from './production';
import { actsCollection, charactersCollection, DECISION_ROOMS, decisionInfo, inventoryCollection, techInfo, visionLists } from './snapshot';

/** The room as the plan draws it (label, state), without counting every catalog's records. */
function planArea(game: FloorGame, room: string): FloorL0Area | undefined {
  const stored = storedStructure(game);
  if (catalogsOf(game).some((c) => c.catalogId === room)) {
    const base: FloorL0Area = { id: room, ...roomOfCatalog(room), state: 'measured', metrics: [] };
    return applyStructure([base], stored).areas.find((a) => a.id === room);
  }
  return applyStructure(derivedAreas(game), stored).areas.find((a) => a.id === room);
}

/** The sentence for a room whose rows were made for another game; nothing for the game's own rows. */
function sharedLine(game: FloorGame, catalogId: string): { shared?: string } {
  const s = sharedRows(game, catalogId);
  if (!s) return {};
  const said = sharedNote(s);
  return { shared: `${SHARED_WORD}: ${said.charAt(0).toLowerCase()}${said.slice(1)}, not for ${game.def.title}.` };
}

export function buildL1(game: FloorGame, room: string): FloorL1 | null | undefined {
  const area = planArea(game, room);
  const built = roomCollection(game, room, area);
  return area ? sayInRoom(game, room, area.label, built ?? null) : built;
}

function roomCollection(game: FloorGame, room: string, area: FloorL0Area | undefined): FloorL1 | null | undefined {
  const snap = game.snapshot;
  const title = area?.label;
  const withEconomy = (c: FloorL1 | null): FloorL1 | null => (c && room === 'economy' ? { ...c, economy: economyItems(c) } : c);

  if (room === CARRY_ROOM && area?.source === 'Series canon') {
    const { source } = area;
    return {
      gameId: game.id, node: room, title: area.label, real: true, kindHint: 'info', rows: [], facets: [], source,
      facts: area.metrics.map(({ label, value }) => ({ label, value, source })),
    };
  }
  const own = ownRoom(game, room);
  if (own) return ownCollection(game, own, area);
  if (room === ASSET_ROOM) return assetFilesCollection(game, area);
  if (snap) {
    const inv = snap.production?.inventory.find((i) => i.id === room);
    if (inv) return inventoryCollection(game, inv, area);
    if (room === 'characters') { const c = charactersCollection(game, snap, area); if (c) return c; }
    if (room === 'acts') { const c = actsCollection(game, snap, area, questRows(game)); if (c) return c; }
  }
  if (room === 'tech') { const c = techInfo(game, snap, area); if (c) return c; }
  if (room === 'quests') { const c = questsCollection(game, title ?? 'Quests'); if (c) return c; }
  if (room === 'dialogue') { const c = dialogueCollection(game, title); if (c) return c; }
  if (room === 'achievements') { const c = achievementsCollection(game, snap?.production?.achievements, area); if (c) return c; }
  if (room === 'enemies') { const c = enemiesCollection(game, title); if (c) return c; }
  if (room === 'abilities') { const c = abilitiesCollection(game, title); if (c) return c; }
  if (room === 'llm-cost') return llmCostCollection(game, title);
  if (room === HISTORY_ROOM) return historyCollection(game, title);

  const cat = catalogsOf(game).find((c) => c.catalogId === room);
  if (cat) { const c = catalogCollection(game, cat, area); return c && { ...c, ...sharedLine(game, room) }; }
  // The flows its currencies have written; without any, a game with decisions shows those about money.
  const money = room === 'economy' && catalogsOf(game).length ? economyFlowsCollection(game, area, catalogsOf(game).find((c) => c.catalogId === 'progression-curves')?.entityCount) : null;
  if (money && (money.rows.length || !snap)) return withEconomy({ ...money, ...sharedLine(game, 'progression-curves') });
  if (snap && DECISION_ROOMS[room]) {
    const extra = room === 'vision' ? { lists: visionLists(snap) } : {};
    const c = decisionInfo(game, snap, room, title ?? room, DECISION_ROOMS[room], extra);
    if (c) return withEconomy(room === 'economy' ? withEconomyRows(c, snap.production) : c);
  }
  // Known to the plan, no collection behind it: null (an honest placeholder). Unknown room: undefined.
  return area ? null : undefined;
}

/** A room with no collection, known to the plan or not, answers `null` (200): the route contract is `FloorL1 | null`. */
export const l1Build = (room: string): FloorBuild<FloorL1> => (game) => found(buildL1(game, room) ?? null);
