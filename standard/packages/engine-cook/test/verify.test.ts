import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cellEntityId } from '@pof-std/engine-world';
import { reportMarkdown, verifyWorld, type VerifyReport } from '../src/index.ts';
import { runCli } from '../src/main.ts';
import { buildWorld, cookKit, type Kit, type WorldOptions } from './verifyFixture.ts';

let base: string;
let kit: Kit;
let worlds = 0;
beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'cook-verify-'));
  kit = await cookKit(join(base, 'kit'));
});
afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

const world = (o: WorldOptions = {}) => buildWorld(kit, join(base, `w${worlds++}`), o);
const verify = (root: string, transcodeSample = 0) => verifyWorld({ root, transcodeSample, views: false });
const blobPath = (root: string, sha: string) => join(root, 'blobs', sha.slice(0, 2), sha);
const problemsFor = (r: VerifyReport, re: RegExp) => r.problems.filter((p) => re.test(`${p.where} ${p.detail}`));

async function blobLengths(root: string): Promise<number[]> {
  const out: number[] = [];
  for (const d of await readdir(join(root, 'blobs'))) for (const f of await readdir(join(root, 'blobs', d))) out.push((await stat(join(root, 'blobs', d, f))).size);
  return out;
}

describe('verifyWorld', () => {
  it('passes a clean world: stored bytes are the distinct blobs, a mesh placed 5 times counts once', async () => {
    const root = await world();
    const r = await verify(root);
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.format).toBe('pof.cook-verify/1');
    expect([r.world, r.revision, r.cells, r.shards]).toEqual(['verify-world', 1, 4, 4]);
    const lengths = await blobLengths(root);
    expect(r.blobs).toBe(lengths.length - 1); // the kit's twin mesh is in the store but not in this world
    expect(r.storedBytes).toBe(lengths.reduce((a, b) => a + b, 0) - kit.meshTwin.bytes);
    expect(r.byKind.mesh).toEqual({ blobs: 1, storedBytes: kit.mesh.bytes });
    expect(r.byKind.texture).toEqual({ blobs: 2, storedBytes: kit.red.bytes + kit.green.bytes });
    expect(r.byKind.heightfield).toEqual({ blobs: 2, storedBytes: kit.cellHf.bytes + kit.rootHf.bytes });
    expect(r.passesFourGiB).toBe(false);
    expect(r.unreadableBlobs).toBe(0);
    expect(r.containerOnlyDuplicates).toBe(0);
    expect(r.bootstrap.codeAndDecoders).toBe('unmeasured');
    expect(r.bootstrap.blobs).toBe(2);
    expect(r.bootstrap.storedBytes).toBe(kit.rootHf.bytes + kit.green.bytes);
    const files = (await stat(join(root, 'world.json'))).size + (await stat(join(root, 'catalog.json'))).size;
    expect(r.bootstrap.plusManifestAndCatalog).toBe(r.bootstrap.storedBytes + files);
    // 4 terrains + 5 placements + the root terrain
    expect(r.entities).toBe(10);
    expect(Object.keys(r.demand)).toEqual(['walk']);
    expect(r.demand.walk.desktop.initialBytes).toBeGreaterThan(0);
    expect(r.demand.walk.phoneFloor.turnovers).toBe(r.demand.walk.phoneFloor.admittedBytes / 419430400);
    expect(r.transcoded).toEqual({ sampled: 0, failed: 0, msPerMegapixel: 'unmeasured' });
  });

  it('transcodes a seeded sample of textures to BC7 and times it', async () => {
    const r = await verify(await world(), 32);
    expect(r.ok).toBe(true);
    expect(r.transcoded.sampled).toBe(2);
    expect(r.transcoded.failed).toBe(0);
    expect(r.transcoded.msPerMegapixel).toEqual({ bc7: expect.any(Number) });
  });

  it('names the blob and a cell that needs it when one byte is flipped', async () => {
    const root = await world();
    const path = blobPath(root, kit.mesh.sha256);
    const bytes = await readFile(path);
    bytes[bytes.length >> 1] ^= 0xff;
    await writeFile(path, bytes);
    const r = await verify(root);
    expect(r.ok).toBe(false);
    const p = r.problems.find((q) => q.blob === kit.mesh.sha256);
    expect(p?.where).toBe('cell 0,0 detail');
    expect(p?.detail).toMatch(/hashes to/);
  });

  it('reports a deleted blob as missing', async () => {
    const root = await world();
    await unlink(blobPath(root, kit.red.sha256));
    const r = await verify(root, 32);
    expect(r.ok).toBe(false);
    expect(r.problems.find((q) => q.blob === kit.red.sha256)?.detail).toMatch(/missing/);
    expect(r.byKind.texture.blobs).toBe(1);
    expect(r.transcoded.failed).toBe(1);
  });

  it('names the mesh whose descriptor claims one vertex too many', async () => {
    const r = await verify(await world({ vertexCountDelta: 1 }));
    expect(r.ok).toBe(false);
    const p = r.problems.find((q) => q.blob === kit.mesh.sha256);
    expect(p?.detail).toMatch(/vertexCount/);
    expect(p?.detail).toMatch(/5/);
  });

  it('refuses an entity id used twice at one level across two shards', async () => {
    const r = await verify(await world({ duplicateEntity: true }));
    expect(r.ok).toBe(false);
    const id = cellEntityId({ originX: 0, originZ: 0, cellSize: 16, cellsX: 2, cellsZ: 2, shardCells: 1, heightMin: 0, heightMax: 10 }, 0, 0, 1);
    expect(problemsFor(r, new RegExp(`entity ${id}\\b`))).toHaveLength(1);
  });

  it('refuses a teleport outside the grid', async () => {
    const r = await verify(await world({ teleport: { x: 40, z: 8 } }));
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([expect.objectContaining({ where: 'world', detail: expect.stringMatching(/teleport gate/) })]);
  });

  it('refuses an interactable whose target is neither a teleport nor a room', async () => {
    const r = await verify(await world({ target: 'nowhere' }));
    expect(r.problems).toEqual([expect.objectContaining({ where: 'cell 0,0 sim', detail: expect.stringMatching(/nowhere/) })]);
  });

  it('counts two containers with equal decoded content as container-only duplicates', async () => {
    const r = await verify(await world({ twin: true }));
    expect(r.ok).toBe(true);
    expect(r.byKind.mesh.blobs).toBe(2);
    expect(r.containerOnlyDuplicates).toBe(2);
  });

  it('refuses a shard whose bytes no longer match the catalog', async () => {
    const root = await world();
    const path = join(root, 'shards', '1_0.json');
    await writeFile(path, `${await readFile(path, 'utf8')} `);
    const r = await verify(root);
    expect(problemsFor(r, /^shard 1,0 /).length).toBeGreaterThan(0);
  });

  it('names a blob truncated on disk and the cell that needs it, and leaves it out of the totals', async () => {
    const root = await world();
    const path = blobPath(root, kit.mesh.sha256);
    await writeFile(path, (await readFile(path)).subarray(0, kit.mesh.bytes - 9));
    const r = await verify(root);
    expect(r.ok).toBe(false);
    const mine = r.problems.filter((q) => q.blob === kit.mesh.sha256);
    expect(mine.map((q) => q.where)).toEqual(['cell 0,0 detail', 'cell 0,0 detail']);
    expect(mine.map((q) => q.detail).join(' ')).toMatch(new RegExp(`${kit.mesh.bytes - 9} bytes, the descriptor says ${kit.mesh.bytes}`));
    expect(r.unreadableBlobs).toBe(1);
    expect(r.byKind.mesh).toEqual({ blobs: 0, storedBytes: 0 });
  });

  it('names a descriptor whose bytes lie while the blob is intact', async () => {
    const r = await verify(await world({ meshBytesDelta: 7 }));
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([
      { blob: kit.mesh.sha256, where: 'cell 0,0 detail', detail: `mesh is ${kit.mesh.bytes} bytes, the descriptor says ${kit.mesh.bytes + 7}` },
    ]);
    expect(r.unreadableBlobs).toBe(0);
  });

  it('names the room for a corrupt blob reachable only from a room, and root for one reachable only from the root', async () => {
    const root = await world({ room: true });
    for (const sha of [kit.meshTwin.sha256, kit.rootHf.sha256]) {
      const bytes = await readFile(blobPath(root, sha));
      bytes[bytes.length - 1] ^= 0x01;
      await writeFile(blobPath(root, sha), bytes);
    }
    const r = await verify(root);
    expect(r.ok).toBe(false);
    expect(r.problems.find((q) => q.blob === kit.meshTwin.sha256)?.where).toBe('cell 1,1 room vault');
    expect(r.problems.find((q) => q.blob === kit.rootHf.sha256)?.where).toBe('root');
  });

  it('gives the same sorted problems on every run of the same broken world', async () => {
    const root = await world({ room: true, target: 'nowhere' });
    for (const sha of [kit.mesh.sha256, kit.meshTwin.sha256, kit.rootHf.sha256]) {
      const bytes = await readFile(blobPath(root, sha));
      bytes[0] ^= 0xff;
      await writeFile(blobPath(root, sha), bytes);
    }
    await unlink(blobPath(root, kit.red.sha256));
    const a = await verify(root, 32);
    const b = await verify(root, 32);
    expect(a.problems.length).toBeGreaterThan(4);
    expect(b.problems).toEqual(a.problems);
    const order = (p: VerifyReport['problems'][number]) => [p.where, p.blob ?? '', p.detail].join('\u0000');
    expect(a.problems.map(order)).toEqual(a.problems.map(order).sort());
  });

  it('counts unreadable blobs instead of treating them as zero: they are left out, named, and the 4 GiB check cannot pass', async () => {
    const root = await world();
    await unlink(blobPath(root, kit.red.sha256));
    const r = await verify(root);
    expect(r.unreadableBlobs).toBe(1);
    expect(r.blobs).toBe(4);
    expect(r.passesFourGiB).toBe(false);
    expect(reportMarkdown(r)).toMatch(/totals exclude 1 unreadable blobs/i);
    expect(reportMarkdown(await verify(await world()))).not.toMatch(/totals exclude/i);
  });

  it('answers a folder without world.json with one problem at world', async () => {
    const r = await verify(join(base, 'empty'));
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual([expect.objectContaining({ where: 'world' })]);
  });
});

describe('reportMarkdown', () => {
  it('states the verdict, the totals and every problem', async () => {
    const r = await verify(await world({ target: 'nowhere' }));
    const md = reportMarkdown(r);
    expect(md).toMatch(/FAIL/);
    expect(md).toContain('cell 0,0 sim');
    expect(md).toContain('walk');
    expect(md).toMatch(/sampled/);
  });
});

describe('cook verify', () => {
  const capture = () => {
    const lines: string[] = [];
    return { lines, out: { log: (s: string) => lines.push(s), error: (s: string) => lines.push(s) } };
  };

  it('prints the report, writes verify-report.json and exits 0 for a clean world', async () => {
    const root = await world();
    const { lines, out } = capture();
    expect(await runCli(['verify', '--world', root, '--transcode-sample', '1'], out)).toBe(0);
    expect(lines.join('\n')).toMatch(/PASS/);
    const json = JSON.parse(await readFile(join(root, 'verify-report.json'), 'utf8')) as VerifyReport;
    expect(json.ok).toBe(true);
    expect(json.transcoded.sampled).toBe(1);
  });

  it('exits 1 for a folder that does not exist without creating it, and 2 for bad arguments', async () => {
    const empty = join(base, 'empty-cli');
    const { lines, out } = capture();
    expect(await runCli(['verify', '--world', empty], out)).toBe(1);
    expect(existsSync(empty)).toBe(false);
    expect(lines.join('\n')).toContain('`world`');
    expect(await runCli(['verify'], out)).toBe(2);
    expect(await runCli(['verify', '--world', empty, '--transcode-sample', 'x'], out)).toBe(2);
    expect(await runCli(['verify', '--world', empty, '--bogus'], out)).toBe(2);
  });

  it('renders views at a texture target and extra viewpoints: --view-texels and --view-at', async () => {
    const root = await world();
    const views = join(base, 'cli-views');
    const { out } = capture();
    expect(await runCli(['verify', '--world', root, '--transcode-sample', '0', '--views', '--views-dir', views, '--view-texels', '512', '--view-at', '8,8,0', '--view-at', '-0.5e1,20,-90'], out)).toBe(1);
    // The second point (-5, 20) is outside the 32 m grid: a problem, and its views are not written.
    const json = JSON.parse(await readFile(join(root, 'verify-report.json'), 'utf8')) as VerifyReport;
    expect(json.problems).toEqual([{ where: 'world', detail: expect.stringContaining('(-5, 20)') }]);
    const files = await readdir(views);
    expect(files).toContain('at-1-eye.png');
    expect(files).toContain('at-1-oblique.png');
    expect(files).not.toContain('at-2-eye.png');
  });

  it('refuses a bad --view-texels or --view-at, or either without --views, with exit 2', async () => {
    const root = join(base, 'never-read');
    const usage = async (args: string[], message: string) => {
      const { lines, out } = capture();
      expect(await runCli(['verify', '--world', root, ...args], out), args.join(' ')).toBe(2);
      expect(lines.join('\n')).toContain(message);
    };
    for (const v of ['63', '4097', '256.5', 'x', '1e3', '']) await usage(['--views', '--view-texels', v], `--view-texels takes an integer from 64 to 4096, got ${v}`);
    await usage(['--views', '--view-texels'], '--view-texels takes an integer from 64 to 4096, got nothing');
    for (const v of ['1,2', '1,2,3,4', '1,x,3', '1,,3', 'Infinity,0,0', '1,2,NaN']) await usage(['--views', '--view-at', v], `--view-at takes <x>,<z>,<yawDegrees> (three finite numbers), got ${v}`);
    await usage(['--views', '--view-at'], '--view-at takes <x>,<z>,<yawDegrees> (three finite numbers), got nothing');
    await usage(['--view-at', '1,2,3'], '--view-at and --view-texels need --views');
    await usage(['--view-texels', '512'], '--view-at and --view-texels need --views');
    expect(existsSync(root)).toBe(false);
  });
});
