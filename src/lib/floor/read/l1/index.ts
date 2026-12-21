/**
 * `FloorL1`: one room's collection (`GET /api/games/[gameId]/floor/l1/[room]`), dispatched by the room's data:
 * a snapshot inventory group, the characters, acts (with quests), quests (with dialogue and voice), the combat lab's
 * enemies and abilities, tech, the decision rooms, the economy (with its items), LLM spend, or a catalog of a catalog
 * game. A room the plan draws but no source fills answers `null` (the page shows the room's honest summary); a room
 * the plan does not know is 404.
 *
 * Only real rows: the synthetic scale set stays a dev fixture (decision 6) and never comes from here.
 */
import type { FloorL0Area, FloorL1 } from '@/lib/floor/types';
import { listCatalogSummaries } from '@/lib/catalog/headless';
import { failed, found, type FloorBuild } from '../serve';
import type { FloorGame } from '../game';
import { CATALOG_AREA, catalogsOf, laneHealth } from '../l0/catalogAreas';
import { derivedAreas } from '../l0';
import { applyStructure, storedStructure } from '../l0/structure';
import { abilitiesCollection, economyItems, enemiesCollection, questRows, questsCollection } from './story';
import { catalogCollection, economyFlowsCollection, llmCostCollection } from './catalog';
import { actsCollection, charactersCollection, DECISION_ROOMS, decisionInfo, inventoryCollection, techInfo, visionLists } from './snapshot';

/** The room as the plan draws it (label, state), without grading every catalog: catalog health only for this room. */
function planArea(game: FloorGame, room: string): FloorL0Area | undefined {
  const stored = storedStructure(game);
  const cats = catalogsOf(game);
  // Catalog areas are cheap to name; their health is computed for this room only.
  const cat = cats.find((c) => c.catalogId === room);
  if (cat) {
    const [group, label] = CATALOG_AREA[room] ?? ['assets', cat.label];
    const health = laneHealth(room, cat.label);
    const base: FloorL0Area = { id: room, group, label, state: 'measured', metrics: [], ...(health ? { health } : {}) };
    return applyStructure([base], stored).areas.find((a) => a.id === room);
  }
  return applyStructure(derivedAreas(game), stored).areas.find((a) => a.id === room);
}

export function buildL1(game: FloorGame, room: string): FloorL1 | null | undefined {
  const area = planArea(game, room);
  const snap = game.snapshot;
  const title = area?.label;
  const withEconomy = (c: FloorL1 | null): FloorL1 | null => (c && room === 'economy' ? { ...c, economy: economyItems(c) } : c);

  if (snap) {
    const inv = snap.production?.inventory.find((i) => i.id === room);
    if (inv) return inventoryCollection(game, inv, area);
    if (room === 'characters') { const c = charactersCollection(game, snap, area); if (c) return c; }
    if (room === 'acts') { const c = actsCollection(game, snap, area, questRows(game)); if (c) return c; }
    if (room === 'tech') { const c = techInfo(game, snap, area); if (c) return c; }
  }
  if (room === 'quests') { const c = questsCollection(game, title ?? 'Quests'); if (c) return c; }
  if (room === 'enemies') { const c = enemiesCollection(game); if (c) return c; }
  if (room === 'abilities') { const c = abilitiesCollection(game); if (c) return c; }
  if (room === 'llm-cost') return llmCostCollection(game);

  const cat = catalogsOf(game).find((c) => c.catalogId === room);
  if (cat) return catalogCollection(game, cat, area);
  if (room === 'economy' && catalogsOf(game).length) {
    const curves = listCatalogSummaries().find((c) => c.catalogId === 'progression-curves')?.entityCount;
    return withEconomy(economyFlowsCollection(game, area, curves));
  }
  if (snap && DECISION_ROOMS[room]) {
    const extra = room === 'vision' ? { lists: visionLists(snap) } : {};
    const c = decisionInfo(game, snap, room, title ?? room, DECISION_ROOMS[room], extra);
    if (c) return withEconomy(c);
  }
  // Known to the plan, no collection behind it: null (an honest placeholder). Unknown room: undefined (404).
  return area ? null : undefined;
}

export const l1Build = (room: string): FloorBuild<FloorL1> => (game) => {
  const c = buildL1(game, room);
  return c === undefined ? failed(`${game.id} has no room "${room}"`, 404) : found(c);
};
