/**
 * Building and checking `pof.save/1` documents: canonical JSON, the payload hash, and the
 * refusal-shaped result every store returns.
 */
import { SAVE_FORMAT, type HostRefusal, type SaveDoc, type SaveSlot, type SaveSummary } from '@pof-std/contracts';
import { sha256Hex } from './sha256.ts';

/** What every store operation returns. Stores never throw; a failure is one closed reason. */
export type StoreResult<T> = { ok: true; value: T } | { ok: false; reason: HostRefusal; detail?: string };

export const refuse = (reason: HostRefusal, detail?: string): { ok: false; reason: HostRefusal; detail?: string } =>
  detail === undefined ? { ok: false, reason } : { ok: false, reason, detail: detail.slice(0, 500) };

/** A value as `JSON.stringify` would write it: an object with a `toJSON` (a Date) is what that returns. */
function written(value: unknown): unknown {
  const to = typeof value === 'object' && value !== null ? (value as { toJSON?: unknown }).toJSON : undefined;
  return typeof to === 'function' ? (to.call(value) as unknown) : value;
}

/**
 * JSON with object keys sorted at every depth and no whitespace. `undefined` members are dropped
 * the way `JSON.stringify` drops them; a non-finite number is refused (it has no JSON spelling).
 */
export function canonicalJson(input: unknown): string {
  const value = written(input);
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => (written(v) === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => written(o[k]) !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  throw new Error(`canonicalJson: ${typeof value} has no JSON form`);
}

/** sha256 of the canonical JSON of a save payload: the `hash` field of `pof.save/1`. */
export function payloadHash(payload: unknown): string {
  return sha256Hex(canonicalJson(payload));
}

/** True when `save.hash` matches its payload (false also when the payload cannot be canonicalised). */
export function saveHashMatches(save: SaveDoc): boolean {
  try {
    return payloadHash(save.payload) === save.hash;
  } catch {
    return false;
  }
}

export interface MakeSaveInput {
  gameId: string;
  gameRev: string;
  slot: SaveSlot;
  /** The game's payload schema version. */
  v: number;
  playMs: number;
  payload: unknown;
  /** ISO UTC time; the caller supplies it (the engine owns no clock). */
  at: string;
}

export function makeSave(input: MakeSaveInput): SaveDoc {
  return {
    format: SAVE_FORMAT,
    v: input.v,
    gameId: input.gameId,
    gameRev: input.gameRev,
    slot: input.slot,
    at: input.at,
    playMs: input.playMs,
    payload: input.payload,
    hash: payloadHash(input.payload),
  };
}

export function summaryOf(save: SaveDoc): SaveSummary {
  return { slot: save.slot, v: save.v, at: save.at, playMs: save.playMs };
}
