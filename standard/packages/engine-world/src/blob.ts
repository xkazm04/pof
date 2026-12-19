import type { ResourceDescriptor } from '@pof-std/contracts';

export type BlobReason = 'bad-magic' | 'truncated' | 'bad-length' | 'bad-reserved' | 'bad-flags' | 'bad-codec' | 'too-large' | 'bad-value';
export type BlobResult<T> = { ok: true; value: T } | { ok: false; reason: BlobReason; detail: string };

/** Explicit ceilings a decoder checks, with checked arithmetic, before it allocates. */
export interface DecodeLimits {
  maxVertices: number;
  maxIndices: number;
  maxSamples: number;
  maxBytes: number;
}

export const DEFAULT_LIMITS: DecodeLimits = {
  maxVertices: 16_777_216,
  maxIndices: 50_331_648,
  maxSamples: 1025,
  maxBytes: 268_435_456,
};

/** Fetches a content-addressed blob by its sha256. */
export interface BlobResolver {
  get(sha256: string): Promise<Uint8Array>;
}

/**
 * Decode ceilings taken from a descriptor, so a decoder allows exactly what the catalog declares. `maxBytes` bounds
 * every allocation a decoder makes, decoded arrays included: for a mesh it is the largest of the stored size, the
 * decoded vertex bytes (vertexCount * vertexStride) and the largest LOD's decoded index bytes, because a compressed
 * PMS1 blob decodes larger than it is stored. It is therefore not a check that a mesh blob is at most `d.bytes`; a
 * caller that wants that checks `bytes.length` itself.
 */
export function limitsFor(d: ResourceDescriptor): DecodeLimits {
  if (d.kind === 'mesh') {
    const indexBytes = Math.max(...d.lods.map((l) => l.indexCount)) * (d.indexWidth / 8);
    return {
      ...DEFAULT_LIMITS,
      maxVertices: d.vertexCount,
      maxIndices: d.lods.reduce((n, l) => n + l.indexCount, 0),
      maxBytes: Math.max(d.bytes, d.vertexCount * d.vertexStride, indexBytes),
    };
  }
  if (d.kind === 'heightfield') return { ...DEFAULT_LIMITS, maxSamples: d.samples, maxBytes: d.bytes };
  return { ...DEFAULT_LIMITS, maxBytes: d.bytes };
}
