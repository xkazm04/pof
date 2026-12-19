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
