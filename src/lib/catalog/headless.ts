/**
 * Headless catalog-pipeline reader — the server-side "structure + truth" the
 * pof-mcp layer hands to the orchestrating Claude.
 *
 * The `/layout` lab computes these three things client-side (catalog list, entity
 * list, and a step's Produce recipe + Acceptance contract). This module recomputes
 * them from the SAME server-importable sources (the pipeline registry, the seed
 * reader, the canon table) so a step can be driven headlessly with an identical
 * prompt + acceptance contract. No React, no client stores — safe to import from an
 * API route.
 *
 * (Distinct from `recipe.ts`, which holds the legacy generation-engine recipes.)
 */
import { canonProfileOf, labIdentityOf } from '@/lib/catalog/canon/profiles';
import '@/lib/catalog/pipelines/registry.generated'; // side-effect: register all pipelines
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { seededEntities } from '@/lib/catalog/seed';
import { stepsForProfile } from '@/lib/catalog/stepScope';
import { listLifecycle, getLifecycle, upsertLifecycle } from '@/lib/catalog-db';
import { deriveEntityLifecycle, type DerivedLifecycle } from '@/lib/catalog/lifecycle';
import { listArtifacts } from '@/lib/pipeline-artifacts-db';
import { listVerdicts } from '@/lib/status/judge-verdicts-db';
import { commitArtifact, stepScopeRefusal, type CommitDeps } from '@/lib/catalog/artifactCommit';
import type { Provenance } from '@/lib/provenance';
import { resolveStepAcceptance, verdictsForStep } from '@/lib/catalog/acceptance/resolveStepAcceptance';
import { bespokeCheckerFor, bespokeStepLabels } from '@/lib/catalog/acceptance/stepGradability';
import { canonCategoriesForStep } from '@/lib/catalog/contractPrompt';
import { buildStepProducePrompt } from '@/lib/catalog/stepPrompt';
import { stampTemplate } from '@/lib/catalog/produceTemplate';
import { settlementOf, entityNextStep, type Settlement, type EntityStepPick } from '@/lib/catalog/stepSettlement';
import { collectStepEvidence } from '@/components/layout-lab/steps/shared/stepEvidence';
import type { ProjectRule, RuleCategory } from '@/lib/catalog/canon/types';
import type { AcceptanceResult, Checker, CheckerContext } from '@/lib/catalog/acceptance/types';
import type { ViewDescriptor, StepSpec } from '@/lib/catalog/stepSpec';
import type { LifecycleRecord, LifecycleState, TestResult, StoredCatalogEntity } from '@/lib/catalog/types';

/** A "not found" recipe error carries a 404 so routes can map it precisely. */
export class CatalogNotFoundError extends Error {
  readonly status = 404;
  constructor(message: string) {
    super(message);
    this.name = 'CatalogNotFoundError';
  }
}

export interface CatalogSummary {
  catalogId: string;
  label: string;
  category: string;
  description: string;
  /** Ordered Produce step labels (empty when the catalog has no registered pipeline). */
  steps: string[];
  entityCount: number;
  registered: boolean;
}

export interface EntitySummary {
  id: string;
  name: string;
  lifecycle: LifecycleState;
  ueAssets: string[];
  lastTestResult?: TestResult;
  /** The canon profile its prompts (and a sheet's Style line) are resolved for (`canonProfileOf`). */
  canonProfile: string;
}

export interface StepRecipe {
  catalogId: string;
  entityId: string;
  entityName: string;
  step: string;
  archetype: string;
  view: ViewDescriptor;
  produceNote?: string;
  defaultDirection?: string;
  /** Canon categories prefixed to the prompt for this archetype. */
  canonCategories: string[];
  /** The full instruction Claude should fulfil: canon prefix + the Produce line. */
  prompt: string;
  /** The step body's deterministic output + the UE asset paths the step owns. For a non-exemplar entity
   *  with a data-blind body it is the EXEMPLAR's content: stamped `data.template` and graded pending. */
  example: { data: Record<string, unknown>; ueAssetTargets: string[] } | null;
  /** The Acceptance contract, derived from the step's Checker (never a manual toggle). */
  acceptance: {
    label: string;
    tier: string;
    /** What the verdict would be if the example data were submitted — i.e. what "good" looks like. */
    exampleStatus?: string;
    exampleDetail?: string;
    /** Why the example is not a pass (a `TEMPLATE:` reason when it is another entity's content). */
    exampleReason?: string;
    /** The verdict for whatever is currently persisted (or the pending message if nothing is). */
    currentStatus: string;
    currentDetail?: string;
    currentReason?: string;
  };
  /** What's already persisted for this step, if anything (so Claude sees prior work). */
  current: { data: Record<string, unknown>; status: string; tier?: string; ueAssets: string[] } | null;
  /** What settles the CURRENT verdict (`stepSettlement`); null when it is a pass. */
  settle: Settlement | null;
}

/**
 * Run a Checker without letting a thrown produce/accept blow up the whole recipe. A throw
 * degrades to `pending` (NEVER an optimistic pass) but now SURFACES the real error message
 * (truncated) as the reason — instead of the old opaque `null` → "unverified" — so the
 * failing checker names what actually broke.
 */
export function safeAccept(accept: Checker, data: Record<string, unknown>, ctx?: CheckerContext): AcceptanceResult {
  try {
    return accept(data, ctx);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { label: 'Acceptance check', tier: 'L0', status: 'pending', detail: 'checker threw', reason: `acceptance check threw: ${msg.slice(0, 200)}` };
  }
}

/**
 * Overlay any CURRENT-RUBRIC judge verdict for this (catalog, entity, step) onto the
 * checker's AcceptanceResult, so acceptance and the judge honesty-layer speak one truth
 * (a matching-class judge FAIL down-grades a shape-pass to `fail`/attention). READ-ONLY:
 * reads `judge_verdicts`, never re-grades. Needs a concrete entity to scope the verdict.
 */
function bridgeAcceptance(
  catalogId: string,
  entityId: string,
  step: string,
  result: AcceptanceResult,
  /** The data actually graded, so each verdict's content binding can be checked. Falls back
   *  to the persisted artifact when the caller doesn't hand it over. */
  data?: Record<string, unknown>,
  /** Rows the caller already read — a loop over an entity's steps passes them so it does not
   *  re-read every catalog verdict once per step (the N+1 `nextEntityStep` used to pay). */
  preloaded?: { verdicts: ReturnType<typeof listVerdicts>; art: ReturnType<typeof listArtifacts>[number] | undefined },
): AcceptanceResult {
  const art = preloaded ? preloaded.art : listArtifacts(catalogId, entityId).find((a) => a.step === step);
  // The ONE shared truth (`resolveStepAcceptance`), the same function the lab's banner,
  // rail, matrix, coaches and rollup call. No `persisted` here: server-side the checker is
  // graded against the artifact itself, so there is no separate drain verdict to overlay.
  return resolveStepAcceptance({
    catalogId, step, local: result,
    verdicts: verdictsForStep(preloaded ? preloaded.verdicts : listVerdicts(catalogId), entityId, step),
    data: data ?? art?.data ?? {},
    ...(art?.updatedAt ? { updatedAt: art.updatedAt } : {}),
  });
}

/**
 * The server-side CheckerContext for a (catalog, entity): sibling steps' persisted data
 * (when an entityId is known) plus a cross-catalog `has` derived from the SEEDED entities —
 * the server-importable source of entity existence. Mirrors the lab's catalog-store `has`.
 */
function serverCheckerContext(catalogId: string, entityId?: string): CheckerContext {
  const siblings: Record<string, Record<string, unknown>> = {};
  if (entityId) {
    for (const a of listArtifacts(catalogId, entityId)) siblings[a.step] = a.data;
  }
  // The entity's canon profile: canon-law invariants grade only where their law is in force.
  const entity = entityId ? seededEntities(catalogId).find((x) => x.id === entityId) : undefined;
  return {
    catalog: catalogId,
    siblings,
    has: (c, e) => seededEntities(c).some((x) => x.id === e),
    canonProfile: canonProfileOf(entity),
  };
}

/**
 * The server-side acceptance Checker for a (catalog, step), or null when nothing can grade it.
 *
 * Resolution order, registered pipeline FIRST so this can only ever ADD gradability:
 *  1. the registered catalog pipeline's step with that label;
 *  2. the BESPOKE checker registry (`acceptance/stepGradability`) — legacy labels that live in
 *     `pipeline_artifacts` but predate the registered pipeline, the Items UI steps above all.
 *     Without (2) those rows kept whatever status the PRODUCER wrote, which is exactly the door
 *     the produce-POST re-grade exists to close (15 of the `items` catalog's 90 rows, measured
 *     2026-08-18).
 *
 * Still null for synthetic catalogs (loot-filter) — see `UNSERVABLE_CATALOGS`, where that is
 * recorded WITH a reason rather than left silent.
 */
export function serverCheckerFor(catalogId: string, step: string): Checker | null {
  const pipeline = getCatalogPipeline(catalogId);
  const registered = pipeline?.steps.find((s) => s.label === step)?.accept;
  return registered ?? bespokeCheckerFor(catalogId, step);
}

/** True when a REGISTERED pipeline declares this step — the `stepGradability` discriminator. */
export function hasRegisteredChecker(catalogId: string, step: string): boolean {
  return !!getCatalogPipeline(catalogId)?.steps.some((s) => s.label === step);
}

/**
 * Grade a submitted artifact with the server's own checker — the caller never self-grades.
 * `graded` is false when no server checker exists (the caller's status must then stand).
 * A registered step's checker always resolves (a throw degrades to `pending` via `safeAccept`),
 * so a caller can never turn "checker didn't resolve" into an optimistic pass.
 *
 * Two verdicts come back for one grade:
 *  - `raw`    — the PURE checker verdict. This is what write paths PERSIST: the artifact row
 *               holds the checker's own truth, and judge state lives apart in `judge_verdicts`
 *               (matching the headless `submitStepArtifact` path, which also persists raw). A
 *               judge overlay must never be baked into the stored status, or the same logical
 *               write would persist different rows depending on the client (browser vs MCP) and
 *               skew `summarizeEntity`, which counts straight off `art.status`.
 *  - `result` — `raw` with any current-rubric judge verdict bridged in (scoped to a concrete
 *               entity), for READ/response/display. Read paths (`buildStepRecipe`, `/status`)
 *               apply the same overlay, so the bridged truth is reconstructed on read.
 */
export function gradeArtifact(
  catalogId: string,
  step: string,
  data: Record<string, unknown>,
  entityId?: string,
): { graded: boolean; result: AcceptanceResult | null; raw: AcceptanceResult | null } {
  const checker = serverCheckerFor(catalogId, step);
  if (!checker) return { graded: false, result: null, raw: null };
  const raw = safeAccept(checker, data, serverCheckerContext(catalogId, entityId));
  const result = entityId ? bridgeAcceptance(catalogId, entityId, step, raw) : raw;
  return { graded: true, result, raw };
}

/** Map a seeded entity to the `LabEntity` shape the step `produce`/`accept` expect. */
function toLabEntity(e: StoredCatalogEntity) {
  return { id: e.id, name: e.name, lifecycle: e.lifecycle, data: e.data, links: e.links, ...labIdentityOf(e) };
}

/** Every catalog the lab shows, with its ordered steps + seeded entity count. */
export function listCatalogSummaries(): CatalogSummary[] {
  return CATALOG_SECTIONS.map((s) => {
    const pipeline = getCatalogPipeline(s.catalogId);
    return {
      catalogId: s.catalogId,
      label: s.label,
      category: s.category ?? 'Other',
      description: s.description ?? '',
      steps: pipeline?.steps.map((st) => st.label) ?? [],
      entityCount: seededEntities(s.catalogId).length,
      registered: !!pipeline,
    };
  });
}

/** Seeded entities for a catalog, with current lifecycle merged from the DB (server truth). */
export function listEntitySummaries(catalogId: string): EntitySummary[] {
  const seeded = seededEntities(catalogId);
  if (!seeded.length && !getCatalogPipeline(catalogId)) {
    throw new CatalogNotFoundError(`Unknown catalog: ${catalogId}`);
  }
  const byId = new Map(listLifecycle(catalogId).map((r) => [r.entityId, r]));
  // Derived-from-artifacts truth wins over both the persisted row (a cache of an
  // earlier derivation) and the seed's hardcoded `planned`. An entity with no
  // artifacts has nothing to derive from, so the row — then the seed — stands.
  const derived = derivedByEntity(catalogId);
  return seeded.map((e) => {
    const row = byId.get(e.id);
    const lastTestResult = derived.get(e.id)?.testResult ?? row?.lastTestResult ?? e.lastTestResult;
    return {
      id: e.id,
      name: e.name,
      lifecycle: derived.get(e.id)?.lifecycle ?? row?.lifecycle ?? e.lifecycle,
      ueAssets: row?.ueAssets ?? e.ueAssets ?? [],
      canonProfile: canonProfileOf(e),
      ...(lastTestResult ? { lastTestResult: lastTestResult as TestResult } : {}),
    };
  });
}

// ── Entity lifecycle, derived from pipeline truth ────────────────────────────
//
// `catalog_lifecycle` held ZERO rows (measured 2026-08-19, against 817 artifacts),
// because the only writer was the legacy generation callback — so the merge in
// `listEntitySummaries` above was wired to an always-empty map and every entity in
// the product rendered the seed's hardcoded `planned`. These functions derive the
// state from what the pipeline actually persisted and (for `sync*`) write it back
// through the existing table. Nothing here is a manual toggle, and nothing here can
// reach `verified` without a drained L3/L4 gate — see `lifecycle.ts`.

/** A derived lifecycle for one entity, next to whatever is currently persisted. */
export interface EntityLifecycleView extends DerivedLifecycle {
  catalogId: string;
  entityId: string;
  entityName?: string;
  /** What `catalog_lifecycle` currently holds, or null when nothing was ever written. */
  persisted: LifecycleState | null;
  lastVerifiedAt?: string;
}

/**
 * Steps an entity of `canonProfile` has in a catalog (profile-scoped steps, D18); falls back to the
 * distinct step labels actually persisted when the catalog has no pipeline.
 */
function totalStepsFor(catalogId: string, arts: ReturnType<typeof listArtifacts>, canonProfile?: string): number {
  return entityStepLabels(catalogId, canonProfile)?.size ?? new Set(arts.map((a) => a.step)).size;
}

/**
 * The step labels an entity of `canonProfile` owns in a registered catalog: its profile-scoped
 * pipeline labels PLUS the catalog's bespoke labels (graded server-side through `stepGradability`,
 * and shown by the lab's manifest). The one list for both the denominator and the row filter, so
 * produced can never exceed total. `null` when the catalog has no pipeline (nothing to scope to).
 */
function entityStepLabels(catalogId: string, canonProfile?: string): Set<string> | null {
  const pipeline = getCatalogPipeline(catalogId);
  if (!pipeline) return null;
  return new Set([...stepsForProfile(pipeline, canonProfile).map((s) => s.label), ...bespokeStepLabels(catalogId)]);
}

/**
 * Derive the lifecycle of every entity in a catalog (seeded entities plus any entity
 * that has persisted artifacts — one-shot drafts included). READ-ONLY: it computes,
 * it does not write, so a display read can never mutate state.
 */
function derivedByEntity(catalogId: string, entityId?: string): Map<string, DerivedLifecycle> {
  // A registered pipeline's total never reads the rows (`totalStepsFor`): one entity needs only its own.
  const allArts = entityId && getCatalogPipeline(catalogId) ? listArtifacts(catalogId, entityId) : listArtifacts(catalogId);
  // An entity's total depends on its canon profile (a diablo1-only step is not part of a PoF entity's pipeline).
  const profileOf = new Map(seededEntities(catalogId).map((e) => [e.id, canonProfileOf(e)]));
  const byEntity = new Map<string, typeof allArts>();
  for (const a of allArts) {
    const arr = byEntity.get(a.entityId) ?? [];
    arr.push(a);
    byEntity.set(a.entityId, arr);
  }
  const out = new Map<string, DerivedLifecycle>();
  for (const [id, arts] of byEntity) {
    const labels = entityStepLabels(catalogId, profileOf.get(id));
    out.set(id, deriveEntityLifecycle(labels ? arts.filter((a) => labels.has(a.step)) : arts, totalStepsFor(catalogId, allArts, profileOf.get(id))));
  }
  return out;
}

/**
 * Throw the 404 for a lifecycle scope nobody holds: a catalog with no pipeline, section or stored row,
 * or an entity that is neither seeded nor stored. The derivation itself answers `planned` for any
 * string (in-process callers sync ids they just wrote), so the public route asks here first.
 */
export function assertLifecycleScope(catalogId: string, entityId?: string): void {
  const known = !!getCatalogPipeline(catalogId) || CATALOG_SECTIONS.some((s) => s.catalogId === catalogId);
  if (!known && !listArtifacts(catalogId).length && !listLifecycle(catalogId).length) throw new CatalogNotFoundError(`Unknown catalog: ${catalogId}`);
  if (!entityId || listArtifacts(catalogId, entityId).length || getLifecycle(catalogId, entityId)) return;
  resolveEntity(catalogId, entityId);
}

export function deriveCatalogLifecycle(catalogId: string, entityId?: string): EntityLifecycleView[] {
  const byEntity = derivedByEntity(catalogId, entityId);
  const seeded = seededEntities(catalogId);
  const byId = new Map(seeded.map((e) => [e.id, e] as const));
  const ids = entityId
    ? [entityId]
    : Array.from(new Set([...seeded.map((e) => e.id), ...byEntity.keys()]));

  return ids.map((id) => {
    const entity = byId.get(id);
    // Nothing produced: still counted against the steps of the entity's OWN canon profile.
    const derived = byEntity.get(id) ?? deriveEntityLifecycle([], totalStepsFor(catalogId, [], canonProfileOf(entity)));
    const row = getLifecycle(catalogId, id);
    const name = entity?.name;
    return {
      catalogId,
      entityId: id,
      ...(name ? { entityName: name } : {}),
      ...derived,
      persisted: row?.lifecycle ?? null,
      ...(row?.lastVerifiedAt ? { lastVerifiedAt: row.lastVerifiedAt } : {}),
    };
  });
}

/**
 * Persist the derived lifecycle for one entity. Idempotent (the state is re-derivable
 * from the artifacts at any time), and `lastVerifiedAt` is stamped the first time an
 * entity reaches `verified` and preserved on later re-syncs of the same state — so the
 * timestamp records when the gate first passed, not when someone last refreshed a view.
 */
export function syncEntityLifecycle(
  catalogId: string,
  entityId: string,
): { record: LifecycleRecord; derived: EntityLifecycleView; changed: boolean } {
  return persistDerived(deriveCatalogLifecycle(catalogId, entityId)[0], listArtifacts(catalogId, entityId));
}

/** Store one derived view; `arts` are that entity's artifacts (their UE assets are recorded with it). */
function persistDerived(
  derived: EntityLifecycleView,
  arts: readonly { ueAssets: string[] }[],
): { record: LifecycleRecord; derived: EntityLifecycleView; changed: boolean } {
  const { catalogId, entityId } = derived;
  const existing = getLifecycle(catalogId, entityId);
  const ueAssets = Array.from(new Set([
    ...(existing?.ueAssets ?? []),
    ...arts.flatMap((a) => a.ueAssets),
  ]));
  const verifiedAt = derived.lifecycle === 'verified'
    ? (existing?.lifecycle === 'verified' && existing.lastVerifiedAt) || new Date().toISOString()
    : undefined;
  const record = upsertLifecycle({
    catalogId,
    entityId,
    lifecycle: derived.lifecycle,
    ueAssets,
    ...(derived.testResult ? { lastTestResult: derived.testResult } : {}),
    ...(verifiedAt ? { lastVerifiedAt: verifiedAt } : {}),
  });
  return { record, derived, changed: existing?.lifecycle !== record.lifecycle };
}

/** Persist the derived lifecycle for every entity of a catalog. */
export function syncCatalogLifecycle(catalogId: string): ReturnType<typeof syncEntityLifecycle>[] {
  const arts = new Map<string, { ueAssets: string[] }[]>();
  for (const a of listArtifacts(catalogId)) arts.set(a.entityId, [...(arts.get(a.entityId) ?? []), a]);
  // Persist the views already derived: re-deriving per entity walked the whole catalog once for each.
  return deriveCatalogLifecycle(catalogId).map((v) => persistDerived(v, arts.get(v.entityId) ?? []));
}

/** Resolve the pipeline + step spec for a (catalog, step), or throw a 404 with hints. */
function resolveStep(catalogId: string, step: string): StepSpec {
  const pipeline = getCatalogPipeline(catalogId);
  if (!pipeline) throw new CatalogNotFoundError(`Unknown catalog: ${catalogId}`);
  const spec = pipeline.steps.find((s) => s.label === step);
  if (!spec) {
    throw new CatalogNotFoundError(
      `Unknown step "${step}" for catalog ${catalogId}. Steps: ${pipeline.steps.map((s) => s.label).join(', ')}`,
    );
  }
  return spec;
}

/** The catalog's entity with this id (code seed or persisted), or throw a 404 naming the ids it holds. */
function resolveEntity(catalogId: string, entityId: string): StoredCatalogEntity {
  const entities = seededEntities(catalogId);
  const entity = entities.find((e) => e.id === entityId);
  if (!entity) {
    throw new CatalogNotFoundError(
      `Unknown entity "${entityId}" in catalog ${catalogId}. Entities: ${entities.map((e) => e.id).join(', ') || '(none seeded)'}`,
    );
  }
  return entity;
}

/**
 * Build the headless recipe for one (catalog, entity, step): the canon-prefixed
 * prompt, the declarative View, the Acceptance contract, the UE asset targets, and
 * any already-persisted artifact. `rules` is the project canon (pass `listRules()`
 * from the route; tests can pass `[]` for a canon-free prompt).
 */
export function buildStepRecipe(
  catalogId: string,
  entityId: string,
  step: string,
  direction: string | undefined,
  rules: ProjectRule[],
): StepRecipe {
  const spec = resolveStep(catalogId, step);

  const entity = resolveEntity(catalogId, entityId);
  // Never hand out a recipe the submit will refuse (the step is not in this entity's pipeline).
  const refusal = stepScopeRefusal(catalogId, entityId, step);
  if (refusal) throw new CatalogNotFoundError(refusal);
  const labEntity = toLabEntity(entity);

  // The SAME builder the `/layout` panel previews and the one-shot route dispatches
  // (`buildStepProducePrompt`) — quality pack, canon scoping, persisted sibling artifacts,
  // and the step's own authored wiring contract, the thing its L2 checker grades it against.
  //
  // The old comment here claimed a headless step "receives the IDENTICAL prompt" while this
  // builder omitted the quality pack and the evidence — a claim about single-sourcing that
  // was the argument FOR single-sourcing. It is true of everything derivable from the step
  // now; two lab-session inputs remain out of reach and are named rather than implied:
  //  - evidence is collected from the PERSISTED artifact below (the headless equivalent of
  //    "what is on screen"), so a re-produce is feedback on the row that exists,
  //  - asset-library picks are live operator selections with no headless equivalent, so a
  //    headless recipe carries none.
  const cats = canonCategoriesForStep(spec);
  // A content-invariant step takes the FULL in-scope canon (no filter) — report that
  // honestly rather than the archetype slice it no longer uses.
  const canonCategories: RuleCategory[] = cats ?? ['art', 'game', 'project'];

  let example: StepRecipe['example'] = null;
  try {
    // Stamped exactly as the lab's stub write is, so the guarded checker holds another entity's
    // template at pending instead of presenting it as passing data (D12, one field over).
    const out = stampTemplate(catalogId, spec, labEntity, spec.produce(labEntity));
    example = { data: out.data ?? {}, ueAssetTargets: out.ueAssets ?? [] };
  } catch {
    example = null;
  }

  const ctx = serverCheckerContext(catalogId, entityId);
  const exampleRes = example ? safeAccept(spec.accept, example.data, ctx) : null;

  const arts = listArtifacts(catalogId, entityId);
  const cur = arts.find((a) => a.step === step) ?? null;
  const current: StepRecipe['current'] = cur
    ? { data: cur.data, status: cur.status, ...(cur.tier ? { tier: cur.tier } : {}), ueAssets: cur.ueAssets }
    : null;

  // Current verdict: persisted truth when present (it may carry an L3/L4 drain verdict
  // the pure Checker can't reproduce), otherwise the pending message from accept({}).
  const pendingRes = safeAccept(spec.accept, {}, ctx);
  // Bridge the persisted verdict through the judge honesty-layer so a checker-pass that a
  // current-rubric judge FAILED shows the downgrade + judge reason here too (Claude sees
  // the same truth /status shows), not a stale pass.
  const curRes = cur
    ? bridgeAcceptance(catalogId, entityId, step, {
        label: exampleRes?.label ?? pendingRes?.label ?? spec.label,
        tier: (cur.tier as AcceptanceResult['tier'] | undefined) ?? exampleRes?.tier ?? pendingRes?.tier ?? 'L0',
        status: cur.status as AcceptanceResult['status'],
        detail: '',
        ...(cur.reason ? { reason: cur.reason } : {}),
      })
    : null;
  // Built here (not above) because the evidence it cites comes from the persisted row.
  const prompt = buildStepProducePrompt(spec, labEntity, direction, {
    catalogId,
    rules,
    siblings: ctx.siblings,
    linkedEntities: CATALOG_SECTIONS.flatMap((section) => seededEntities(section.catalogId)),
    evidence: collectStepEvidence(cur?.data as Record<string, unknown> | undefined),
  });

  const acceptance: StepRecipe['acceptance'] = {
    label: exampleRes?.label ?? pendingRes?.label ?? spec.label,
    tier: exampleRes?.tier ?? pendingRes?.tier ?? 'L0',
    ...(exampleRes ? { exampleStatus: exampleRes.status, exampleDetail: exampleRes.detail } : {}),
    ...(exampleRes?.reason ? { exampleReason: exampleRes.reason } : {}),
    currentStatus: curRes?.status ?? pendingRes?.status ?? 'pending',
    ...(!cur && pendingRes?.detail ? { currentDetail: pendingRes.detail } : {}),
    ...(curRes?.reason ? { currentReason: curRes.reason } : {}),
  };

  return {
    catalogId,
    entityId,
    entityName: entity.name,
    step,
    archetype: spec.archetype,
    view: spec.view,
    ...(spec.produceNote ? { produceNote: spec.produceNote } : {}),
    ...(spec.defaultDirection ? { defaultDirection: spec.defaultDirection } : {}),
    canonCategories,
    prompt,
    example,
    acceptance,
    current,
    settle: settlementOf(curRes ?? pendingRes, spec),
  };
}

export interface SubmitResult {
  artifact: {
    catalogId: string;
    entityId: string;
    step: string;
    data: Record<string, unknown>;
    ueAssets: string[];
    status: string;
    tier?: string;
    reason?: string;
  };
  /** The DERIVED acceptance verdict — the server grades the submission; Claude never self-grades. */
  acceptance: { status: string; tier: string; label: string; detail?: string; reason?: string };
  /** What settles this verdict, and the step the lab coach ladder picks next for the entity. */
  next: { settle: Settlement | null; entityStep: EntityStepPick | null };
}

/** The ladder pick over the entity's profile-scoped steps, reading persisted judge-bridged verdicts. */
function nextEntityStep(catalogId: string, entityId: string): EntityStepPick | null {
  const pipeline = getCatalogPipeline(catalogId);
  if (!pipeline) return null;
  const entity = seededEntities(catalogId).find((e) => e.id === entityId);
  const arts = new Map(listArtifacts(catalogId, entityId).map((a) => [a.step, a]));
  // ONE catalog verdict read for the whole walk, not one per produced step.
  const verdicts = listVerdicts(catalogId);
  return entityNextStep(stepsForProfile(pipeline, canonProfileOf(entity)), (step) => {
    const a = arts.get(step);
    return a ? bridgeAcceptance(catalogId, entityId, step, { label: step, tier: a.tier ?? 'L0', status: a.status, detail: '', ...(a.reason ? { reason: a.reason } : {}) }, a.data, { verdicts, art: a }) : null;
  });
}

/** What the one write door (`@/lib/catalog/artifactCommit`) grades and syncs with. */
export const artifactCommitDeps: CommitDeps = {
  grade: gradeArtifact,
  hasRegisteredChecker,
  // Only a registered catalog has a derivable lifecycle worth caching.
  syncLifecycle: (catalogId, entityId) => { if (getCatalogPipeline(catalogId)) syncEntityLifecycle(catalogId, entityId); },
};

/** `mcp-submit` = `POST /api/catalog/step-submit`; default = trusted in-process code (may `attest`). */
export type SubmitOptions = { policy: 'mcp-submit' } | { policy?: 'in-process'; attest?: Provenance };

/**
 * Persist a step's produced artifact and return the SERVER-DERIVED acceptance verdict.
 *
 * This is the headless equivalent of the lab's Produce → setLabSync write-through, through the
 * SAME door (`commitArtifact`): the orchestrating Claude submits its work (data + UE asset
 * paths), the step's own Checker decides pass/pending/fail/deferred, the row is stamped with
 * who produced it, and the derived lifecycle is synced. L3/L4 deferrals are later upgraded by
 * the gate-drain runner — the submit never claims a runtime/visual pass.
 */
export function submitStepArtifact(
  catalogId: string,
  entityId: string,
  step: string,
  data: Record<string, unknown>,
  ueAssets: string[],
  opts: SubmitOptions = {},
): SubmitResult {
  resolveStep(catalogId, step); // throws CatalogNotFoundError for unknown catalog/step
  // The MCP door gives the recipe's answer for an id the catalog does not hold: work filed under a
  // mistyped id is read by no list, tree or judge run. In-process producers keep their own ids.
  if (opts.policy === 'mcp-submit') resolveEntity(catalogId, entityId);
  const committed = commitArtifact(
    { catalogId, entityId, step, data, ueAssets },
    opts.policy === 'mcp-submit' ? { kind: 'mcp-submit' } : { kind: 'in-process', ...(opts.attest ? { attest: opts.attest } : {}) },
    artifactCommitDeps,
  );
  if (!committed.ok) throw new CatalogNotFoundError(committed.error);
  const { artifact, raw: res } = committed.data;
  const { status } = artifact, tier = artifact.tier ?? 'L0', reason = res?.reason;
  // The persisted artifact keeps the checker's own verdict (storage separation is
  // deliberate — judge_verdicts lives apart). The RETURNED acceptance the caller consumes
  // is bridged, so a current-rubric judge FAIL surfaces here instead of a stale pass.
  const bridged = res ? bridgeAcceptance(catalogId, entityId, step, res) : res;
  const acceptance: SubmitResult['acceptance'] = {
    status: bridged?.status ?? status,
    tier: bridged?.tier ?? tier,
    label: bridged?.label ?? res?.label ?? step,
    ...(bridged?.detail ? { detail: bridged.detail } : {}),
    ...(bridged?.reason ? { reason: bridged.reason } : reason ? { reason } : {}),
  };
  return {
    artifact: {
      catalogId: artifact.catalogId,
      entityId: artifact.entityId,
      step: artifact.step,
      data: artifact.data,
      ueAssets: artifact.ueAssets,
      status: artifact.status,
      ...(artifact.tier ? { tier: artifact.tier } : {}),
      ...(artifact.reason ? { reason: artifact.reason } : {}),
    },
    acceptance,
    next: {
      settle: settlementOf(acceptance, getCatalogPipeline(catalogId)?.steps.find((s) => s.label === step)),
      entityStep: nextEntityStep(catalogId, entityId),
    },
  };
}
