/**
 * CPU reference captures (Task 11, rulings 1, 2, 5 and R24) on a copy of the mini world: the files hash to what the
 * index says, a second run writes the same bytes, a world whose catalog does not hash to `world.json`'s record
 * is refused, and a world is a partial cook only when its catalog leaves a cell without terrain (`isPartialCook`; that
 * a complete cook's review references still refuse a crack is `crack.test.ts`'s, on the 1 km world). The mini world is 64 m across, so the twelve outdoor views (whose oblique cameras stand 25 m back) do
 * not all fit in it; the test passes two in-grid poses of its own: an eye at the spawn and a look down from above the
 * centre.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LEVELS_V1 } from '@pof-std/engine-world';
import { terrainHoles } from '../src/compare.ts';
import { isPartialCook, openReferenceWorld, readReference, reviewPoses, withGround, writeReferences, type ReferenceIndex } from '../src/references.ts';
import { CAMERA, REFERENCE_SIZE, type NamedView } from '../src/views.ts';

const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

let dir: string;
let views: NamedView[];
/** In index order: ids that are not outdoor views or route poses sort by id. */
const IDS = ['mini-above-centre', 'mini-spawn-eye'];
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pof-refs-'));
  cpSync(MINI, dir, { recursive: true });
  const w = await openReferenceWorld(dir);
  const lens = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };
  views = await withGround(w, (ground) => [
    { id: IDS[1], pose: { x: w.world.spawn.x, y: ground(w.world.spawn.x, w.world.spawn.z) + CAMERA.eyeHeight, z: w.world.spawn.z, yaw: w.world.spawn.yaw, pitch: 0, ...lens } },
    { id: IDS[0], pose: { x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01, ...lens } },
  ]);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Every file under `.refs/<policy>/` by name, with its bytes. */
const snapshot = (): Map<string, Buffer> => {
  const at = join(dir, '.refs', LEVELS_V1.id);
  return new Map(readdirSync(at).sort().map((n) => [n, readFileSync(join(at, n))]));
};

describe('writeReferences on the mini world', () => {
  let first: ReferenceIndex;

  it('writes the views, each file hashing to its index entry, with no terrain hole', async () => {
    first = await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'views', poses: views });
    expect(first.policy).toBe(LEVELS_V1.id);
    expect(first.size).toEqual(REFERENCE_SIZE);
    expect(first.catalogSha256).toBe('e0193a2337efc135372a0bc647e43482ad6c12034d7453ef96aa66fcd72e0849');
    expect(first.entries.map((e) => e.id)).toEqual(IDS);
    const files = snapshot();
    expect(JSON.parse(files.get('index.json')!.toString('utf8'))).toEqual(first);
    for (const e of first.entries) {
      const bytes = files.get(e.file)!;
      expect(bytes.length, e.id).toBe(REFERENCE_SIZE.width * REFERENCE_SIZE.height * 8);
      expect(sha(bytes), e.id).toBe(e.sha256);
      expect(e.submitted.instances).toBeGreaterThan(0);
      expect(e.terrainEntities.length).toBeGreaterThan(0);
      expect(e.terrainEntities).toEqual([...new Set(e.terrainEntities)].sort((a, b) => a - b));
      const c = readReference(bytes, first.size);
      expect(terrainHoles(c, new Set(e.terrainEntities))).toBe(0);
      expect(c.entityIds.some((id) => id !== 0), `${e.id} draws something`).toBe(true);
    }
  }, 60_000);

  it('a second run writes byte-identical files', async () => {
    const before = snapshot();
    await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'views', poses: views });
    const after = snapshot();
    expect([...after.keys()]).toEqual([...before.keys()]);
    for (const [name, bytes] of before) expect(after.get(name)!.equals(bytes), name).toBe(true);
  }, 60_000);

  it('the route adds route-000.. to the same index, after the views', async () => {
    const r = await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'route', transitions: 100 });
    expect(r.entries.map((e) => e.id)).toEqual([...IDS, 'route-000', 'route-001', 'route-002']);
    expect(r.entries.slice(-3).map((e) => e.cameraCell)).toEqual([{ x: 0, z: 0 }, { x: 1, z: 1 }, { x: 1, z: 0 }]);
    const files = snapshot();
    for (const e of r.entries) expect(sha(files.get(e.file)!), e.id).toBe(e.sha256);
    // The view entries are untouched by a route run.
    expect(r.entries.slice(0, 2)).toEqual(first.entries);
  }, 60_000);

  it('a second route run, one moving runtime again, writes byte-identical files', async () => {
    const before = snapshot();
    await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'route', transitions: 100 });
    const after = snapshot();
    expect([...after.keys()]).toEqual([...before.keys()]);
    for (const [name, bytes] of before) expect(after.get(name)!.equals(bytes), name).toBe(true);
  }, 60_000);

  it('a run that throws part-way leaves the previous references whole and no temporary folder', async () => {
    const before = snapshot();
    const outside: NamedView = { id: 'outside', pose: { ...views[1].pose, x: -500, z: -500 } };
    await expect(writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'views', poses: [views[0], outside] })).rejects.toThrow(/outside: the pose/);
    const after = snapshot();
    expect([...after.keys()]).toEqual([...before.keys()]);
    for (const [name, bytes] of before) expect(after.get(name)!.equals(bytes), name).toBe(true);
    expect(readdirSync(join(dir, '.refs'))).toEqual([LEVELS_V1.id]);
  }, 60_000);

  it('what review needs the resolved review poses; on a complete cook it is no partial cook: the index records partial false and no entry carries terrain-hole pixels', async () => {
    await expect(writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'review' })).rejects.toThrow(/review poses/);
    const r = await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'review', poses: [{ ...views[0], id: 'review-eye' }] });
    expect(r.partial).toBe(false);
    expect(r.entries.find((e) => e.id === 'review-eye')).toBeDefined();
    // The views and the route are kept beside it; no entry carries the partial cook's field.
    expect(r.entries.every((e) => !('terrainHoles' in e))).toBe(true);
    expect(r.entries.length).toBe(6);
    const onDisk = JSON.parse(readFileSync(join(dir, '.refs', LEVELS_V1.id, 'index.json'), 'utf8')) as ReferenceIndex;
    expect(onDisk.partial).toBe(false);
  }, 60_000);

  it('isPartialCook is decided from the world: the mini world is complete, and a copy whose cell (1, 1) lost its detail terrain is partial', async () => {
    expect(await isPartialCook(await openReferenceWorld(dir))).toBe(false);
    const cut = mkdtempSync(join(tmpdir(), 'pof-refs-partial-'));
    try {
      cpSync(MINI, cut, { recursive: true });
      const shardPath = join(cut, 'shards', '0_0.json');
      const shard = JSON.parse(readFileSync(shardPath, 'utf8')) as { cells: { x: number; z: number; detail: { terrain?: unknown } }[] };
      const cell = shard.cells.find((c) => c.x === 1 && c.z === 1)!;
      delete cell.detail.terrain;
      const shardBytes = Buffer.from(JSON.stringify(shard));
      writeFileSync(shardPath, shardBytes);
      const catalog = JSON.parse(readFileSync(join(cut, 'catalog.json'), 'utf8')) as { shards: { path: string; sha256: string; bytes: number }[] };
      const entry = catalog.shards.find((e) => e.path === 'shards/0_0.json')!;
      entry.sha256 = sha(shardBytes);
      entry.bytes = shardBytes.length;
      const catalogBytes = Buffer.from(JSON.stringify(catalog));
      writeFileSync(join(cut, 'catalog.json'), catalogBytes);
      const world = JSON.parse(readFileSync(join(cut, 'world.json'), 'utf8')) as { catalog: { sha256: string; bytes: number } };
      world.catalog.sha256 = sha(catalogBytes);
      world.catalog.bytes = catalogBytes.length;
      writeFileSync(join(cut, 'world.json'), JSON.stringify(world));
      expect(await isPartialCook(await openReferenceWorld(cut))).toBe(true);
    } finally {
      rmSync(cut, { recursive: true, force: true });
    }
  });

  it('the review poses of a world without the review anchors resolve to none, each with its reason', async () => {
    const { loadReviewSet } = await import('../src/phase3.ts');
    const set = loadReviewSet();
    if (!set.ok) throw new Error(set.errors.join('; '));
    const r = await reviewPoses(await openReferenceWorld(dir), set.value);
    expect(r.resolved).toEqual([]);
    expect(r.failed.length).toBeGreaterThan(0);
    expect(r.failed.every((f) => f.reason.length > 0)).toBe(true);
  });

  it('refuses a world whose catalog does not hash to the value world.json records', async () => {
    const bad = mkdtempSync(join(tmpdir(), 'pof-refs-bad-'));
    try {
      cpSync(MINI, bad, { recursive: true });
      writeFileSync(join(bad, 'catalog.json'), `${readFileSync(join(bad, 'catalog.json'), 'utf8')} `);
      await expect(writeReferences({ worldDir: bad, policy: LEVELS_V1, target: 'bc7', what: 'views', poses: views })).rejects.toThrow(/catalog/);
    } finally {
      rmSync(bad, { recursive: true, force: true });
    }
  });
});
