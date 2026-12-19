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

/** Decode ceilings taken from a descriptor, so a decoder allows exactly what the catalog declares. */
export function limitsFor(d: ResourceDescriptor): DecodeLimits {
  if (d.kind === 'mesh') {
    return { ...DEFAULT_LIMITS, maxVertices: d.vertexCount, maxIndices: d.lods.reduce((n, l) => n + l.indexCount, 0), maxBytes: d.bytes };
  }
  if (d.kind === 'heightfield') return { ...DEFAULT_LIMITS, maxSamples: d.samples, maxBytes: d.bytes };
  return { ...DEFAULT_LIMITS, maxBytes: d.bytes };
}
