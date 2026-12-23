/**
 * Stored records for the tests of the catalog rooms and pages: `records.fixture.json` (a part of what the sample game
 * held) written into the test's own database, with plain rows in the tables the app keeps. The test files of one worker
 * share that database, so the three tables are emptied before a file fills them and after its last test.
 */
import { afterAll } from 'vitest';
import { getDb } from '@/lib/db';
import fixture from './records.fixture.json';

export interface FixtureRecord { id: string; name: string; data?: unknown }
export const RECORDS = fixture as unknown as Readonly<Record<string, readonly FixtureRecord[]>>;

const TABLES = `
  CREATE TABLE IF NOT EXISTS catalog_entities (
    catalog_id TEXT NOT NULL, entity_id TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', source TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (catalog_id, entity_id));
  CREATE TABLE IF NOT EXISTS pipeline_artifacts (
    catalog_id TEXT NOT NULL, entity_id TEXT NOT NULL, step TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', ue_assets TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending', tier TEXT, reason TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')), content_hash TEXT, PRIMARY KEY (catalog_id, entity_id, step));
  CREATE TABLE IF NOT EXISTS judge_verdicts (
    catalog_id TEXT NOT NULL, entity_id TEXT NOT NULL, step TEXT NOT NULL, judge TEXT NOT NULL, verdict TEXT NOT NULL, score INTEGER NOT NULL DEFAULT 0,
    findings TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', judged_at TEXT NOT NULL DEFAULT (datetime('now')), effort TEXT NOT NULL DEFAULT '',
    rubric_version INTEGER NOT NULL DEFAULT 1, dimensions TEXT, content_hash TEXT, PRIMARY KEY (catalog_id, entity_id, step, judge));`;
const AT = '2026-12-21T10:00:00.000Z';

export function emptyRecords(): void {
  getDb().exec(`${TABLES} DELETE FROM catalog_entities; DELETE FROM pipeline_artifacts; DELETE FROM judge_verdicts;`);
}

export function putRecord(catalogId: string, record: FixtureRecord, at = '2026-01-01 00:00:00'): void {
  getDb().prepare("INSERT OR REPLACE INTO catalog_entities (catalog_id, entity_id, data, source, created_at) VALUES (?, ?, ?, 'fixture', ?)")
    .run(catalogId, record.id, JSON.stringify({ catalogId, categoryPath: [], tags: [], lifecycle: 'planned', ...record }), at);
}

/** Every record of the fixture, in its order. Call it at the top of a file: a test may read them while it is collected. */
export function storeRecords(): void {
  emptyRecords();
  getDb().transaction(() => {
    for (const [catalogId, list] of Object.entries(RECORDS)) list.forEach((r, i) => putRecord(catalogId, r, `2026-01-01 00:00:00.${String(i).padStart(4, '0')}`));
  })();
  afterAll(emptyRecords);
}

export interface StepRow { status?: 'pass' | 'pending' | 'fail' | 'deferred'; reason?: string; contentHash?: string }

export function putStep(catalogId: string, entityId: string, step: string, data: object = {}, o: StepRow = {}): void {
  getDb().prepare('INSERT OR REPLACE INTO pipeline_artifacts (catalog_id, entity_id, step, data, status, reason, updated_at, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(catalogId, entityId, step, JSON.stringify(data), o.status ?? 'pass', o.reason ?? null, AT, o.contentHash ?? null);
}

export function dropStep(catalogId: string, entityId: string, step: string): void {
  getDb().prepare('DELETE FROM pipeline_artifacts WHERE catalog_id = ? AND entity_id = ? AND step = ?').run(catalogId, entityId, step);
}

/** Forget every step result and review, keep the records. */
export const clearSteps = (): void => { getDb().exec('DELETE FROM pipeline_artifacts; DELETE FROM judge_verdicts;'); };

export function putReview(catalogId: string, entityId: string, step: string, o: { verdict: 'pass' | 'fail'; score?: number; findings?: string; contentHash?: string }): void {
  getDb().prepare("INSERT OR REPLACE INTO judge_verdicts (catalog_id, entity_id, step, judge, verdict, score, findings, model, judged_at, content_hash) VALUES (?, ?, ?, 'llm-panel', ?, ?, ?, 'test', ?, ?)")
    .run(catalogId, entityId, step, o.verdict, o.score ?? 0, o.findings ?? '', AT, o.contentHash ?? null);
}
