/**
 * Server-only: a game's records, read from the three tables that hold them: `catalog_entities` (the records),
 * `pipeline_artifacts` (what each production step made, and its result) and `judge_verdicts` (the reviews). Read-only,
 * and it makes no table: one that nobody has written yet reads as empty, one that fails to answer throws, so the caller
 * can say what could not be read (`storeRead` on the Floor Plan). A row whose content is damaged stays in its list.
 */
import { getDb } from '@/lib/db';
import { readJsonCell } from '@/lib/db-utils';
import { logger } from '@/lib/logger';
import { RecordBodySchema, type StepContent, type StepResult, type StepReview, type StoredRecord } from './types';
import { DECLARED_CATALOGS, catalogDecl, catalogLabel, stepLabels } from './vocabulary';

export interface CatalogSummary {
  catalogId: string;
  label: string;
  /** Ordered step labels. */
  steps: string[];
  entityCount: number;
}

type Cells = Record<string, unknown>;

function rows(sql: string, ...args: string[]): Cells[] {
  try {
    return getDb().prepare(sql).all(...args) as Cells[];
  } catch (e) {
    if (e instanceof Error && /^no such table/.test(e.message)) return [];
    throw e;
  }
}
const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** An id that can name a room: the tables take any text. */
const NAMES_A_ROOM = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** The steps of a catalog in production order; one that nobody declared has the steps its records went through, first made first. */
export function catalogSteps(catalogId: string): string[] {
  if (catalogDecl(catalogId)) return stepLabels(catalogId);
  return rows('SELECT step FROM pipeline_artifacts WHERE catalog_id = ? GROUP BY step ORDER BY MIN(rowid)', catalogId).map((r) => String(r.step));
}

/** Every declared catalog, then those that only have records, each with how many records it has. */
export function listCatalogs(): CatalogSummary[] {
  const counts = new Map(rows('SELECT catalog_id, COUNT(*) AS n FROM catalog_entities GROUP BY catalog_id ORDER BY catalog_id').map((r) => [String(r.catalog_id), Number(r.n)]));
  const declared = DECLARED_CATALOGS.map((c) => ({ catalogId: c.id, label: c.label, steps: stepLabels(c.id), entityCount: counts.get(c.id) ?? 0 }));
  const known = new Set(declared.map((c) => c.catalogId));
  const others = [...counts].filter(([id]) => !known.has(id) && NAMES_A_ROOM.test(id)).map(([id, n]) => ({ catalogId: id, label: catalogLabel(id), steps: catalogSteps(id), entityCount: n }));
  return [...declared, ...others];
}

function recordOf(r: Cells): StoredRecord {
  const id = String(r.entity_id), catalogId = String(r.catalog_id);
  const body = readJsonCell(r.data || '{}', false);
  if (!body) logger.error(`catalog_entities: the record ${catalogId}/${id} can not be read; it is shown by its id`);
  const parsed = RecordBodySchema.parse(body ?? {});
  return { ...parsed, id, catalogId, name: parsed.name ?? id };
}

/** A catalog's records, in the order they were written. */
export const listRecords = (catalogId: string): StoredRecord[] =>
  rows('SELECT catalog_id, entity_id, data FROM catalog_entities WHERE catalog_id = ? ORDER BY created_at, entity_id', catalogId).map(recordOf);

export function getRecord(catalogId: string, entityId: string): StoredRecord | null {
  const [r] = rows('SELECT catalog_id, entity_id, data FROM catalog_entities WHERE catalog_id = ? AND entity_id = ?', catalogId, entityId);
  return r ? recordOf(r) : null;
}

/** `ok` = its content could be read; a result whose content is damaged is no pass. */
function resultOf(r: Cells, ok: boolean): StepResult {
  const at = { catalogId: String(r.catalog_id), entityId: String(r.entity_id), step: String(r.step) };
  const updatedAt = text(r.updated_at), contentHash = ok ? text(r.content_hash) : undefined;
  const reason = ok ? text(r.reason) : `CORRUPT: data unparseable (stored status ${String(r.status)})`;
  return { ...at, status: ok ? String(r.status) : 'fail', ...(reason ? { reason } : {}), ...(updatedAt ? { updatedAt } : {}), ...(contentHash ? { contentHash } : {}) };
}

const RESULT = 'catalog_id, entity_id, step, status, reason, updated_at, content_hash';

/** The step results of a catalog (or of one record), without their content: a hash names content that was whole when it was written. */
export function listStepResults(catalogId: string, entityId?: string): StepResult[] {
  const sql = `SELECT ${RESULT}, CASE WHEN content_hash IS NOT NULL THEN 1 ELSE json_valid(data) END AS ok FROM pipeline_artifacts WHERE catalog_id = ?`;
  const found = entityId === undefined ? rows(sql, catalogId) : rows(`${sql} AND entity_id = ?`, catalogId, entityId);
  return found.map((r) => resultOf(r, r.ok === 1));
}

/** What one step made, or null when nobody has made it. */
export function getStepContent(catalogId: string, entityId: string, step: string): StepContent | null {
  const [r] = rows(`SELECT ${RESULT}, data FROM pipeline_artifacts WHERE catalog_id = ? AND entity_id = ? AND step = ?`, catalogId, entityId, step);
  if (!r) return null;
  const data = readJsonCell(r.data || '{}', false) as Record<string, unknown> | null;
  return { ...resultOf(r, data !== null), data: data ?? {} };
}

/** The current reviews of a catalog's steps (or of one record's): one per step and judge. */
export function listReviews(catalogId: string, entityId?: string): StepReview[] {
  const sql = 'SELECT catalog_id, entity_id, step, judge, verdict, score, findings, content_hash, judged_at FROM judge_verdicts WHERE catalog_id = ?';
  const found = entityId === undefined ? rows(sql, catalogId) : rows(`${sql} AND entity_id = ?`, catalogId, entityId);
  return found.map((r) => {
    const contentHash = text(r.content_hash), judgedAt = text(r.judged_at);
    return {
      catalogId: String(r.catalog_id), entityId: String(r.entity_id), step: String(r.step),
      judge: r.judge as StepReview['judge'], verdict: r.verdict as StepReview['verdict'], score: Number(r.score ?? 0), findings: text(r.findings) ?? '',
      ...(contentHash ? { contentHash } : {}), ...(judgedAt ? { judgedAt } : {}),
    };
  });
}
