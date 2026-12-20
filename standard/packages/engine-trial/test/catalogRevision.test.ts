/**
 * Catalog format revision 2 through the phase 2 runtime (phase 3, Task 2): the committed mini world is revision 2; the
 * same world written back as revision 1 (the `/1` format ids, none of the revision 2 fields) is what phase 2 drew. Both
 * open, settle and capture to the same entity ids and depth, bit for bit, through the binder and the CPU reference, and
 * draw the same instances with the same counts. A world whose catalog and shard are of different revisions is refused
 * where its shards are opened, naming both.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOG_FORMAT_R1, CATALOG_SHARD_FORMAT_R1 } from '@pof-std/contracts';
import { LEVELS_V1 } from '@pof-std/engine-world';
import { captureDifference } from '../src/cullCheck.ts';
import { openReferenceWorld, referencePoses, referenceRig, withGround, type ReferenceShot } from '../src/references.ts';
import { CAMERA, REFERENCE_SIZE, type NamedView } from '../src/views.ts';

const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
type Doc = Record<string, any>;

/** The document as revision 1: the `/1` id, no material kind, family or cutoff, no placement tint or light. */
function asRevision1(doc: Doc): Doc {
  const out = structuredClone(doc);
  out.format = out.root ? CATALOG_FORMAT_R1 : CATALOG_SHARD_FORMAT_R1;
  for (const m of out.materials) {
    delete m.kind;
    delete m.family;
    delete m.alphaCutoff;
  }
  const layers: Doc[] = out.root ? [out.root] : [out.coarse, ...out.cells.flatMap((c: Doc) => [c.coarse, c.detail, ...(c.rooms ?? []).map((r: Doc) => r.detail)])];
  for (const l of layers) for (const p of l.placements) {
    delete p.tint;
    delete p.light;
  }
  return out;
}

/** A copy of the mini world at `dir` with its documents rewritten (each listing rehashed): the catalog and/or the shards. */
function rewrittenCopy(dir: string, o: { catalog: boolean; shards: boolean }): void {
  cpSync(MINI, dir, { recursive: true });
  const read = (rel: string): Doc => JSON.parse(readFileSync(join(dir, rel), 'utf8'));
  const world = read('world.json');
  let catalog = read(world.catalog.path);
  for (const e of catalog.shards) {
    if (!o.shards) continue;
    const bytes = new TextEncoder().encode(JSON.stringify(asRevision1(read(e.path))));
    writeFileSync(join(dir, e.path), bytes);
    e.sha256 = sha256(bytes);
    e.bytes = bytes.byteLength;
  }
  if (o.catalog) catalog = asRevision1(catalog);
  const bytes = new TextEncoder().encode(JSON.stringify(catalog));
  writeFileSync(join(dir, world.catalog.path), bytes);
  world.catalog.sha256 = sha256(bytes);
  world.catalog.bytes = bytes.byteLength;
  writeFileSync(join(dir, 'world.json'), JSON.stringify(world));
}

/** The drawn instances of a shot by what they are (entity, terrain level and place or placement mesh, cell and slot, part, LOD), sorted. */
function drawnInstances(shot: ReferenceShot): string[] {
  const byHandle = new Map(shot.trace.instances.map((i) => [i.handle, i]));
  const draw = shot.frame.draw!;
  return Array.from(draw.handles, (h, k) => {
    const i = byHandle.get(h);
    if (i === undefined) throw new Error(`drawn handle ${h} is not in the trace`);
    const what = i.kind === 'terrain' ? `terrain|${i.level}|${i.x}|${i.z}` : i.kind === 'placement' ? `placement|${i.meshSha}|${i.cellX}|${i.cellZ}|${i.slot}` : `root-placement|${i.meshSha}|${i.slot}`;
    return `${i.entity}|${what}|part ${i.part}|lod ${draw.lods[k]}`;
  }).sort();
}

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'pof-catalog-revision-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('the mini world as revision 2 and as revision 1', () => {
  it('captures every pose to the same entity ids and depth, drawing the same instances with the same counts', async () => {
    const r1Dir = join(tmp, 'r1');
    rewrittenCopy(r1Dir, { catalog: true, shards: true });
    const r2 = await openReferenceWorld(MINI);
    const r1 = await openReferenceWorld(r1Dir);
    expect(r2.catalog.format).toBe('pof.catalog/2');
    expect(r1.catalog.format).toBe('pof.catalog/1');
    expect((await r1.shardLoader().load(0, 0)).format).toBe('pof.catalog-shard/1');
    const lens = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };
    const views: NamedView[] = [
      ...(await withGround(r2, (ground) => [
        { id: 'mini-spawn-eye', pose: { x: r2.world.spawn.x, y: ground(r2.world.spawn.x, r2.world.spawn.z) + CAMERA.eyeHeight, z: r2.world.spawn.z, yaw: r2.world.spawn.yaw, pitch: 0, ...lens } },
        { id: 'mini-above-centre', pose: { x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01, ...lens } },
      ])),
      ...(await referencePoses(r2, 'route', 4)),
    ];
    const rigs = await Promise.all([referenceRig(r2, LEVELS_V1, 'bc7'), referenceRig(r1, LEVELS_V1, 'bc7')]);
    try {
      for (const v of views) {
        const [a, b] = [await rigs[0].shoot(v.id, v.pose), await rigs[1].shoot(v.id, v.pose)];
        expect(a.capture.entityIds.some((id) => id !== 0), `${v.id} draws something`).toBe(true);
        expect(captureDifference(a.capture, b.capture, REFERENCE_SIZE.width), v.id).toBeUndefined();
        // Handle values depend on which tick each group's resources became ready (timing under load), so the draw list is
        // compared as the multiset of what each drawn instance is, never by handle.
        expect(drawnInstances(b), v.id).toEqual(drawnInstances(a));
        expect(a.observation.submitted, v.id).toEqual(b.observation.submitted);
        expect(a.observation.resident, v.id).toEqual(b.observation.resident);
      }
    } finally {
      await Promise.all(rigs.map((r) => r.close()));
    }
  }, 120_000);
});

describe('a world of mixed revisions', () => {
  it('a revision 2 catalog with a revision 1 shard is refused when the shard is opened, naming both', async () => {
    const dir = join(tmp, 'mixed');
    rewrittenCopy(dir, { catalog: false, shards: true });
    const w = await openReferenceWorld(dir);
    const failure = w.shardLoader().load(0, 0);
    await expect(failure).rejects.toThrow(/pof\.catalog-shard\/1/);
    await expect(failure).rejects.toThrow(/pof\.catalog\/2/);
    await expect(failure).rejects.toThrow(/catalog\.json/);
  });

  it('a revision 1 catalog with a revision 2 shard is refused the same way', async () => {
    const dir = join(tmp, 'mixed-other');
    rewrittenCopy(dir, { catalog: true, shards: false });
    const w = await openReferenceWorld(dir);
    await expect(w.shardLoader().load(0, 0)).rejects.toThrow(/pof\.catalog-shard\/2.*pof\.catalog\/1|pof\.catalog\/1.*pof\.catalog-shard\/2/);
  });
});
