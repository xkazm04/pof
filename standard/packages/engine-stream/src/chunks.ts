/**
 * The hand-off of chunks (D15): a sandboxed game frame cannot fetch the world itself, so it asks its host page for
 * the bytes of a blob, or of a range of a texture blob, by sha256. Plain message types and their guards; no I/O.
 */

export interface ChunkRequest {
  kind: 'pof.chunk-request';
  id: number;
  sha256: string;
  /** A range of the blob (a texture's level suffix) and the levels inside it, each verified by its own sha256. */
  range?: { offset: number; bytes: number; levels: { offset: number; bytes: number; sha256: string }[] };
}

export type ChunkReply =
  | { kind: 'pof.chunk-reply'; id: number; ok: true; bytes: ArrayBuffer }
  | { kind: 'pof.chunk-reply'; id: number; ok: false; reason: 'missing' | 'hash' | 'range'; detail: string };

/**
 * Answers the bytes; rejects with an Error whose message starts with the reply's reason (`missing`, `hash`, `range`).
 * `signal` aborts when nobody wants the bytes any more: a source that can hang rejects then, so that the request gives
 * its place to one that is wanted. A source that ignores it keeps the place until it answers.
 */
export interface ChunkSource { get(sha256: string, range?: ChunkRequest['range'], signal?: AbortSignal): Promise<Uint8Array> }

export const CHUNK_REASONS = ['missing', 'hash', 'range'] as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** True when `v` has every key of `required`, no key outside `required` and `optional`. */
function hasKeys(v: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(v);
  return required.every((k) => k in v) && keys.every((k) => required.includes(k) || optional.includes(k));
}
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isSha256 = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isArrayBuffer = (v: unknown): v is ArrayBuffer => Object.prototype.toString.call(v) === '[object ArrayBuffer]';

/** A range with at least one level, every level inside it. */
function isRange(v: unknown): v is NonNullable<ChunkRequest['range']> {
  if (!isRecord(v) || !hasKeys(v, ['offset', 'bytes', 'levels']) || !isCount(v.offset) || !isCount(v.bytes)) return false;
  const start = v.offset;
  const end = start + v.bytes;
  return Array.isArray(v.levels) && v.levels.length > 0 && v.levels.every((l: unknown) =>
    isRecord(l) && hasKeys(l, ['offset', 'bytes', 'sha256']) && isCount(l.offset) && isCount(l.bytes) && isSha256(l.sha256)
    && l.offset >= start && l.offset + l.bytes <= end);
}

export function isChunkRequest(v: unknown): v is ChunkRequest {
  return isRecord(v) && hasKeys(v, ['kind', 'id', 'sha256'], ['range']) && v.kind === 'pof.chunk-request' && isCount(v.id) && isSha256(v.sha256)
    && (!('range' in v) || isRange(v.range));
}

export function isChunkReply(v: unknown): v is ChunkReply {
  if (!isRecord(v) || v.kind !== 'pof.chunk-reply' || !isCount(v.id)) return false;
  if (v.ok === true) return hasKeys(v, ['kind', 'id', 'ok', 'bytes']) && isArrayBuffer(v.bytes);
  if (v.ok === false) {
    return hasKeys(v, ['kind', 'id', 'ok', 'reason', 'detail']) && (CHUNK_REASONS as readonly unknown[]).includes(v.reason) && typeof v.detail === 'string';
  }
  return false;
}

/** The Error a ChunkSource rejects with for a failed reply: its message starts with the reason. */
export function chunkError(reason: (typeof CHUNK_REASONS)[number], detail: string): Error {
  return new Error(`${reason}: ${detail}`);
}
