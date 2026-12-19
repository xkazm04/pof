/**
 * The generator's command line (`npm run trial:world -- <command>`). Never calls `process.exit`: it
 * returns the exit code (0 ok, 1 a gate refused or the cook failed, 2 bad arguments).
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateWorld } from './generate.ts';
import { DEFAULT_KITS_ROOT } from './groundSets.ts';
import { parseRecipe, type Recipe } from './recipe.ts';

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
  out.log(`seconds: meshes ${s.meshes.toFixed(1)}, bake ${s.bake.toFixed(1)}, encode ${s.encode.toFixed(1)}, total ${s.total.toFixed(1)}`);
  if (r.catalogSha256 === '') {
    out.error('the cook stopped before writing the world');
    return 1;
  }
  out.log(`catalog sha256 ${r.catalogSha256}`);
  out.log(`world ${r.worldPath}`);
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
    const block = cells ? `, cells ${cells.x0},${cells.z0}..${cells.x1},${cells.z1}` : '';
    out.log(`${r.recipe.id}: seed ${r.recipe.seed}, ${g.cellsX} x ${g.cellsZ} cells of ${g.cellSize} m${block}, detail ${r.recipe.detailTexels} texels`);
  }
  return 0;
}

export async function runCli(argv: string[], out: CliOut): Promise<number> {
  const [command, ...rest] = argv;
  if (command === 'generate') return generate(rest, out);
  if (command === 'recipes') return recipes(out);
  if (command === 'help' || command === undefined) {
    out.log(USAGE);
    return command === undefined ? 2 : 0;
  }
  out.error(`unknown command ${command}\n${USAGE}`);
  return 2;
}
