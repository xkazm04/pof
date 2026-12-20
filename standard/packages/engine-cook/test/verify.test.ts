import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TextureResource } from '@pof-std/contracts';
import { cellEntityId, readKtx2Info, uastcLevelBytes } from '@pof-std/engine-world';
import { encodeFakeKtx2 } from '../src/fakeKtx.ts';
import { reportMarkdown, verifyWorld, type VerifyReport } from '../src/index.ts';
import { runCli } from '../src/main.ts';
import { heightfieldFrameProblems } from '../src/verify/verify.ts';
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

const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
/** Rewrites catalog.json through `edit` and fixes its listing in world.json (after `editWorld`, if given). */
async function editCatalog(root: string, edit: (c: Record<string, any>) => void, editWorld?: (w: Record<string, any>) => void): Promise<void> {
  const c = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
  edit(c);
  const text = JSON.stringify(c);
  await writeFile(join(root, 'catalog.json'), text);
  const w = JSON.parse(await readFile(join(root, 'world.json'), 'utf8'));
  editWorld?.(w);
  w.catalog.sha256 = sha256(text);
  w.catalog.bytes = Buffer.byteLength(text);
  await writeFile(join(root, 'world.json'), JSON.stringify(w));
}
/** Rewrites shard (x, z) through `edit` and fixes its listing in the catalog (and the catalog's in world.json). */
async function editShard(root: string, x: number, z: number, edit: (s: Record<string, any>) => void): Promise<void> {
  const path = join(root, 'shards', `${x}_${z}.json`);
  const s = JSON.parse(await readFile(path, 'utf8'));
  edit(s);
  const text = JSON.stringify(s);
  await writeFile(path, text);
  await editCatalog(root, (c) => {
    const e = c.shards.find((q: { x: number; z: number }) => q.x === x && q.z === z);
    e.sha256 = sha256(text);
    e.bytes = Buffer.byteLength(text);
  });
}

/** Puts `bytes` into the world's store and returns the descriptor the cook would write for it (16x16 base colour). */
async function putTexture(root: string, bytes: Uint8Array, supercompression: 'none' | 'zstd'): Promise<TextureResource> {
  const sha = sha256(bytes);
  await mkdir(join(root, 'blobs', sha.slice(0, 2)), { recursive: true });
  await writeFile(blobPath(root, sha), bytes);
  const info = readKtx2Info(bytes);
  if (!info.ok) throw new Error(info.detail);
  return {
    kind: 'texture', sha256: sha, bytes: bytes.length, codec: 'ktx2-uastc', codecVersion: 1, width: info.value.width, height: info.value.height,
    supercompression, channels: 'rgb', transfer: 'srgb', role: 'baseColor', gutter: 0,
    levels: info.value.levels.map((l) => ({ offset: l.offset, bytes: l.bytes, sha256: sha256(bytes.subarray(l.offset, l.offset + l.bytes)) })),
  };
}

/** A minimal KTX2 container (header and level index, no data format descriptor) holding `stored` level 0 first, zstd scheme. */
function zstdContainer(width: number, height: number, stored: Uint8Array[]): Uint8Array {
  const at0 = 80 + stored.length * 24;
  const out = new Uint8Array(at0 + stored.reduce((n, l) => n + l.length, 0));
  const dv = new DataView(out.buffer);
  out.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
  [0, 1, width, height, 0, 0, 1, stored.length, 2].forEach((w, i) => dv.setUint32(12 + i * 4, w, true));
  let at = at0;
  stored.forEach((l, i) => {
    dv.setBigUint64(80 + i * 24, BigInt(at), true);
    dv.setBigUint64(88 + i * 24, BigInt(l.length), true);
    dv.setBigUint64(96 + i * 24, BigInt(uastcLevelBytes(width, height, i)), true);
    out.set(l, at);
    at += l.length;
  });
  return out;
}

const solid16 = (rgb: [number, number, number]) => {
  const rgba = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) rgba.set([...rgb, 255], i * 4);
  return { width: 16, height: 16, rgba };
};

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

  it('refuses a shard of another format revision than the catalog, naming both, and passes the world all revision 1', async () => {
    const root = await world();
    const toR1 = (d: Record<string, any>, format: string): void => {
      d.format = format;
      for (const m of d.materials) {
        delete m.kind;
        delete m.family;
        delete m.alphaCutoff;
      }
    };
    await editShard(root, 1, 0, (s) => toR1(s, 'pof.catalog-shard/1'));
    const mixed = await verify(root);
    expect(problemsFor(mixed, /pof\.catalog-shard\/1.*pof\.catalog\/2/).map((p) => p.where)).toEqual(['shard 1,0']);
    for (const [x, z] of [[0, 0], [0, 1], [1, 1]]) await editShard(root, x, z, (s) => toR1(s, 'pof.catalog-shard/1'));
    await editCatalog(root, (c) => toR1(c, 'pof.catalog/1'));
    const r1 = await verify(root);
    expect(r1.problems).toEqual([]);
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

  it('refuses a heightfield whose extent is not its frame: one problem per layer or sim field that uses it', async () => {
    // Cell (1, 0)'s heightfield claims 3 m spacing: 12 m over a 16 m cell (the blob holds 4 m, so its own check fails too).
    const root = await world();
    await editShard(root, 1, 0, (s) => {
      s.resources.find((d: { kind: string }) => d.kind === 'heightfield').spacing = 3;
    });
    const r = await verify(root);
    const extent = r.problems.filter((p) => /spans 12 m/.test(p.detail));
    expect(extent.map((p) => p.where)).toEqual(['cell 1,0 detail', 'cell 1,0 sim']);
    expect(extent.every((p) => p.blob === kit.cellHf.sha256 && /the frame is 16 x 16 m/.test(p.detail))).toBe(true);
    // The root's heightfield (5 samples, 8 m) spans the 32 m grid; at 4 m it spans 16.
    const rootWorld = await world();
    await editCatalog(rootWorld, (c) => {
      c.resources.find((d: { kind: string }) => d.kind === 'heightfield').spacing = 4;
    });
    const rr = await verify(rootWorld);
    expect(rr.problems.filter((p) => /spans 16 m/.test(p.detail))).toEqual([
      { blob: kit.rootHf.sha256, where: 'root', detail: expect.stringMatching(/the frame is 32 x 32 m/) },
    ]);
  });

  it('refuses a terrain stride that does not divide its heightfield (the contract refuses the shard first)', async () => {
    const root = await world();
    await editShard(root, 0, 1, (s) => {
      s.cells[0].detail.terrain.stride = 3;
    });
    const r = await verify(root);
    expect(r.ok).toBe(false);
    expect(problemsFor(r, /^shard 0,1 .*stride/)).toHaveLength(1);
  });

  it('heightfieldFrameProblems: extent against the frame and stride against the intervals, without the contract', () => {
    const hf = { kind: 'heightfield', sha256: 'a'.repeat(64), bytes: 100, codec: 'phf1', codecVersion: 1, samples: 5, spacing: 4 } as const;
    expect(heightfieldFrameProblems(hf, 16, 16, 1)).toEqual([]);
    expect(heightfieldFrameProblems(hf, 16, 16, 4)).toEqual([]);
    expect(heightfieldFrameProblems(hf, 16, 16)).toEqual([]);
    expect(heightfieldFrameProblems(hf, 16, 16, 3)).toEqual(['stride 3 does not divide the heightfield\'s 4 intervals']);
    expect(heightfieldFrameProblems(hf, 16, 16, 1000)).toEqual(['stride 1000 does not divide the heightfield\'s 4 intervals']);
    expect(heightfieldFrameProblems(hf, 32, 16)).toEqual(['heightfield spans 16 m ((5 - 1) x 4 m), the frame is 32 x 16 m']);
    expect(heightfieldFrameProblems({ ...hf, spacing: 3 }, 16, 16, 2)).toEqual(['heightfield spans 12 m ((5 - 1) x 3 m), the frame is 16 x 16 m']);
    expect(heightfieldFrameProblems(undefined, 16, 16, 1)).toEqual(['the heightfield index names no resource']);
    expect(heightfieldFrameProblems({ ...kit.red }, 16, 16, 1)).toEqual(['the heightfield index names a texture']);
  });

  it('names the texture and a layer that uses it when its descriptor lies about the width, a level length or a level sha256', async () => {
    const lies: [string, (d: Record<string, any>) => void, RegExp][] = [
      ['width', (d) => { d.width = 20; }, /^texture width: the descriptor says 20, the blob holds 16$/],
      ['level length', (d) => { d.levels[0].bytes -= 4; }, /^texture level 0 stored length: the descriptor says \d+, the blob holds \d+$/],
      ['level sha256', (d) => { d.levels[0].sha256 = 'f'.repeat(64); }, /^texture level 0 sha256: the descriptor says f{64}/],
    ];
    for (const [name, lie, expected] of lies) {
      const root = await world({ cells: 1 });
      await editShard(root, 0, 0, (s) => lie(s.resources.find((d: { sha256: string }) => d.sha256 === kit.red.sha256)));
      const r = await verify(root);
      expect(r.ok, name).toBe(false);
      const mine = r.problems.filter((p) => p.blob === kit.red.sha256 && expected.test(p.detail));
      expect(mine.map((p) => p.where), name).toEqual(['cell 0,0 detail']);
    }
  });

  it('inflates every texture level: a zstd level of the wrong length or a truncated stream is a problem at that texture', async () => {
    // 16x16: levels of 256, 64, 16, 16 and 16 bytes.
    const raw = [0, 1, 2, 3, 4].map((i) => new Uint8Array(uastcLevelBytes(16, 16, i)).fill(i + 1));
    const z = (b: Uint8Array) => new Uint8Array(zstdCompressSync(b));
    const cases: [string, Uint8Array[], RegExp][] = [
      ['short level', raw.map((l, i) => z(i === 1 ? l.subarray(0, 48) : l)), /^texture level 1 inflates to 48 bytes, a 16x16 UASTC level 1 is 64$/],
      ['long level', raw.map((l, i) => z(i === 2 ? new Uint8Array(32) : l)), /^texture level 2 inflates to more than the 16 bytes a 16x16 UASTC level 2 is$/],
      // Node 24 hands back what it inflated before the cut (nothing, here) rather than throwing; either way it is named.
      ['truncated stream', raw.map((l, i) => (i === 0 ? z(l).subarray(0, z(l).length - 3) : z(l))), /^texture level 0 (does not inflate: |inflates to \d+ bytes, a 16x16 UASTC level 0 is 256$)/],
    ];
    for (const [name, stored, expected] of cases) {
      const root = await world({ cells: 1 });
      const d = await putTexture(root, zstdContainer(16, 16, stored), 'zstd');
      await editShard(root, 0, 0, (s) => {
        s.resources[s.resources.findIndex((q: { sha256: string }) => q.sha256 === kit.red.sha256)] = d;
      });
      const r = await verify(root);
      expect(r.problems.filter((p) => p.blob === d.sha256), name).toEqual([{ blob: d.sha256, where: 'cell 0,0 detail', detail: expect.stringMatching(expected) }]);
    }
  });

  it('counts the same pixels stored once with none and once with zstd as container-only duplicates', async () => {
    const root = await world({ cells: 1 });
    const image = solid16([200, 30, 30]);
    const plain = await putTexture(root, encodeFakeKtx2(image, { channels: 'rgb', transfer: 'srgb' }), 'none');
    const packed = await putTexture(root, encodeFakeKtx2(image, { channels: 'rgb', transfer: 'srgb', zstdLevel: 3 }), 'zstd');
    expect(plain.sha256).not.toBe(packed.sha256);
    // The shard's red becomes the plain container, the root's green the zstd one.
    await editShard(root, 0, 0, (s) => {
      s.resources[s.resources.findIndex((q: { sha256: string }) => q.sha256 === kit.red.sha256)] = plain;
    });
    await editCatalog(root, (c) => {
      c.resources[c.resources.findIndex((q: { sha256: string }) => q.sha256 === kit.green.sha256)] = packed;
    }, (w) => {
      w.bootstrap = w.bootstrap.map((sha: string) => (sha === kit.green.sha256 ? packed.sha256 : sha));
    });
    const r = await verify(root);
    expect(r.problems).toEqual([]);
    expect(r.byKind.texture.blobs).toBe(2);
    expect(r.containerOnlyDuplicates).toBe(2);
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
