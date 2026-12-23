/**
 * Server-only: the stored production, read part by part. A damaged part is lost by name and the healthy parts stay; a
 * row that is damaged as a whole is lost as a whole, which is not the same as never having been written.
 */
import { ProductionBodySchema, ProductionSchema, type Production } from '@pof-std/contracts';
import { logDamaged, storedJson } from './damaged';
import type { ProductionRow } from './statusDb';

export const PRODUCTION_PARTS = ['acts', 'characters', 'inventory', 'metrics', 'economy', 'achievements'] as const;
export type ProductionPart = (typeof PRODUCTION_PARTS)[number];
/** The parts every stored production carries; a whole damaged row is repaired only by writing these again together. */
export const PRODUCTION_REQUIRED = ['acts', 'characters', 'inventory'] as const;
const EMPTY: Partial<Record<ProductionPart, unknown[]>> = { acts: [], characters: [], inventory: [], metrics: [] };

export interface StoredProduction {
  /** What can be read; absent when there is no row or nothing of it can be read. */
  production?: Production;
  /** `all`: the row is damaged as a whole. Else the parts that are lost. */
  lost: ProductionPart[] | 'all';
  /** The stored body, healthy and damaged parts as they are; empty when there is none or the row is lost whole. */
  raw: Record<string, unknown>;
}

export function readStoredProduction(row: ProductionRow | undefined): StoredProduction {
  if (!row) return { lost: [], raw: {} };
  const json = storedJson(row.body_json);
  const body = json.ok && json.value && typeof json.value === 'object' && !Array.isArray(json.value) ? json.value as Record<string, unknown> : undefined;
  if (!body) {
    logDamaged(row.game_id, 'production', 'all of it', row.body_json);
    return { lost: 'all', raw: {} };
  }
  const about = { by: row.by, updatedAt: row.updated_at };
  const whole = ProductionSchema.safeParse({ ...body, ...about });
  if (whole.success) return { production: whole.data, lost: [], raw: body };
  const healthy: Record<string, unknown> = {}, lost: ProductionPart[] = [];
  for (const part of PRODUCTION_PARTS) {
    const r = ProductionBodySchema.shape[part].safeParse(body[part]);
    if (r.success) { if (r.data !== undefined) healthy[part] = r.data; continue; }
    lost.push(part);
    logDamaged(row.game_id, 'production part', part, JSON.stringify(body[part]) ?? '', r.error.issues[0]?.message);
  }
  // Each part is well formed but the whole is not (a name that points nowhere, an unknown key): it is shown, and logged.
  if (!lost.length) logDamaged(row.game_id, 'production', 'as a whole', row.body_json, whole.error.issues[0]?.message);
  const empty = Object.fromEntries(Object.entries(EMPTY).filter(([k]) => !(k in healthy)));
  return { production: { ...empty, ...healthy, ...about } as Production, lost, raw: body };
}
