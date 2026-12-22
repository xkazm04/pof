/**
 * Server-only: a game's production catalogs as the L2 pages read them (port of `derivations/l2/lib/pof.mjs` readers):
 * the entities (code seeds + `catalog_entities`, `seededEntities`) and one entity's step artifact
 * (`pipeline_artifacts`, `getArtifact`). A game reads only the catalogs its manifest names (a registered game names
 * none, so it has no catalog pages). Read-only.
 */
import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { seededEntities } from '@/lib/catalog/seed';
import { getArtifact, type PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import { catalogsForGame } from '@/lib/games/registry';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { dbVersion } from '../deps';
import type { FloorGame } from '../game';
import { storeRead } from '../storeRead';

/** The catalog ids this game's manifest puts in production (empty for a game without catalogs). */
export function gameCatalogs(game: FloorGame): Set<string> {
  const def = game.def;
  if (def.manifest !== 'all' && def.manifest.length === 0) return new Set();
  const registered = allCatalogPipelines().map((p) => p.catalogId);
  if (def.manifest === 'all') return new Set(registered);
  return new Set(catalogsForGame(game.id, registered).inManifest);
}

/** The entities read at one state of the database: the index and a page ask for the same catalogs many times over. */
let entities: { version: string; byCatalog: Map<string, StoredCatalogEntity[]> } = { version: '', byCatalog: new Map() };

export function catalogEntities(catalogId: string): StoredCatalogEntity[] {
  return storeRead(`the records of ${catalogId}`, [], () => {
    const version = dbVersion(getStatusDb());
    if (version !== entities.version) entities = { version, byCatalog: new Map() };
    const hit = entities.byCatalog.get(catalogId) ?? seededEntities(catalogId);
    entities.byCatalog.set(catalogId, hit);
    return [...hit];
  });
}

/** One step's artifact, or null (no artifact = the step never produced). */
export function stepArtifact(catalogId: string, entityId: string, step: string): PipelineArtifact | null {
  return storeRead(`the step results of ${catalogId}`, null, () => getArtifact(catalogId, entityId, step));
}

/** A pass is done; anything produced but not passed is partial; nothing is missing (prototype `STEP_STATE`). */
export function stepState(a: PipelineArtifact | null): 'done' | 'partial' | 'missing' {
  return a === null ? 'missing' : a.status === 'pass' ? 'done' : 'partial';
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
