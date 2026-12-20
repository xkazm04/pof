/**
 * `generateWorld`: one program that cooks a world from a recipe, shard by shard.
 *
 * Stages: the tool (a missing or wrong `ktx` is one `ktx-tool` refusal and nothing else runs); the
 * plan (world function, kit assets, layout, interior, routes, and with a town plan the review anchors, written as
 * teleports after the routes' own, `anchors.ts`); the assets (each placed asset's mesh and
 * textures cooked once, `cookAssets.ts`; with `figure`, first the costumes the placed figures wear, read, checked and
 * padded (`costumes.ts`), then the figure's segments with one LOD, figures.ts); with `water`, the light samples of the sites placed in selected cells
 * (`placementLight.ts`) and the river surface of every selected cell and the root fallback (`cookWater.ts`); the shards in z-then-x order (`cookShard.ts`), each handed to
 * the catalog writer before the next starts, with the resident set checked after each; the root layer
 * (the whole grid's maps and its 2 m heightfield, and with `water` the river's fallback); the catalog and the manifest; the provenance.
 *
 * Output lives under `out`: the cooked files, and the cook cache in `out/.cache` (never part of the
 * world). A second run over a finished or partly finished output reuses the store and the cache: no
 * bake and no texture encode runs for anything already there. Any refusal stops the cook before
 * `world.json` is written.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { World } from '@pof-std/contracts';
import {
  createGateLog, createTextureCooker, locateKtx, openBlobStore, openCatalogWriter, openCookCache,
  type CellProducts, type GateFinding, type KtxTool, type LayerDraft, type MaterialDraft,
} from '@pof-std/engine-cook';
import { cellAt, cellIndex, reservedEntityBase } from '@pof-std/engine-world';
import sharp from 'sharp';
import { createAssetCooker, type CookedAsset } from './cookAssets.ts';
import { ROOT_TERRAIN_OFFSET, COARSE_SPACING, cookRegions, cookShard, farTurnedOccluders, type ShardContext } from './cookShard.ts';
import { createTerrainCooker, groundSetsKey, putHeightfield, regionHeightfield, terrainMaterial } from './cookTerrain.ts';
import { cookWater, type CookedWater } from './cookWater.ts';
import { loadCostume, type LoadedCostume } from './costumes.ts';
import { figureKitAssets, figureSites } from './figures.ts';
import { COSTUMES_DIR, MANNEQUIN_DIR } from './mannequinTemplate.ts';
import { loadGroundSets, syntheticGroundSets } from './groundSets.ts';
import { worldTeleports } from './anchors.ts';
import { bridgeEndsKit } from './bridgeEnds.ts';
import { buildInterior } from './interior.ts';
import { loadFallout } from './kits/fallout.ts';
import { loadStrategyTown } from './kits/strategyTown.ts';
import type { KitAsset } from './kits/kitTypes.ts';
import { loadVale } from './kits/vale.ts';
import { planLayout, type Site } from './layout.ts';
import { lightSites } from './placementLight.ts';
import { rockGround } from './grounding.ts';
import { buildProvenance, writeProvenance } from './provenance.ts';
import { cellSelected, parseRecipe, selectedCells, type Recipe } from './recipe.ts';
import { planRoutes } from './routes.ts';
import { syntheticAssets } from './syntheticAssets.ts';
import { WATER_FALLBACK_OFFSET } from './water.ts';
import { createWorldFn } from './worldFn.ts';

export interface GenerateOptions {
  recipe: Recipe;
  out: string;
  kitsRoot: string;
  /** Tests only: synthetic box assets and flat-colour ground sets instead of the kits. */
  synthetic?: boolean;
  /** The texture encoder; absent: the pinned `ktx` from `tools.json` (`locateKtx`). */
  tool?: KtxTool;
  /** The `tools.json` `locateKtx` reads when `tool` is absent (default: engine-cook's). */
  toolsJson?: string;
  /** After each shard. */
  onProgress?: (done: number, total: number) => void;
  /** Where the costumes a recipe's `figure` names are read (default: the committed `standard/trials/phase3/mannequin/costumes`). */
  costumesRoot?: string;
}

/** The mill worker's segments cook with one LOD (Task 11 ruling 5). */
export const FIGURE_LOD_ERRORS = [0];

export interface GenerateResult {
  worldPath: string;
  /** Empty when the cook stopped before writing the catalog. */
  catalogSha256: string;
  provenancePath: string;
  /** Cells that got detail and coarse layers. */
  cells: number;
  gates: GateFinding[];
  /**
   * `meshes`: the asset stage (meshes and their textures); `light`: the placement light samples and `water`: the river
   * surface (both 0 without `water`); `bake` and `encode`: the terrain's.
   */
  seconds: { bake: number; encode: number; meshes: number; light: number; water: number; total: number };
  /** With `water`: the water cells cooked and the triangles of each cell mesh and of the fallback. */
  water?: { cells: number; triangles: CookedWater['triangles'] };
  /** Terrain regions baked in this run, and regions whose four textures came from the bake cache. */
  bakes: { baked: number; cached: number };
}

/** The cook stops above this resident set (Global Constraints). */
export const RSS_LIMIT_BYTES = 6 * 1024 * 1024 * 1024;
const MESHOPTIMIZER_VERSION = async (): Promise<string> =>
  (JSON.parse(await readFile(fileURLToPath(new URL('../../engine-cook/package.json', import.meta.url)), 'utf8')) as { dependencies: Record<string, string> }).dependencies.meshoptimizer;

/** Every texture, mesh and heightfield a layer draft names, in order. */
function layerBlobs(d: LayerDraft): string[] {
  const out: string[] = d.resources.map((r) => r.sha256);
  const material = (m: MaterialDraft) => {
    for (const k of ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const) {
      const t = m[k];
      if (t) out.push(t.sha256);
    }
  };
  if (d.terrain) {
    out.push(d.terrain.heightfield.sha256);
    material(d.terrain.material);
  }
  for (const p of d.placements) {
    out.push(p.mesh.sha256);
    p.materials.forEach(material);
  }
  return out;
}

/** Every kit asset: browser-strategy's town, the vale's rocks, crpg-fallout's bridge and furniture. */
export async function loadKits(kitsRoot: string, log: ReturnType<typeof createGateLog>): Promise<KitAsset[]> {
  return [...(await loadStrategyTown(kitsRoot, log)), ...(await loadVale(kitsRoot, log)), ...(await loadFallout(kitsRoot, log))];
}

/**
 * True when `e` is the rejection of a refusal already in the log: its message ends with that finding's detail.
 * A finding with an empty detail matches nothing (every message ends with the empty string).
 */
export function refusalReported(e: unknown, findings: readonly GateFinding[]): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return findings.some((f) => f.state === 'refuse' && f.detail !== '' && message.endsWith(f.detail));
}

export async function generateWorld(o: GenerateOptions): Promise<GenerateResult> {
  const started = performance.now();
  const log = createGateLog();
  const seconds = { bake: 0, encode: 0, meshes: 0, light: 0, water: 0, total: 0 };
  let water: CookedWater | undefined;
  const bakes = { baked: 0, cached: 0 };
  const result = (catalogSha256 = ''): GenerateResult => {
    seconds.total = (performance.now() - started) / 1000;
    const r: GenerateResult = { worldPath: join(o.out, 'world.json'), catalogSha256, provenancePath: join(o.out, 'provenance.json'), cells, gates: log.all(), seconds, bakes };
    if (water !== undefined) r.water = { cells: water.cells.size, triangles: water.triangles };
    return r;
  };
  let cells = 0;

  const parsed = parseRecipe(o.recipe);
  if (!parsed.ok) {
    log.add({ gate: 'recipe', state: 'refuse', subject: String(o.recipe?.id), detail: parsed.issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ') });
    return result();
  }
  const recipe = parsed.value;
  let tool = o.tool;
  if (!tool) {
    const found = await locateKtx(o.toolsJson);
    if (!found.ok) {
      log.add({ gate: 'ktx-tool', state: 'refuse', subject: 'ktx', detail: found.detail });
      return result();
    }
    tool = found.tool;
  }

  /* -- the plan */
  const synthetic = o.synthetic === true;
  const fn = createWorldFn(recipe);
  const kit = bridgeEndsKit(recipe, synthetic ? syntheticAssets() : await loadKits(o.kitsRoot, log));
  const ground = synthetic ? syntheticGroundSets() : await loadGroundSets(o.kitsRoot, log);
  const groundKey = groundSetsKey(ground);
  const groundSources = ground.map((s) => ({ name: s.name, source: s.source }));
  ground.length = 0; // the workers load their own; let these go
  const layout = planLayout(recipe, fn, kit);
  const interiorSite = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
  const interior = buildInterior(recipe, interiorSite, kit);
  const plan = planRoutes(recipe, fn, layout, interior);
  const teleports = worldTeleports({ recipe, fn, layout, teleports: plan.teleports });
  const g = recipe.grid;
  const selected = (x: number, z: number): boolean => cellSelected(recipe, x, z);
  cells = selectedCells(recipe).length;

  /* -- the stores */
  await mkdir(o.out, { recursive: true });
  const store = openBlobStore(o.out);
  const cache = openCookCache(join(o.out, '.cache', 'cook'));
  const textures = createTextureCooker({ tool, store, cache, jobs: recipe.jobs, tmpDir: join(o.out, '.cache', 'tmp'), log });
  // With water the far sites occlude turned with their site (the light map's g channel and the sky term, cookTerrain.ts),
  // so their axis-aligned boxes leave the sky term's list.
  const far = recipe.water === undefined ? undefined : farTurnedOccluders(layout, new Map(kit.map((a) => [a.id, a])));
  const farIds = new Set((far ?? []).map((b) => b.entity));
  const occluders = [...new Set([...layout.boxes.values()].flat())].filter((b) => !farIds.has(b.entity)).map((b) => ({ min: b.min, max: b.max }));
  const terrain = createTerrainCooker({
    recipe, store, cache, textures, tool, source: synthetic ? { synthetic: true } : { kitsRoot: o.kitsRoot }, groundKey, occluders,
    ...(far === undefined ? {} : { farOccluders: far }),
  });

  try {
    /* -- the assets placed in selected cells, each once, in the layout's order */
    const t = performance.now();
    const sitesByCell = new Map<number, Site[]>();
    const figures = figureSites(layout);
    for (const s of [...layout.sites, ...figures]) {
      const k = cellIndex(g, s.cell.x, s.cell.z);
      sitesByCell.set(k, [...(sitesByCell.get(k) ?? []), s]);
    }
    const placed = layout.sites.filter((s) => selected(s.cell.x, s.cell.z));
    if (selected(interiorSite.cell.x, interiorSite.cell.z)) placed.push(...interior.props);
    const placedFigures = figures.filter((s) => selected(s.cell.x, s.cell.z));
    placed.push(...placedFigures);
    const wanted = [...new Set(placed.map((s) => s.asset))];
    // The costumes the placed figures wear, each read, checked and padded once.
    const costumes = new Map<string, LoadedCostume>();
    for (const f of layout.figures ?? []) {
      if (costumes.has(f.costume) || !f.sites.some((s) => selected(s.cell.x, s.cell.z))) continue;
      const c = await loadCostume(f.costume, { costumes: o.costumesRoot ?? COSTUMES_DIR, template: MANNEQUIN_DIR }, log);
      if (c === undefined) return result();
      costumes.set(f.costume, c);
    }
    const figureAssets = figureKitAssets([...costumes.keys()], new Map([...costumes].map(([id, c]) => [id, c.image])));
    const byId = new Map([...kit, ...figureAssets].map((a) => [a.id, a]));
    const cooker = createAssetCooker({ store, cache, textures, log, assetTexelsMax: recipe.assetTexelsMax, supercompression: recipe.supercompression });
    const assets = new Map<string, CookedAsset>();
    for (const id of wanted) {
      const a = byId.get(id)!;
      const c = await cooker.cook(a.kind === 'figure' ? { ...a, lodErrorsMetres: FIGURE_LOD_ERRORS } : a);
      if (c) assets.set(id, c);
    }
    const room = await cooker.cook({ id: interior.roomId, mesh: interior.mesh, materials: interior.materials });
    seconds.meshes = (performance.now() - t) / 1000;
    if (log.refused() || !room) return result();

    /* -- with water: the placed sites' light samples, then the river surface */
    if (recipe.water !== undefined) {
      let tw = performance.now();
      const drawn = rockGround(fn, recipe);
      lightSites(fn, far!, [...layout.sites.filter((s) => selected(s.cell.x, s.cell.z)), ...placedFigures], byId, (x, z) => drawn.drawnHeight(x, z));
      seconds.light = (performance.now() - tw) / 1000;
      tw = performance.now();
      water = await cookWater({ recipe, fn, store, textures, selected });
      seconds.water = (performance.now() - tw) / 1000;
    }

    /* -- the shards */
    const writer = openCatalogWriter(o.out, recipe.id, 1, g);
    const ctx: ShardContext = { recipe, fn, store, terrain, layout, interior, interiorSite, room, assets, sitesByCell, selected, seconds, bakes };
    if (water !== undefined) ctx.water = water.cells;
    const spawnCell = cellAt(g, plan.spawn.x, plan.spawn.z);
    let spawnBlobs: string[] = [];
    const [shardsX, shardsZ] = [g.cellsX / g.shardCells, g.cellsZ / g.shardCells];
    for (let sz = 0; sz < shardsZ; sz++) {
      for (let sx = 0; sx < shardsX; sx++) {
        const shard = await cookShard(ctx, sx, sz);
        const spawn: CellProducts | undefined = shard.cells.find((c) => c.x === spawnCell?.x && c.z === spawnCell?.z);
        if (spawn) spawnBlobs = [spawn.sim.heightfield.sha256, ...layerBlobs(spawn.coarse)];
        await writer.addShard(sx, sz, shard.coarse, shard.cells);
        const rss = process.memoryUsage().rss;
        if (rss > RSS_LIMIT_BYTES) {
          log.add({ gate: 'memory', state: 'refuse', subject: `shard ${sx},${sz}`, detail: `resident set ${rss} bytes is above the ${RSS_LIMIT_BYTES}-byte limit; the cook stops` });
          return result();
        }
        o.onProgress?.(sz * shardsX + sx + 1, shardsX * shardsZ);
      }
    }

    /* -- the root layer, the catalog, the manifest */
    const size = g.cellsX * g.cellSize;
    const region = { minX: g.originX, minZ: g.originZ, size, texels: recipe.rootTexels, root: true as const };
    const [rootTextures] = await cookRegions(ctx, [region]);
    const rootHf = await putHeightfield(store, regionHeightfield(fn, g, g.originX, g.originZ, size, COARSE_SPACING));
    const root: LayerDraft = {
      resources: [],
      placements: [],
      terrain: { heightfield: rootHf, stride: 1, material: terrainMaterial(rootTextures, recipe.rootTexels, recipe.gutter), entity: reservedEntityBase(g) + ROOT_TERRAIN_OFFSET },
    };
    const fb = water?.fallback;
    if (fb !== undefined) {
      root.placements.push({ entity: reservedEntityBase(g) + WATER_FALLBACK_OFFSET, mesh: fb.asset.mesh, lod: 0, materials: fb.asset.materials, t: fb.t, r: [0, 0, 0, 1], s: 1 });
    }
    if (log.refused()) return result();
    const world: Omit<World, 'catalog' | 'format'> = {
      id: recipe.id,
      revision: 1,
      seed: recipe.seed,
      grid: g,
      profile: { id: 'trial', capabilities: ['webgl2-v1', 'webgpu-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' },
      bootstrap: [...new Set([...layerBlobs(root), ...spawnBlobs])],
      spawn: plan.spawn,
      routes: plan.routes,
      teleports,
      mutationSites: [layout.bridge],
      toolchain: { node: process.version, ktx: tool.version, meshoptimizer: await MESHOPTIMIZER_VERSION(), sharp: sharp.versions.sharp ?? 'unknown' },
    };
    const done = await writer.finish({ world, root });

    /* -- provenance */
    const provenance = await buildProvenance({
      world: recipe.id,
      synthetic,
      kitsRoot: o.kitsRoot,
      assets: wanted.map((id) => byId.get(id)!).filter((a) => a.kind !== 'figure'),
      groundSets: groundSources,
      generatedAssets: [interior.roomId, ...wanted.filter((id) => byId.get(id)!.kind === 'figure')],
      costumes: [...costumes.values()].map(({ meta }) => ({
        id: meta.id, file: `costumes/${meta.id}.png`, sha256: meta.sha256, generatedBy: meta.generatedBy, templateSha256: meta.templateSha256, date: meta.date,
      })),
    });
    await writeProvenance(o.out, provenance);
    return result(done.catalogSha256);
  } catch (e) {
    // A refusal the texture cooker logged surfaces as a rejection carrying its detail: report the findings.
    // Anything else is a defect, even after an unrelated refusal: it propagates.
    if (refusalReported(e, log.all())) return result();
    throw e;
  } finally {
    await terrain.close();
    await textures.close();
  }
}
