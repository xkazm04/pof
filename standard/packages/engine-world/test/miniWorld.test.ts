/**
 * The committed miniature world (`fixtures/mini-world`, cooked by `npm run trial:world -- generate
 * --recipe mini --out <this folder>`): the world every later lane develops against. Read with
 * `node:fs` here only; the decoders under test stay free of Node.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard, type LayerEntry, type ResourceDescriptor } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import { decodePhf1, decodePms1, readKtx2Info } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('./fixtures/mini-world/', import.meta.url));
const MIB = 1_048_576;
const bytesOf = (rel: string): Uint8Array => new Uint8Array(readFileSync(join(ROOT, rel)));
const jsonOf = (rel: string): unknown => JSON.parse(new TextDecoder().decode(bytesOf(rel)));
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

function unwrap<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }, what: string): T {
  if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r.issues)}`);
  return r.value;
}

const world = unwrap(parseWorld(jsonOf('world.json')), 'world.json');
const catalog = unwrap(parseCatalog(jsonOf(world.catalog.path)), 'catalog');
const shards: CatalogShard[] = catalog.shards.map((e) => unwrap(parseCatalogShard(jsonOf(e.path)), e.path));
/** Every resource named anywhere, by sha256. */
const resources = new Map<string, ResourceDescriptor>([...catalog.resources, ...shards.flatMap((s) => s.resources)].map((d) => [d.sha256, d]));

/** Bytes of the committed files: the manifest, the catalog, the shards, the blobs and the provenance (not the cook cache or verifier outputs). */
function committedBytes(): number {
  let total = 0;
  const walk = (dir: string): void => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const rel = join(dir, name);
      const st = statSync(join(ROOT, rel));
      if (st.isDirectory()) walk(rel);
      else total += st.size;
    }
  };
  for (const f of ['world.json', 'catalog.json', 'provenance.json']) total += statSync(join(ROOT, f)).size;
  walk('shards');
  walk('blobs');
  return total;
}

describe('the committed miniature world', () => {
  it('parses: the manifest, the catalog and every shard, each file matching its listing', () => {
    expect(world.id).toBe('mini');
    expect(sha256(bytesOf(world.catalog.path))).toBe(world.catalog.sha256);
    expect(shards).toHaveLength(1);
    for (const e of catalog.shards) expect(sha256(bytesOf(e.path)), e.path).toBe(e.sha256);
    expect(shards[0].cells).toHaveLength(4);
  });

  it('holds every blob it names, each hashing to its name', () => {
    expect(resources.size).toBeGreaterThan(20);
    for (const sha of [...resources.keys(), ...world.bootstrap]) {
      const b = bytesOf(join('blobs', sha.slice(0, 2), sha));
      expect(sha256(b), sha).toBe(sha);
      const d = resources.get(sha);
      if (d) expect(b.length, sha).toBe(d.bytes);
    }
  });

  it('decodes every mesh, heightfield and texture container', async () => {
    for (const d of resources.values()) {
      const b = bytesOf(join('blobs', d.sha256.slice(0, 2), d.sha256));
      if (d.kind === 'mesh') {
        const m = await decodePms1(b);
        expect(m.ok, d.sha256).toBe(true);
        if (m.ok) expect(m.value.header.vertexCount).toBe(d.vertexCount);
      } else if (d.kind === 'heightfield') {
        const h = decodePhf1(b);
        expect(h.ok, d.sha256).toBe(true);
        if (h.ok) expect(h.value.samples).toBe(d.samples);
      } else {
        const k = readKtx2Info(b);
        expect(k.ok, d.sha256).toBe(true);
        if (k.ok) expect([k.value.width, k.value.height]).toEqual([d.width, d.height]);
      }
    }
  });

  it('holds a room, two placements sharing a mesh, a mesh with two LODs and a mutation site', () => {
    const cells = shards.flatMap((s) => s.cells.map((c) => ({ s, c })));
    expect(cells.flatMap(({ c }) => c.rooms ?? []).length).toBeGreaterThanOrEqual(1);
    const detail: { s: CatalogShard; l: LayerEntry }[] = cells.flatMap(({ s, c }) => [c.detail, ...(c.rooms ?? []).map((r) => r.detail)].map((l) => ({ s, l })));
    const uses = new Map<string, number>();
    for (const { s, l } of detail) for (const p of l.placements) uses.set(s.resources[p.mesh].sha256, (uses.get(s.resources[p.mesh].sha256) ?? 0) + 1);
    expect(Math.max(...uses.values())).toBeGreaterThanOrEqual(2);
    expect([...resources.values()].some((d) => d.kind === 'mesh' && d.lods.length >= 2)).toBe(true);
    expect(world.mutationSites.length).toBeGreaterThanOrEqual(1);
    expect(cells.flatMap(({ c }) => c.sim.interactables).some((i) => i.kind === 'door')).toBe(true);
  });

  it('is smaller than 3 MiB', () => {
    expect(committedBytes()).toBeLessThan(3 * MIB);
  });
});
