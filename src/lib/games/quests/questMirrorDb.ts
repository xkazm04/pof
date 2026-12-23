/**
 * SERVER-ONLY (SQLite). The rows a quest sync leaves, in the tables the catalog pipelines made: `catalog_entities` (the
 * quest), `pipeline_artifacts` (one row per step), `pipeline_artifact_revisions` (what a step held before, newest 20)
 * and `catalog_lifecycle` (the quest's state in one word). The DDL is repeated so a sync works on a fresh database.
 *
 * `pipeline_artifacts.content_hash` is not written: it is the pipelines' own index of `data`. Their trigger clears it
 * when `data` changes, and their reader fills an empty one in.
 */
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import type { ContractStepRow } from '@/lib/games/quests/questLedger';
import { CONTRACT_SNAPSHOT_SCHEMA, CONTRACTS_CATALOG } from '@/lib/games/quests/questSnapshot';

const KEPT_REVISIONS = 20;

const DDL = `
  CREATE TABLE IF NOT EXISTS catalog_entities (
    catalog_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (catalog_id, entity_id)
  );
  CREATE TABLE IF NOT EXISTS pipeline_artifacts (
    catalog_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    step TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    ue_assets TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    tier TEXT,
    reason TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (catalog_id, entity_id, step)
  );
  CREATE TABLE IF NOT EXISTS pipeline_artifact_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    step TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    ue_assets TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    tier TEXT,
    reason TEXT,
    updated_at TEXT NOT NULL,
    archived_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS catalog_lifecycle (
    catalog_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    lifecycle TEXT NOT NULL DEFAULT 'planned',
    ue_assets TEXT NOT NULL DEFAULT '[]',
    last_test_result TEXT,
    last_verified_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (catalog_id, entity_id)
  );
`;

let ready: Database.Database | null = null;
function mirrorDb(): Database.Database {
  const db = getDb();
  if (ready !== db) { db.exec(DDL); ready = db; }
  return db;
}

const SAVE_ENTITY = `
  INSERT INTO catalog_entities (catalog_id, entity_id, data, source) VALUES (@catalog, @entity, @data, 'ingest')
  ON CONFLICT(catalog_id, entity_id) DO UPDATE SET data = excluded.data, source = excluded.source, updated_at = datetime('now')`;

/** Keep what the step held, but only when this write changes it (and the old text is readable JSON). */
const ARCHIVE_STEP = `
  INSERT INTO pipeline_artifact_revisions (catalog_id, entity_id, step, data, ue_assets, status, tier, reason, updated_at)
  SELECT catalog_id, entity_id, step, data, ue_assets, status, tier, reason, updated_at FROM pipeline_artifacts
  WHERE catalog_id = @catalog AND entity_id = @entity AND step = @step AND json_valid(data) AND (data <> @data OR ue_assets <> '[]')`;

const PRUNE_REVISIONS = `
  DELETE FROM pipeline_artifact_revisions WHERE catalog_id = @catalog AND entity_id = @entity AND step = @step AND id NOT IN (
    SELECT id FROM pipeline_artifact_revisions WHERE catalog_id = @catalog AND entity_id = @entity AND step = @step
    ORDER BY id DESC LIMIT ${KEPT_REVISIONS})`;

const SAVE_STEP = `
  INSERT INTO pipeline_artifacts (catalog_id, entity_id, step, data, ue_assets, status, tier, reason)
  VALUES (@catalog, @entity, @step, @data, '[]', @status, @tier, @reason)
  ON CONFLICT(catalog_id, entity_id, step) DO UPDATE SET data = excluded.data, ue_assets = excluded.ue_assets,
    status = excluded.status, tier = excluded.tier, reason = excluded.reason, updated_at = datetime('now')`;

/** `last_verified_at` is when the quest first became verified: it stays while it is, and goes when it no longer is. */
const SAVE_LIFECYCLE = `
  INSERT INTO catalog_lifecycle (catalog_id, entity_id, lifecycle, last_test_result, last_verified_at)
  VALUES (@catalog, @entity, @state, @test, @verifiedAt)
  ON CONFLICT(catalog_id, entity_id) DO UPDATE SET lifecycle = excluded.lifecycle, last_test_result = excluded.last_test_result,
    last_verified_at = CASE WHEN lifecycle = 'verified' AND excluded.lifecycle = 'verified'
      THEN COALESCE(last_verified_at, excluded.last_verified_at) ELSE excluded.last_verified_at END,
    updated_at = datetime('now')`;

/** Store one quest: its entity, its steps and its state, all or nothing. */
export function writeMirror(
  entity: { id: string }, steps: readonly ContractStepRow[], lifecycle: { state: string; ranInGame: boolean },
): void {
  const db = mirrorDb();
  const key = { catalog: CONTRACTS_CATALOG, entity: entity.id };
  db.transaction(() => {
    db.prepare(SAVE_ENTITY).run({ ...key, data: JSON.stringify(entity) });
    for (const { label, data, acceptance: { status, tier, reason } } of steps) {
      // `Code`: Poof read these facts itself, no model wrote them.
      const step = { ...key, step: label, data: JSON.stringify({ ...data, _provenance: { engine: 'Code' } }) };
      if (db.prepare(ARCHIVE_STEP).run(step).changes) db.prepare(PRUNE_REVISIONS).run({ ...key, step: label });
      db.prepare(SAVE_STEP).run({ ...step, status, tier, reason: reason ?? null });
    }
    db.prepare(SAVE_LIFECYCLE).run({
      ...key, state: lifecycle.state, test: lifecycle.ranInGame ? 'pass' : null,
      verifiedAt: lifecycle.state === 'verified' ? new Date().toISOString() : null,
    });
  })();
}

/** Every quest the mirror holds, oldest first. An entity somebody made by hand carries no snapshot and is not one. */
export function mirroredEntityIds(): string[] {
  return mirrorDb().prepare(`
    SELECT entity_id FROM catalog_entities WHERE catalog_id = ?
      AND CASE WHEN json_valid(data) THEN json_extract(data, '$.data.snapshot.schema') END = ?
    ORDER BY created_at, entity_id`).pluck().all(CONTRACTS_CATALOG, CONTRACT_SNAPSHOT_SCHEMA) as string[];
}
