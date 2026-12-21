/**
 * Safe readers for the Hall read model's open (`catchall`) fields: the sources carry kind-specific extras
 * (`inGame`, `cast`, `failing`, `action`, `requests`, media facts) that the schema keeps as JSON values. Each reader
 * answers the value only when it has the expected type, so a missing or odd field reads as absent, never as 0.
 */
import type { JsonValue } from '@/lib/floor/types';

export type Loose = { [k: string]: JsonValue } | Record<string, unknown>;

export const obj = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
export const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
export const bool = (v: unknown): boolean => v === true;

/** A field of an open object. */
export const at = (o: unknown, k: string): unknown => obj(o)?.[k];
export const atStr = (o: unknown, k: string) => str(at(o, k));
export const atNum = (o: unknown, k: string) => num(at(o, k));
export const atArr = (o: unknown, k: string) => arr(at(o, k));
