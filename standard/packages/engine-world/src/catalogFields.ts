/**
 * Readers of the catalog fields format revision 2 added: each returns the value or its default, so no reader repeats
 * the defaults. A revision 1 document (and a revision 2 writer that omits a default) reads as a `standard` material with
 * no family, a white tint and light 255 and 255. A revision 1 mask material has no cutoff written; it reads as
 * `DEFAULT_MASK_CUTOFF`, the half-way cut the phase 2 verifier draws with.
 */
// Types only: this module is on the decode worker's import path, and a run-time import of `@pof-std/contracts` would
// pull its zod schemas into the worker (`engine-stream/test/browserSafe.test.ts` walks that path).
import type { Catalog, CatalogShard, MaterialEntry, MaterialFamily, MaterialKind, Placement } from '@pof-std/contracts';

export const DEFAULT_MASK_CUTOFF = 0.5;

export function materialKind(m: MaterialEntry): MaterialKind {
  return m.kind ?? 'standard';
}

export function materialFamily(m: MaterialEntry): MaterialFamily | undefined {
  return m.family;
}

/** Undefined for an opaque material. */
export function materialAlphaCutoff(m: MaterialEntry): number | undefined {
  return m.alpha === 'mask' ? (m.alphaCutoff ?? DEFAULT_MASK_CUTOFF) : undefined;
}

/** A fresh array each call: r, g, b, a in 0..255. */
export function placementTint(p: Placement): [number, number, number, number] {
  const t = p.tint ?? [255, 255, 255, 255];
  return [t[0], t[1], t[2], t[3]];
}

/** A fresh object each call: sun visibility and sky openness in 0..255. */
export function placementLight(p: Placement): { sun: number; sky: number } {
  return { sun: p.light?.sun ?? 255, sky: p.light?.sky ?? 255 };
}

/** The revision in a format id, the number after its last `/` (`pof.catalog/2` is 2); `catalogFields.test.ts` pins it to `catalogRevision`. */
const formatRevision = (format: string): string => format.slice(format.lastIndexOf('/') + 1);

/** The format revision of a catalog or shard document as a number (`pof.catalog/1` is 1), without the contract's parsers. */
export function catalogFormatRevision(doc: Pick<Catalog, 'format'> | Pick<CatalogShard, 'format'>): number {
  return Number(formatRevision(doc.format));
}

/**
 * Why a world's root catalog and one of its shards cannot be read together, or undefined when they can: both must be
 * of one format revision. Checked where a world's shards are opened, beside the hash check, because one document
 * cannot see the other.
 */
export function catalogShardMismatch(catalog: Pick<Catalog, 'format'>, catalogPath: string, shard: Pick<CatalogShard, 'format'>, shardPath: string): string | undefined {
  if (formatRevision(catalog.format) === formatRevision(shard.format)) return undefined;
  return `the shard ${shardPath} is ${shard.format} but the catalog ${catalogPath} is ${catalog.format}: a world's catalog and its shards must be one format revision`;
}
