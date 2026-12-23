/**
 * Promotion — a wrapper's projection becomes a real catalog entity (`catalog_entities`,
 * `source: 'ingest'`), which is what makes it visible to the lab, the pipelines and the gates.
 *
 * Promotion is SELECTIVE by design. The wrapper store holds the whole game; the replication
 * loop promotes only what a wave targets, so the lab shows the entities under review rather
 * than 300 rows nobody is working on. A payload JSON cannot carry is refused, not written
 * hollow — the lesson of `ArchetypeConfig.icon`.
 */
import { jsonUnsafeKeys } from '@/lib/catalog/entityPayload';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { CANON_PROFILES, canonProfileOf } from '@/lib/catalog/canon/profiles';
import type { ReferenceWrapper } from './wrapper';

export interface PromoteSelection {
  catalogId?: string;
  /** Exact entity ids (`d1-MT_NZOMBIE`). */
  entityIds?: string[];
  limit?: number;
}

export type EntityUpsert = (rec: { catalogId: string; entityId: string; source: 'ingest'; entity: StoredCatalogEntity }) => unknown;

export interface PromoteReport {
  promoted: string[];
  refused: { entityId: string; reason: string; unsafeKeys?: string[] }[];
}

/**
 * The same refusals the hand-made path enforces (`POST /api/catalog-entities` answers 409 for a
 * code-seed id). Import is a writer like any other, never a side door around the model's
 * invariants (registry: import-normalization, "one validation door"). Returns a reason to refuse,
 * or null.
 */
export type PromotionGuard = (catalogId: string, entityId: string) => string | null;

export function selectForPromotion(wrappers: ReferenceWrapper[], sel: PromoteSelection): ReferenceWrapper[] {
  const ids = sel.entityIds ? new Set(sel.entityIds) : null;
  const picked = wrappers.filter((w) =>
    (!sel.catalogId || w.catalogId === sel.catalogId) && (!ids || ids.has(w.entity.id)));
  return sel.limit !== undefined ? picked.slice(0, sel.limit) : picked;
}

export function promoteWrappers(wrappers: ReferenceWrapper[], upsert: EntityUpsert, guard?: PromotionGuard): PromoteReport {
  const report: PromoteReport = { promoted: [], refused: [] };
  const seen = new Set<string>();
  for (const w of wrappers) {
    // Rows that share a source key (Diablo's three TOWN_COW towners) project to one entity id; upserting each would let the
    // last row silently overwrite the others (/diablo W16). The first is promoted, the rest are refused and reported.
    if (seen.has(`${w.catalogId}:${w.entity.id}`)) {
      report.refused.push({ entityId: w.entity.id, reason: `duplicate entity id in this promotion (${w.wrapperId}) — its source rows share a key; the first row was promoted` });
      continue;
    }
    const unsafe = jsonUnsafeKeys(w.entity);
    if (unsafe.length) {
      report.refused.push({ entityId: w.entity.id, reason: 'payload would not survive JSON persistence', unsafeKeys: unsafe });
      continue;
    }
    // A wrap-only source (botw, by decision) has no canon profile, and `rulesForProfile` throws for an unregistered one:
    // its entity would sit in the operator's catalog with no step able to build a prompt.
    const profile = canonProfileOf(w.entity);
    if (!Object.hasOwn(CANON_PROFILES, profile)) {
      report.refused.push({ entityId: w.entity.id, reason: `its game has no registered canon profile ("${profile}") — source ${w.sourceId} is wrapped for reference only` });
      continue;
    }
    const denied = guard?.(w.catalogId, w.entity.id);
    if (denied) { report.refused.push({ entityId: w.entity.id, reason: denied }); continue; }
    upsert({ catalogId: w.catalogId, entityId: w.entity.id, source: 'ingest', entity: w.entity });
    seen.add(`${w.catalogId}:${w.entity.id}`);
    report.promoted.push(w.entity.id);
  }
  return report;
}

/**
 * Add a refusal for every REQUESTED id that no wrapper of `known` projects to: a mistyped `--ids` entry used to promote
 * nothing and say nothing. An id that is known but was filtered later (a limit, an unresolved unique) is not reported here.
 */
export function refuseUnmatched(report: PromoteReport, requested: readonly string[] | undefined, known: readonly ReferenceWrapper[]): void {
  const ids = new Set(known.map((w) => w.entity.id));
  for (const entityId of new Set(requested ?? [])) {
    if (!ids.has(entityId)) report.refused.push({ entityId, reason: 'no wrapped row projects to this id (mistyped, or its table was not ingested)' });
  }
}
