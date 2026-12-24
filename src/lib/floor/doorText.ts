/**
 * The text half of the Floor Plan's door (`door.ts`): JSON text to a typed value, without touching a file, so a page may
 * use it too. Nothing here throws.
 */
import type { z } from 'zod';
import type { Result } from '@/types/result';

/** Parse JSON text to `unknown`. */
export function jsonOf(text: string | null | undefined): Result<unknown, string> {
  if (text === null || text === undefined) return { ok: false, error: 'no document' };
  try {
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch (e) {
    return { ok: false, error: `not JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** JSON text through a schema: the typed value, or why not (zod issues flattened, at most five). */
export function parseJsonWith<T>(schema: z.ZodType<T>, text: string | null | undefined): Result<T, string> {
  const raw = jsonOf(text);
  if (!raw.ok) return raw;
  return parseWith(schema, raw.data);
}

/** A value through a schema, issues flattened. */
export function parseWith<T>(schema: z.ZodType<T>, value: unknown): Result<T, string> {
  const r = schema.safeParse(value);
  if (r.success) return { ok: true, data: r.data };
  const issues = r.error.issues.slice(0, 5).map((i) => `${i.path.map(String).join('.') || 'value'}: ${i.message}`);
  const more = r.error.issues.length > 5 ? ` (+${r.error.issues.length - 5} more)` : '';
  return { ok: false, error: issues.join('; ') + more };
}

/** A stored JSON column as a loose object, or undefined when it is absent or broken (readers that tolerate rot). */
export function looseObject(text: string | null | undefined): Record<string, unknown> | undefined {
  const raw = jsonOf(text);
  return raw.ok && raw.data !== null && typeof raw.data === 'object' && !Array.isArray(raw.data) ? (raw.data as Record<string, unknown>) : undefined;
}
