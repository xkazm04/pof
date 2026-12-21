/**
 * L0 areas of a catalog game (Pillars of Fortune: every registered catalog is a production area), ported from the L0
 * stager (`.contest/staging/floorplan-l0-map/stage.mjs`, the `pofNodes` list). Each catalog is `measured` with its
 * entity count and its lane health on the readiness ladder (the same grading as `/status?tab=pipelines`:
 * `buildSwimlane` over `pipeline_artifacts` + judge verdicts, then `readinessOf` per step).
 *
 * `CATALOG_AREA` is Poof's own catalog taxonomy placed into the five Floor Plan groups (a catalog not listed lands in
 * `assets` under its own label). The non-catalog areas of a catalog game say what measures them, or that nothing does.
 */
import { listCatalogSummaries, type CatalogSummary } from '@/lib/catalog/headless';
import { listArtifactVerdicts } from '@/lib/pipeline-artifacts-db';
import { listVerdicts } from '@/lib/status/judge-verdicts-db';
import { buildSwimlane } from '@/lib/status/statusModel';
import { readinessOf, LADDER } from '@/lib/status/readiness';
import { stepsFor } from '@/lib/status/statusReads';
import { getAllFlows } from '@/lib/economy/definitions';
import type { FloorL0Area } from '@/lib/floor/types';
import type { FloorGame } from '../game';

type Area = FloorL0Area;

/** catalog id -> [group, label, note?] (stage.mjs `pofNodes`). */
export const CATALOG_AREA: Readonly<Record<string, readonly [string, string, string?]>> = {
  affixes: ['equipment', 'Affixes'],
  'crafting-recipes': ['equipment', 'Crafting recipes'],
  items: ['equipment', 'Items'],
  'loot-tables': ['equipment', 'Loot tables'],
  currencies: ['equipment', 'Currencies'],
  vendors: ['equipment', 'Vendors'],
  quests: ['story', 'Quests', 'quests carry no act field in this game'],
  codex: ['story', 'Codex / lore'],
  achievements: ['story', 'Achievements'],
  'zone-map': ['story', 'Zones'],
  'dialog-trees': ['story', 'Dialogue', 'no voice coverage source for this game'],
  factions: ['story', 'Factions'],
  'story-arcs': ['story', 'Story arcs'],
  bestiary: ['assets', 'Bestiary'],
  characters: ['assets', 'Characters'],
  music: ['assets', 'Music'],
  ambient: ['assets', 'Ambience'],
  cutscenes: ['assets', 'Cutscenes'],
  vfx: ['assets', 'VFX'],
  'hud-elements': ['assets', 'HUD'],
  'icon-sets': ['assets', 'Icon sets'],
  materials: ['assets', 'Materials'],
  spellbook: ['gameplay', 'Abilities / spellbook'],
  'status-effects': ['gameplay', 'Status effects'],
  'input-schemes': ['gameplay', 'Movement / controls', 'input schemes, not a key-binding count'],
  'player-movement': ['gameplay', 'Player movement'],
  'combat-map': ['gameplay', 'Combat map'],
  'state-graph': ['gameplay', 'State graphs'],
  'save-points': ['gameplay', 'Saving'],
  'screen-flow': ['core', 'Screen flow'],
  'tutorial-beats': ['core', 'Onboarding'],
};

/** Catalogs the stager folded into another area instead of drawing a room (progression curves live in Economy). */
const FOLDED = new Set(['progression-curves']);

export const LADDER_NAMES: Readonly<Record<string, string>> = {
  R0: 'not wired', R1: 'hollow', R2: 'drafted', R3: 'reviewed', R4: 'proven', R5: 'shipped',
  waiting: 'gate declared, never run', blocked: 'condemned by a checker or judge',
};

/** The label the plan gives a catalog's area (and the room its title). */
export const catalogLabel = (c: CatalogSummary): string => CATALOG_AREA[c.catalogId]?.[1] ?? c.label;

/** The catalogs this game owns: `manifest: 'all'` = every registered catalog; otherwise the manifest's catalog ids. */
export function catalogsOf(game: FloorGame): CatalogSummary[] {
  const m = game.def.manifest;
  if (Array.isArray(m) && m.length === 0) return [];
  const all = listCatalogSummaries().filter((c) => c.registered);
  if (m === 'all') return all;
  const ids = new Set(m.filter((e) => e.fit !== 'planned').map((e) => e.catalogId));
  return all.filter((c) => ids.has(c.catalogId));
}

/** Lane health of one catalog on the readiness ladder, or undefined when it has no steps. */
export function laneHealth(catalogId: string, label: string): Area['health'] {
  const steps = stepsFor(catalogId);
  if (!steps.length) return undefined;
  const lane = buildSwimlane(catalogId, label, steps, listArtifactVerdicts(catalogId), listVerdicts(catalogId));
  const rungs: Record<string, number> = Object.fromEntries(LADDER.map((r) => [r, 0]));
  let waiting = 0;
  let blocked = 0;
  const stepList = lane.cells.map((cell) => {
    const r = readinessOf(cell);
    rungs[r.level] = (rungs[r.level] ?? 0) + 1;
    if (r.state === 'waiting') waiting++;
    if (r.state === 'blocked') blocked++;
    return { step: cell.label.slice(0, 600), level: r.level, state: r.state, engine: (cell.engine || 'unknown').slice(0, 600) };
  });
  return {
    steps: stepList.length, rungs, waiting, blocked,
    readyPct: lane.readyPct, crediblePct: lane.crediblePct, startedPct: lane.startedPct, stepList,
  };
}

/** The areas a catalog game derives (in the stager's order), plus its non-catalog areas. */
export function catalogAreas(game: FloorGame): Area[] {
  const cats = catalogsOf(game);
  if (!cats.length) return [];
  const byId = new Map(cats.map((c) => [c.catalogId, c]));
  const out: Area[] = [];
  const ordered = [...Object.keys(CATALOG_AREA).filter((id) => byId.has(id)), ...cats.map((c) => c.catalogId).filter((id) => !CATALOG_AREA[id] && !FOLDED.has(id))];
  for (const id of ordered) {
    const c = byId.get(id);
    if (!c) continue;
    const [group, label, note] = CATALOG_AREA[id] ?? ['assets', c.label];
    const health = laneHealth(id, c.label);
    out.push({
      id, group, label, state: 'measured',
      metrics: [{ label: 'entities', value: c.entityCount }],
      ...(health ? { health } : {}),
      source: `catalog ${id} (GET /api/catalog/pipelines; health from pipeline_artifacts + judge verdicts)`,
      ...(note ? { note } : {}),
    });
  }
  const curves = byId.get('progression-curves');
  const flows = getAllFlows();
  const curveHealth = curves ? laneHealth(curves.catalogId, curves.label) : undefined;
  out.push({
    id: 'economy', group: 'story', label: 'Economy / progression', state: 'partial',
    metrics: [{ label: 'faucet/sink flows', value: flows.length }, ...(curves ? [{ label: 'progression curves', value: curves.entityCount }] : [])],
    ...(curveHealth ? { health: curveHealth } : {}),
    note: 'no stored health score: the simulator runs on demand (POST); flows are its input',
    source: 'GET /api/economy-simulator + catalog progression-curves',
  });
  out.push({ id: 'ai-difficulty', group: 'gameplay', label: 'AI and difficulty', state: 'no-source', metrics: [], note: 'no difficulty or AI-test source exists yet (test tooling to develop)' });
  out.push({ id: 'tech', group: 'core', label: 'Tech', state: 'no-source', metrics: [], note: 'no FPS or size measurement recorded for this game' });
  if (!game.snapshot) {
    out.push({ id: 'vision', group: 'core', label: 'Vision', state: 'no-source', metrics: [], note: `this game has no decision snapshot (no /api/games/${game.id}/status)` });
  }
  return out;
}
