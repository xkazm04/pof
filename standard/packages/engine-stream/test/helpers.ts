/** Fixtures for the decode-path tests: the texture fixtures, three's Basis binaries and the miniature world, read with node:fs. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard, type ResourceDescriptor, type TextureResource } from '@pof-std/contracts';
import type { CodecBinaries } from '../src/index.ts';

/** What the Basis glue's Node branch reads as `require`. */
export const nodeRequire = createRequire(import.meta.url);

export function basisBinaries(): CodecBinaries {
  const script = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'), 'utf8');
  const wasm = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm'));
  return { basisScript: script, basisWasm: new Uint8Array(wasm.buffer, wasm.byteOffset, wasm.byteLength) };
}

const TEXTURES = fileURLToPath(new URL('./fixtures/textures/', import.meta.url));
export const textures = JSON.parse(readFileSync(join(TEXTURES, 'fixtures.json'), 'utf8')) as Record<string, { descriptor: TextureResource; rgb: number[] }>;
export const textureBlob = (name: string): Uint8Array => new Uint8Array(readFileSync(join(TEXTURES, `${name}.ktx2`)));

// The miniature world of engine-world's tests (the same ten lines as its fixtureWorld.ts).
const WORLD = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const bytesOf = (rel: string): Uint8Array => new Uint8Array(readFileSync(join(WORLD, rel)));
const jsonOf = (rel: string): unknown => JSON.parse(new TextDecoder().decode(bytesOf(rel)));
function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
const world = ok(parseWorld(jsonOf('world.json')));
const catalog = ok(parseCatalog(jsonOf(world.catalog.path)));
export const shard: CatalogShard = ok(parseCatalogShard(jsonOf(catalog.shards[0].path)));
export const blobOf = (d: ResourceDescriptor): Uint8Array => bytesOf(join('blobs', d.sha256.slice(0, 2), d.sha256));

/** A copy that owns its own buffer, for calls that transfer their input. */
export const copy = (b: Uint8Array): Uint8Array => b.slice();
