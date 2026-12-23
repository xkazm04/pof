import type Database from 'better-sqlite3';
import { getDb, prepareCached } from '@/lib/db';
import { readJsonCell } from '@/lib/db-utils';
import { logger } from '@/lib/logger';
import { jsonUnsafeKeys } from '@/lib/catalog/entityPayload';
import type { LifecycleRecord, LifecycleState, StoredCatalogEntity, TestResult } from '@/lib/catalog/types';
import { GAME_IDS, type GameId } from '@/lib/games/types';
import { readGameEntities } from '@/lib/catalog/intake/files';

// The DB connection is a process-level singleton (see getDb), so the DDL only
// needs to run once per connection instance. Keyed on the live Database handle
// (matching prepareCached in db.ts) so a swapped connection re-runs the DDL.
let tableEnsuredDb: Database.Database | null = null;
function ensureTable() {
  const db = getDb();
  if (tableEnsuredDb === db) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_lifecycle (
      catalog_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      lifecycle TEXT NOT NULL DEFAULT 'planned',
      ue_assets TEXT NOT NULL DEFAULT '[]',
      last_test_result TEXT,
      last_verified_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (catalog_id, entity_id)
    )
  `);
  tableEnsuredDb = db;
}

/**
 * The `ue_assets` blob as a string[]. Same degrade-don't-throw contract as `rowToEntity`
 * and the feature-matrix reader: a corrupt or wrong-shaped blob reads as "no recorded assets"
 * (and is logged), never as an exception that fails every row in the list.
 */
function parseUeAssets(raw: unknown, catalogId: string, entityId: string): string[] {
  try {
    const parsed: unknown = JSON.parse((raw as string) || '[]');
    if (Array.isArray(parsed)) return parsed.filter((a): a is string => typeof a === 'string');
  } catch {
    /* fall through to the logged fallback */
  }
  logger.error(`catalog_lifecycle: unparseable ue_assets for ${catalogId}/${entityId}`);
  return [];
}

/** Column row → LifecycleRecord. Pure (exported for unit test). */
export function rowToLifecycle(row: Record<string, unknown>): LifecycleRecord {
  return {
    catalogId: row.catalog_id as string,
    entityId: row.entity_id as string,
    lifecycle: row.lifecycle as LifecycleState,
    ueAssets: parseUeAssets(row.ue_assets, row.catalog_id as string, row.entity_id as string),
    lastTestResult: (row.last_test_result as TestResult | null) ?? undefined,
    lastVerifiedAt: (row.last_verified_at as string | null) ?? undefined,
  };
}

export function listLifecycle(catalogId: string): LifecycleRecord[] {
  ensureTable();
  const rows = getDb()
    .prepare('SELECT * FROM catalog_lifecycle WHERE catalog_id = ?')
    .all(catalogId) as Record<string, unknown>[];
  return rows.map(rowToLifecycle);
}

export function getLifecycle(catalogId: string, entityId: string): LifecycleRecord | null {
  ensureTable();
  // Hot per-entity read: compiled once per connection (prepareCached), not per call.
  const row = prepareCached('SELECT * FROM catalog_lifecycle WHERE catalog_id = ? AND entity_id = ?', getDb())
    .get(catalogId, entityId) as Record<string, unknown> | undefined;
  return row ? rowToLifecycle(row) : null;
}

export function upsertLifecycle(rec: LifecycleRecord): LifecycleRecord {
  ensureTable();
  getDb().prepare(`
    INSERT INTO catalog_lifecycle
      (catalog_id, entity_id, lifecycle, ue_assets, last_test_result, last_verified_at, updated_at)
    VALUES (@catalog_id, @entity_id, @lifecycle, @ue_assets, @last_test_result, @last_verified_at, datetime('now'))
    ON CONFLICT(catalog_id, entity_id) DO UPDATE SET
      lifecycle=@lifecycle, ue_assets=@ue_assets, last_test_result=@last_test_result,
      last_verified_at=@last_verified_at, updated_at=datetime('now')
  `).run({
    catalog_id: rec.catalogId,
    entity_id: rec.entityId,
    lifecycle: rec.lifecycle,
    ue_assets: JSON.stringify(rec.ueAssets),
    last_test_result: rec.lastTestResult ?? null,
    last_verified_at: rec.lastVerifiedAt ?? null,
  });
  return getLifecycle(rec.catalogId, rec.entityId)!;
}

/**
 * Drop one entity's lifecycle row: a summary of its steps, so it goes when nothing is left to sum up.
 * Returns the real `changes()`.
 */
export function deleteLifecycle(catalogId: string, entityId: string): number {
  ensureTable();
  return getDb().prepare('DELETE FROM catalog_lifecycle WHERE catalog_id = ? AND entity_id = ?').run(catalogId, entityId).changes;
}

// ── Durable catalog entities ────────────────────────────────────────────────
//
// A user-created entity used to live ONLY in the browser (`catalogStore.addDraft`,
// persisted to `localStorage`) while its pipeline artifacts were written to SQLite.
// The server could therefore never resolve it again: `seededEntities` missed it, so
// `listEntitySummaries` omitted it, the server `CheckerContext.has()` said false, and
// the static-verify resolver returned `null` — an L2 static gate could never run for
// user-created content. Absence read as exemption. This table is the server-side
// record that closes that: `seededEntities` returns code seeds UNION these rows.
//
// The design payload is stored whole as JSON (`data`) rather than exploded into
// columns, because a catalog entity's `data` is a different typed shape per catalog
// (`StoredCatalogEntity`); the columns carry only what the server keys and audits on.

let entityTableEnsuredDb: Database.Database | null = null;
function ensureEntityTable() {
  const db = getDb();
  if (entityTableEnsuredDb === db) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_entities (
      catalog_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}',
      source TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (catalog_id, entity_id)
    )
  `);
  entityTableEnsuredDb = db;
  // A game's versioned entities (`games/<id>/entities.json`) are re-inserted where this connection's
  // DB lacks them, so a deleted DB gets them back on the first entity read.
  for (const gameId of GAME_IDS) insertGameEntitiesFromFile(gameId);
}

/**
 * Insert each entity of `games/<id>/entities.json` whose `(catalogId, id)` the table lacks
 * (INSERT OR IGNORE — an existing row is never overwritten). Assumes the table exists.
 */
function insertGameEntitiesFromFile(gameId: GameId): number {
  const file = readGameEntities(gameId);
  if (!file.ok) { logger.error(`catalog_entities: games/${gameId}/entities.json not synced: ${file.error}`); return 0; }
  const db = getDb();
  const stmt = db.prepare(`INSERT OR IGNORE INTO catalog_entities (catalog_id, entity_id, data, source, created_at, updated_at)
    VALUES (?, ?, ?, 'user', datetime('now'), datetime('now'))`);
  let inserted = 0;
  db.transaction(() => {
    for (const e of file.data) {
      if (!e?.catalogId || !e.id) continue; // a hand-broken row is skipped, not half-written
      inserted += stmt.run(e.catalogId, e.id, JSON.stringify(e)).changes;
    }
  })();
  if (inserted) logger.info(`catalog_entities: restored ${inserted} entit(ies) from games/${gameId}/entities.json`);
  return inserted;
}

/** The explicit file→DB sync for one game's entities (`syncGameDesign`). Returns rows inserted. */
export function syncGameEntities(gameId: GameId): number {
  ensureEntityTable();
  return insertGameEntitiesFromFile(gameId);
}

/** Who created the entity. `'one-shot'` = the autonomous flow; `'user'` = a direct create. */
export type CatalogEntitySource = 'user' | 'one-shot' | 'ingest';

/** A catalog entity persisted server-side — the durable counterpart of a browser draft. */
export interface PersistedCatalogEntity {
  catalogId: string;
  entityId: string;
  source: CatalogEntitySource;
  /** The whole `StoredCatalogEntity` (name, tags, lifecycle, typed `data`). */
  entity: StoredCatalogEntity;
  createdAt: string;
  updatedAt: string;
}

/** Explicit column list (never `SELECT *`) so a later ALTER cannot silently change the shape. */
const ENTITY_COLUMNS = 'catalog_id, entity_id, data, source, created_at, updated_at';

/** Column row → PersistedCatalogEntity. Pure (exported for unit test). */
export function rowToEntity(row: Record<string, unknown>): PersistedCatalogEntity {
  const catalogId = row.catalog_id as string;
  const entityId = row.entity_id as string;
  let entity = readJsonCell(row.data || '{}', false) as StoredCatalogEntity | null;
  if (!entity) {
    // A corrupt payload must not read as "no entity" — that is the exemption hole again.
    // Surface a minimal, obviously-degraded record instead of dropping the row.
    logger.error(`catalog_entities: unparseable data for ${catalogId}/${entityId}`);
    entity = { id: entityId, catalogId, name: entityId, categoryPath: [], tags: [], lifecycle: 'planned' };
  }
  return {
    catalogId,
    entityId,
    source: (row.source as CatalogEntitySource) ?? 'user',
    entity: { ...entity, id: entityId, catalogId },
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function listEntities(catalogId: string): PersistedCatalogEntity[] {
  ensureEntityTable();
  const rows = getDb()
    .prepare(`SELECT ${ENTITY_COLUMNS} FROM catalog_entities WHERE catalog_id = ? ORDER BY created_at, entity_id`)
    .all(catalogId) as Record<string, unknown>[];
  return rows.map(rowToEntity);
}

/** Every persisted entity across catalogs — the lab hydrates its draft cache from this. */
export function listAllEntities(): PersistedCatalogEntity[] {
  ensureEntityTable();
  const rows = getDb()
    .prepare(`SELECT ${ENTITY_COLUMNS} FROM catalog_entities ORDER BY catalog_id, created_at, entity_id`)
    .all() as Record<string, unknown>[];
  return rows.map(rowToEntity);
}

export function getEntity(catalogId: string, entityId: string): PersistedCatalogEntity | null {
  ensureEntityTable();
  const row = prepareCached(
    `SELECT ${ENTITY_COLUMNS} FROM catalog_entities WHERE catalog_id = ? AND entity_id = ?`,
    getDb(),
  ).get(catalogId, entityId) as Record<string, unknown> | undefined;
  return row ? rowToEntity(row) : null;
}

/**
 * Insert or replace one entity. `created_at` is preserved across an update (COALESCE on the
 * existing row), so the provenance of when a user first created the entity survives an edit.
 */
export function upsertEntity(rec: {
  catalogId: string;
  entityId: string;
  source: CatalogEntitySource;
  entity: StoredCatalogEntity;
}): PersistedCatalogEntity {
  ensureEntityTable();
  // A payload key JSON cannot carry is destroyed HERE, and the worst of them survive as
  // `{}` (a React component, a Map) so every later presence check still passes. Name them
  // at the write instead of letting a hollow value read as a present one.
  // (`ArchetypeConfig.icon` is exactly this — measured 2026-09-22: 13 keys in, 13 out, one
  // hollow. See `src/lib/catalog/entityPayload.ts`.)
  const unsafe = jsonUnsafeKeys(rec.entity);
  if (unsafe.length > 0) {
    logger.error(
      `catalog_entities: ${rec.catalogId}/${rec.entityId} — ${unsafe.length} key(s) will not survive persistence and are being stored hollow: ${unsafe.join(', ')}`,
    );
  }
  getDb().prepare(`
    INSERT INTO catalog_entities (catalog_id, entity_id, data, source, created_at, updated_at)
    VALUES (@catalog_id, @entity_id, @data, @source, datetime('now'), datetime('now'))
    ON CONFLICT(catalog_id, entity_id) DO UPDATE SET
      data=@data, source=@source, updated_at=datetime('now')
  `).run({
    catalog_id: rec.catalogId,
    entity_id: rec.entityId,
    data: JSON.stringify({ ...rec.entity, id: rec.entityId, catalogId: rec.catalogId }),
    source: rec.source,
  });
  return getEntity(rec.catalogId, rec.entityId)!;
}

/**
 * Remove one entity row. Returns the REAL `changes()` count — a second delete is `0`, so a
 * caller reporting "removed" can never be reporting rows it merely attempted.
 * Artifacts live in `pipeline_artifacts` and are purged through
 * `DELETE /api/pipeline-artifacts`; this deliberately does not reach into that table.
 */
export function deleteEntity(catalogId: string, entityId: string): number {
  ensureEntityTable();
  return getDb()
    .prepare('DELETE FROM catalog_entities WHERE catalog_id = ? AND entity_id = ?')
    .run(catalogId, entityId).changes;
}
