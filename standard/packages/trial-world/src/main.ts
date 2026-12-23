/**
 * The generator's command line (`npm run trial:world -- <command>`). Never calls `process.exit`: it
 * returns the exit code (0 ok, 1 a gate refused or the cook failed, 2 bad arguments).
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGateLog, missingValue } from '@pof-std/engine-cook';
import { cellAt } from '@pof-std/engine-world';
import { resolveAnchors } from './anchors.ts';
import { bridgeEndsKit } from './bridgeEnds.ts';
import { installCommand, placeholderCommand, templateCommand, turnaroundCommand, validateCostumeCommand } from './mannequinCli.ts';
import { generateWorld, loadKits } from './generate.ts';
import { polygonDistance } from './geometry2d.ts';
import { DEFAULT_KITS_ROOT, loadGroundSets } from './groundSets.ts';
import { buildInterior } from './interior.ts';
import { planLayout } from './layout.ts';
import { parseRecipe, selectedCells, type CellRect, type Recipe } from './recipe.ts';
import { planRoutes } from './routes.ts';
import { drawRocksLook, rockFigures } from './rocksLook.ts';
import { drawTownPlan } from './townDrawing.ts';
import { drawWaterLook } from './waterLook.ts';
import { enclosure, frontage, sightline } from './townProperties.ts';
import { createWorldFn } from './worldFn.ts';

export interface CliOut {
  log(s: string): void;
  error(s: string): void;
}

const RECIPES = fileURLToPath(new URL('../recipes/', import.meta.url));
const DEFAULT_WORLD_DIR = 'C:/Users/kazda/kiro/poof-trial-world';

const USAGE = `trial-world: the generator of the 3D trial's world

usage:
  trial:world generate --recipe <mini|pilot|trial-1km|path> [--out <dir>] [--jobs N] [--synthetic] [--kits <dir>]
      cook the world shard by shard into <dir> (default <POOF_TRIAL_WORLD_DIR or ${DEFAULT_WORLD_DIR}>/<recipe id>);
      a second run over the same <dir> reuses what is there. --synthetic is for tests (box assets, flat ground).
  trial:world town-plan --recipe <name|path> --out <png> [--kits <dir>]
      plan a recipe's street town on the kits and draw it from above (8 px per metre); print its figures
  trial:world rocks-look --recipe <name|path> --out <dir> [--kits <dir>]
      plan a revision 2 recipe's rock clusters on the kits, bake the detail cell of rock-cluster-1 and draw the
      relief crops, the relit crop, the rocks from above and one cluster from the side; print the rock figures
  trial:world water-look --recipe <name|path> --out <dir> [--kits <dir>]
      plan a recipe with water on the kits; draw the two light channels of ring-lane-1's cell, a crop across a
      building's shadow edge (hard and soft) and the river in the recipe's cells from above; print the river anchors
  trial:world template --asset mannequin --out <dir>
      write the paintable template of the mannequin's costume: template-islands, template-parts (+ .json), template-guides,
      preview-front, preview-back and preview-carry, at the texture's size; print the islands
  trial:world validate-costume --asset mannequin --art <png>
      check painted artwork against the template: pass (exit 0) or the named problems (exit 1)
  trial:world costume-install --asset mannequin --art <png> --id <slug> --generated-by <who> --prompt <text> [--date YYYY-MM-DD] [--out <dir>] [--replace yes]
      validate painted artwork and install it as a versioned costume (<id>.png and <id>.json, default the committed costumes folder);
      an installed id is refused unless --replace yes, placeholder never
  trial:world costume-placeholder --asset mannequin [--out <dir>]
      write the code-made placeholder costume and its metadata (default: the committed costumes folder)
  trial:world turnaround --asset mannequin --art <png> --out <png>
      draw both poses from the front, three-quarters and the side with a costume applied
  trial:world recipes   list the packaged recipes
  trial:world help      print this text

exit codes: 0 ok, 1 a gate refused or the cook failed, 2 bad arguments`;

type Loaded = { ok: true; recipe: Recipe } | { ok: false; detail: string };

async function loadRecipe(name: string): Promise<Loaded> {
  const packaged = /^[a-z0-9-]+$/.test(name);
  const path = packaged ? join(RECIPES, `${name}.json`) : name;
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return { ok: false, detail: packaged ? `recipe ${name} is not packaged yet (no ${path}); see \`trial:world recipes\`` : `cannot read the recipe file ${path}` };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { ok: false, detail: `${path} is not JSON: ${(e as Error).message}` };
  }
  const r = parseRecipe(json);
  if (!r.ok) return { ok: false, detail: `${path} is not a valid recipe: ${r.issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ')}` };
  return { ok: true, recipe: r.value };
}

async function generate(args: string[], out: CliOut): Promise<number> {
  const missing = missingValue(args, ['--recipe', '--out', '--kits']);
  if (missing !== undefined) {
    out.error(missing);
    return 2;
  }
  let recipeName: string | undefined;
  let dir: string | undefined;
  let jobs: number | undefined;
  let synthetic = false;
  let kitsRoot = DEFAULT_KITS_ROOT;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = (): string | undefined => (i + 1 < args.length ? args[++i] : undefined);
    if (a === '--recipe') recipeName = value();
    else if (a === '--out') dir = value();
    else if (a === '--kits') kitsRoot = value() ?? '';
    else if (a === '--synthetic') synthetic = true;
    else if (a === '--jobs') {
      const v = value();
      jobs = v !== undefined && /^\d+$/.test(v) ? Number(v) : NaN;
      if (!Number.isSafeInteger(jobs) || jobs < 1 || jobs > 256) {
        out.error(`--jobs takes an integer 1..256, got ${v ?? 'nothing'}`);
        return 2;
      }
    } else {
      out.error(`generate: unknown argument ${a}`);
      return 2;
    }
  }
  if (!recipeName) {
    out.error('generate needs --recipe <mini|pilot|trial-1km|path>');
    return 2;
  }
  if (dir === '' || kitsRoot === '') {
    out.error('--out and --kits take a directory');
    return 2;
  }
  const loaded = await loadRecipe(recipeName);
  if (!loaded.ok) {
    out.error(loaded.detail);
    return 2;
  }
  const recipe = jobs === undefined ? loaded.recipe : { ...loaded.recipe, jobs };
  const target = dir ?? join(process.env.POOF_TRIAL_WORLD_DIR || DEFAULT_WORLD_DIR, recipe.id);
  const cellsPerShard = recipe.grid.shardCells ** 2;
  const started = performance.now();
  out.log(`generating ${recipe.id} into ${target} (${recipe.jobs} jobs${synthetic ? ', synthetic' : ''})`);
  const r = await generateWorld({
    recipe, out: target, kitsRoot, synthetic,
    onProgress: (done, total) => {
      const mib = Math.round(process.memoryUsage().rss / 1048576);
      out.log(`shard ${done}/${total}: ${done * cellsPerShard} cells, ${((performance.now() - started) / 1000).toFixed(1)} s, ${mib} MiB resident`);
    },
  });
  const counts = new Map<string, number>();
  for (const f of r.gates) counts.set(`${f.gate} ${f.state}`, (counts.get(`${f.gate} ${f.state}`) ?? 0) + 1);
  for (const [k, n] of [...counts].sort()) out.log(`gate ${k}: ${n}`);
  for (const f of r.gates.filter((g) => g.state === 'refuse')) out.error(`refused ${f.gate} ${f.subject}: ${f.detail}`);
  const s = r.seconds;
  out.log(`bakes: ${r.bakes.baked} baked, ${r.bakes.cached} from the cache`);
  out.log(`seconds: meshes ${s.meshes.toFixed(1)}, light ${s.light.toFixed(1)}, water ${s.water.toFixed(1)}, bake ${s.bake.toFixed(1)}, encode ${s.encode.toFixed(1)}, total ${s.total.toFixed(1)}`);
  if (r.water !== undefined) {
    const t = [...r.water.triangles.cells].sort((p, q) => p - q);
    const mid = t.length === 0 ? 0 : t[Math.floor(t.length / 2)];
    out.log(`water: ${r.water.cells} cells, triangles per cell mesh min ${t[0] ?? 0}, median ${mid}, max ${t[t.length - 1] ?? 0}; fallback ${r.water.triangles.fallback} triangles`);
  }
  if (r.catalogSha256 === '') {
    out.error('the cook stopped before writing the world');
    return 1;
  }
  out.log(`catalog sha256 ${r.catalogSha256}`);
  out.log(`world ${r.worldPath}`);
  return 0;
}

async function townPlan(args: string[], out: CliOut): Promise<number> {
  const missing = missingValue(args, ['--recipe', '--out', '--kits']);
  if (missing !== undefined) {
    out.error(missing);
    return 2;
  }
  let recipeName: string | undefined;
  let png: string | undefined;
  let kitsRoot = DEFAULT_KITS_ROOT;
  for (let i = 0; i < args.length; i++) {
    const value = (): string => (i + 1 < args.length ? args[++i] : '');
    if (args[i] === '--recipe') recipeName = value();
    else if (args[i] === '--out') png = value();
    else if (args[i] === '--kits') kitsRoot = value();
    else {
      out.error(`town-plan: unknown argument ${args[i]}`);
      return 2;
    }
  }
  if (!recipeName || !png || !kitsRoot) {
    out.error('town-plan needs --recipe <name|path> and --out <png>');
    return 2;
  }
  const loaded = await loadRecipe(recipeName);
  if (!loaded.ok) {
    out.error(loaded.detail);
    return 2;
  }
  const recipe = loaded.recipe;
  if (recipe.town.plan === undefined) {
    out.error(`${recipe.id} has no town plan`);
    return 2;
  }
  const log = createGateLog();
  const kit = bridgeEndsKit(recipe, await loadKits(kitsRoot, log));
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, kit);
  const plan = layout.town.plan!;
  const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
  const routes = planRoutes(recipe, fn, layout, buildInterior(recipe, site, kit));
  const anchors = resolveAnchors({ recipe, fn, layout, teleports: routes.teleports });
  await mkdir(dirname(png), { recursive: true });
  await writeFile(png, await drawTownPlan({ recipe, fn, layout, anchors, routes: routes.routes }));
  const counts = new Map<string, number>();
  for (const l of plan.lots) counts.set(l.asset, (counts.get(l.asset) ?? 0) + 1);
  let longest = 0;
  for (let i = 1; i < plan.lots.length; i++) {
    if (plan.lots[i].frontage === plan.lots[i - 1].frontage && plan.lots[i].run === plan.lots[i - 1].run) longest = Math.max(longest, polygonDistance(plan.lots[i].poly, plan.lots[i - 1].poly));
  }
  out.log(`${recipe.id}: ${plan.lots.length} buildings (${[...counts].sort().map(([a, n]) => `${a} ${n}`).join(', ')}), ${plan.props.length} props`);
  out.log(`enclosure ${(enclosure(plan) * 100).toFixed(1)} %, frontage failures ${frontage(plan).length}, sightline ${sightline(plan) === undefined ? 'clear' : 'blocked'}, longest gap between neighbours in a run of a frontage ${longest.toFixed(2)} m`);
  for (const [id, a] of anchors) {
    const c = cellAt(recipe.grid, a.x, a.z);
    out.log(`anchor ${id}: ${a.x.toFixed(2)}, ${a.y.toFixed(2)}, ${a.z.toFixed(2)} yaw ${a.yaw.toFixed(3)}, cell ${c === undefined ? 'outside' : `${c.x},${c.z}`}`);
  }
  out.log(`drawing ${png}`);
  return 0;
}

async function rocksLook(args: string[], out: CliOut): Promise<number> {
  const missing = missingValue(args, ['--recipe', '--out', '--kits']);
  if (missing !== undefined) {
    out.error(missing);
    return 2;
  }
  let recipeName: string | undefined;
  let dir: string | undefined;
  let kitsRoot = DEFAULT_KITS_ROOT;
  for (let i = 0; i < args.length; i++) {
    const value = (): string => (i + 1 < args.length ? args[++i] : '');
    if (args[i] === '--recipe') recipeName = value();
    else if (args[i] === '--out') dir = value();
    else if (args[i] === '--kits') kitsRoot = value();
    else {
      out.error(`rocks-look: unknown argument ${args[i]}`);
      return 2;
    }
  }
  if (!recipeName || !dir || !kitsRoot) {
    out.error('rocks-look needs --recipe <name|path> and --out <dir>');
    return 2;
  }
  const loaded = await loadRecipe(recipeName);
  if (!loaded.ok) {
    out.error(loaded.detail);
    return 2;
  }
  const recipe = loaded.recipe;
  if (recipe.rocks === undefined) {
    out.error(`${recipe.id} has no rocks block`);
    return 2;
  }
  const log = createGateLog();
  const kit = bridgeEndsKit(recipe, await loadKits(kitsRoot, log));
  const sets = await loadGroundSets(kitsRoot, log);
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, kit);
  for (const line of rockFigures(recipe, fn, layout, kit)) out.log(line);
  const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
  const routes = planRoutes(recipe, fn, layout, buildInterior(recipe, site, kit));
  for (const [id, a] of resolveAnchors({ recipe, fn, layout, teleports: routes.teleports })) {
    if (id !== 'rock-cluster-1' && id !== 'orbit-1') continue;
    const c = cellAt(recipe.grid, a.x, a.z);
    out.log(`anchor ${id}: ${a.x.toFixed(2)}, ${a.y.toFixed(2)}, ${a.z.toFixed(2)} yaw ${a.yaw.toFixed(3)}, cell ${c === undefined ? 'outside' : `${c.x},${c.z}`}`);
  }
  for (const line of await drawRocksLook({ recipe, fn, layout, assets: kit, sets, out: dir })) out.log(line);
  out.log(`pictures in ${dir}`);
  return 0;
}

async function waterLook(args: string[], out: CliOut): Promise<number> {
  const missing = missingValue(args, ['--recipe', '--out', '--kits']);
  if (missing !== undefined) {
    out.error(missing);
    return 2;
  }
  let recipeName: string | undefined;
  let dir: string | undefined;
  let kitsRoot = DEFAULT_KITS_ROOT;
  for (let i = 0; i < args.length; i++) {
    const value = (): string => (i + 1 < args.length ? args[++i] : '');
    if (args[i] === '--recipe') recipeName = value();
    else if (args[i] === '--out') dir = value();
    else if (args[i] === '--kits') kitsRoot = value();
    else {
      out.error(`water-look: unknown argument ${args[i]}`);
      return 2;
    }
  }
  if (!recipeName || !dir || !kitsRoot) {
    out.error('water-look needs --recipe <name|path> and --out <dir>');
    return 2;
  }
  const loaded = await loadRecipe(recipeName);
  if (!loaded.ok) {
    out.error(loaded.detail);
    return 2;
  }
  const recipe = loaded.recipe;
  if (recipe.water === undefined || recipe.town.plan === undefined) {
    out.error(`${recipe.id} has no water block or no town plan`);
    return 2;
  }
  const kit = bridgeEndsKit(recipe, await loadKits(kitsRoot, createGateLog()));
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, kit);
  const site = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf)!;
  const routes = planRoutes(recipe, fn, layout, buildInterior(recipe, site, kit));
  const anchors = resolveAnchors({ recipe, fn, layout, teleports: routes.teleports });
  for (const [id, a] of anchors) {
    if (!['river-bank-1', 'river-bend-1', 'bridge-approach'].includes(id)) continue;
    const c = cellAt(recipe.grid, a.x, a.z);
    out.log(`anchor ${id}: ${a.x.toFixed(2)}, ${a.y.toFixed(2)}, ${a.z.toFixed(2)} yaw ${a.yaw.toFixed(3)}, cell ${c === undefined ? 'outside' : `${c.x},${c.z}`}`);
  }
  for (const line of await drawWaterLook({ recipe, fn, layout, assets: kit, anchors, out: dir })) out.log(line);
  out.log(`pictures in ${dir}`);
  return 0;
}

async function recipes(out: CliOut): Promise<number> {
  const names = (await readdir(RECIPES)).filter((f) => f.endsWith('.json')).sort();
  for (const f of names) {
    const r = await loadRecipe(f.slice(0, -5));
    if (!r.ok) {
      out.log(`${f}: ${r.detail}`);
      continue;
    }
    const { grid: g, cells } = r.recipe;
    const rect = (c: CellRect): string => `${c.x0},${c.z0}..${c.x1},${c.z1}`;
    const block = cells === undefined ? '' : Array.isArray(cells) ? `, cells ${cells.map(rect).join(' ')} (${selectedCells(r.recipe).length})` : `, cells ${rect(cells)}`;
    out.log(`${r.recipe.id}: seed ${r.recipe.seed}, ${g.cellsX} x ${g.cellsZ} cells of ${g.cellSize} m${block}, detail ${r.recipe.detailTexels} texels`);
  }
  return 0;
}

export async function runCli(argv: string[], out: CliOut): Promise<number> {
  const [command, ...rest] = argv;
  if (command === 'generate') return generate(rest, out);
  if (command === 'recipes') return recipes(out);
  if (command === 'town-plan') return townPlan(rest, out);
  if (command === 'rocks-look') return rocksLook(rest, out);
  if (command === 'water-look') return waterLook(rest, out);
  if (command === 'template') return templateCommand(rest, out);
  if (command === 'validate-costume') return validateCostumeCommand(rest, out);
  if (command === 'costume-install') return installCommand(rest, out);
  if (command === 'costume-placeholder') return placeholderCommand(rest, out);
  if (command === 'turnaround') return turnaroundCommand(rest, out);
  if (command === 'help' || command === undefined) {
    out.log(USAGE);
    return command === undefined ? 2 : 0;
  }
  out.error(`unknown command ${command}\n${USAGE}`);
  return 2;
}
