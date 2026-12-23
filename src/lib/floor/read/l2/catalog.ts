/**
 * Server-only: a game's records as the rooms and the record pages read them (`@/lib/records`): the catalogs the game
 * keeps, a catalog's records, and what one production step of a record made. A game reads only the catalogs its manifest
 * names (a registered game names none, so it has no catalog pages). Read-only.
 */
import { getStatusDb } from '@/lib/game-status/statusDb';
import { getStepContent, listCatalogs, listRecords, type CatalogSummary } from '@/lib/records/store';
import type { StepContent, StoredRecord } from '@/lib/records/types';
import { DECLARED_CATALOGS, stepLabels } from '@/lib/records/vocabulary';
import { dbVersion } from '../deps';
import { perRead, type FloorGame } from '../game';
import { storeRead } from '../storeRead';

/** A catalog as the plan lists it; without a count its records could not be read. */
export type GameCatalog = Omit<CatalogSummary, 'entityCount'> & { entityCount?: number };

/** Every catalog with its number of records, read once per request. */
const allCatalogs = (game: FloorGame): GameCatalog[] => perRead(game, 'catalogs', () =>
  storeRead<GameCatalog[] | null>('the records of the catalogs', null, listCatalogs)
    ?? DECLARED_CATALOGS.map((c) => ({ catalogId: c.id, label: c.label, steps: stepLabels(c.id) })));

/** The catalogs this game owns: `manifest: 'all'` = every one; otherwise the manifest's catalog ids. */
export function catalogsOf(game: FloorGame): GameCatalog[] {
  const m = game.def.manifest;
  if (Array.isArray(m) && m.length === 0) return [];
  const all = allCatalogs(game);
  if (m === 'all') return all;
  const ids = new Set(m.filter((e) => e.fit !== 'planned').map((e) => e.catalogId));
  return all.filter((c) => ids.has(c.catalogId));
}

/** Their ids (empty for a game without catalogs). */
export const gameCatalogs = (game: FloorGame): Set<string> => new Set(catalogsOf(game).map((c) => c.catalogId));

/** The entities read at one state of the database: the index and a page ask for the same catalogs many times over. */
let entities: { version: string; byCatalog: Map<string, StoredRecord[]> } = { version: '', byCatalog: new Map() };

export function catalogEntities(catalogId: string): StoredRecord[] {
  return storeRead(`the records of ${catalogId}`, [], () => {
    const version = dbVersion(getStatusDb());
    if (version !== entities.version) entities = { version, byCatalog: new Map() };
    const hit = entities.byCatalog.get(catalogId) ?? listRecords(catalogId);
    entities.byCatalog.set(catalogId, hit);
    return [...hit];
  });
}

/** What one step of a record made, or null (the step was never made). */
export function stepArtifact(catalogId: string, entityId: string, step: string): StepContent | null {
  return storeRead(`the step results of ${catalogId}`, null, () => getStepContent(catalogId, entityId, step));
}

/** A record's field as an object, when it is one. */
export function obj(v: unknown): Record<string, unknown> | undefined {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

export function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v !== null && typeof v === 'object' ? Object.values(v as object) : [];
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined;
}

/** Scalars only, for a JSON stats object (strings, finite numbers, booleans). */
export function scalars(o: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(o ?? {})) {
    if (typeof v === 'string' && v.trim()) out[k] = v.slice(0, 600);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}
