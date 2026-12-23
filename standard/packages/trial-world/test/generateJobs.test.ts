/**
 * The cook's determinism across job counts, on its own so the gate runs it beside generate.test.ts: one job
 * against three on a synthetic miniature of four shards gives byte-identical files.
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyWorld, writeFakeKtxTool } from '@pof-std/engine-cook';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateWorld, parseRecipe, type Recipe } from '../src/index.ts';

const MINUTE = 60_000;
const recipe = (): Recipe => {
  const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/mini.json', import.meta.url)), 'utf8')));
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
};
const shardFiles = async (root: string): Promise<Map<string, Buffer>> => {
  const out = new Map<string, Buffer>();
  for (const f of (await readdir(join(root, 'shards'))).sort()) out.set(f, await readFile(join(root, 'shards', f)));
  return out;
};

describe('generateWorld across job counts', () => {
  let tmp: string;
  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pof-generate-jobs-'));
  });
  afterAll(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  // One job against three on four shards proves what a one-shard comparison would, and more; the two cooks are
  // independent folders, so they run side by side.
  it('gives byte-identical files with one job and with three on a world of four shards', async () => {
    const tool = await writeFakeKtxTool(join(tmp, 'ktx'));
    const four = { ...recipe(), grid: { ...recipe().grid, shardCells: 1 } };
    const [one, three] = [join(tmp, 'four-1'), join(tmp, 'four-3')];
    const [a, b] = await Promise.all([
      generateWorld({ recipe: { ...four, jobs: 1 }, out: one, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool }),
      generateWorld({ recipe: { ...four, jobs: 3 }, out: three, kitsRoot: join(tmp, 'no-kits'), synthetic: true, tool }),
    ]);
    expect(a.gates.filter((f) => f.state === 'refuse')).toEqual([]);
    expect(b.catalogSha256).toBe(a.catalogSha256);
    const files = await shardFiles(one);
    expect([...files.keys()]).toEqual(['0_0.json', '0_1.json', '1_0.json', '1_1.json']);
    expect(await shardFiles(three)).toEqual(files);
    expect(await readFile(join(three, 'world.json'))).toEqual(await readFile(join(one, 'world.json')));
    expect(await readFile(join(three, 'provenance.json'))).toEqual(await readFile(join(one, 'provenance.json')));
    expect((await verifyWorld({ root: three, transcodeSample: 0, views: false })).problems).toEqual([]);
    // Two whole cooks: the limit is there for one that hangs, not for how fast a busy machine cooks.
  }, 10 * MINUTE);

});
