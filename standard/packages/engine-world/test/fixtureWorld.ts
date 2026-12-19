/** Helpers shared by the reading-helper tests: the committed miniature world, read with node:fs. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard, type ResourceDescriptor } from '@pof-std/contracts';
import { decodePhf1, decodePms1, type DecodedMesh, type Heightfield } from '../src/index.ts';

const ROOT = fileURLToPath(new URL('./fixtures/mini-world/', import.meta.url));
const bytesOf = (rel: string): Uint8Array => new Uint8Array(readFileSync(join(ROOT, rel)));
const jsonOf = (rel: string): unknown => JSON.parse(new TextDecoder().decode(bytesOf(rel)));
function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}

export const world = ok(parseWorld(jsonOf('world.json')));
export const catalog = ok(parseCatalog(jsonOf(world.catalog.path)));
export const shard: CatalogShard = ok(parseCatalogShard(jsonOf(catalog.shards[0].path)));

export const blob = (d: ResourceDescriptor): Uint8Array => bytesOf(join('blobs', d.sha256.slice(0, 2), d.sha256));

export function heightfieldOf(index: number): Heightfield {
  const r = decodePhf1(blob(shard.resources[index]));
  if (!r.ok) throw new Error(r.detail);
  return r.value;
}

export async function meshOf(index: number): Promise<DecodedMesh> {
  const r = await decodePms1(blob(shard.resources[index]));
  if (!r.ok) throw new Error(r.detail);
  return r.value;
}
