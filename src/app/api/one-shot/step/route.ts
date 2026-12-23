import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { listArtifacts, upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { gradeArtifact, hasRegisteredChecker } from '@/lib/catalog/headless';
import { describeUngraded } from '@/lib/catalog/acceptance/stepGradability';
import { stampPromptVersion } from '@/lib/prompt-evolution/judge-fitness';
import { seededEntities } from '@/lib/catalog/seed';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { withProduceDirection } from '@/lib/catalog/produceDirection';
import { stampTemplate } from '@/lib/catalog/produceTemplate';
import { buildStepProducePrompt } from '@/lib/catalog/stepPrompt';
import { listRules } from '@/lib/project-rules-db';
import { engineProvenance, withProvenance, LAB_PRODUCE_ENGINE } from '@/lib/provenance';
import { startExecution, awaitCallback } from '@/lib/claude-terminal/cli-service';
import { resolveDispatchModelChoice, claudeProvenance } from '@/lib/model-policy';
import { ONE_SHOT_STEP_TASK_TYPE } from '@/lib/cli-spend/dispatchPlan';
import { UI_TIMEOUTS } from '@/lib/constants';
import { oneShotProjectDir } from '@/lib/one-shot/projectDir';
import { itemsStepSpec } from '@/components/layout-lab/itemsLabelOwner';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';
import { labIdentityOf } from '@/lib/catalog/canon/profiles';
import type { StepEvidence } from '@/components/layout-lab/steps/shared/stepEvidence';
import type { LibraryAsset } from '@/types/asset-library';
import type { AcceptanceStatus, AcceptanceTier } from '@/lib/catalog/acceptance/types';
import type { StoredCatalogEntity } from '@/lib/catalog/types';

/** Cap on any single client-supplied prompt string, so an input cannot bloat a dispatch. */
const MAX_INPUT_CHARS = 400;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, MAX_INPUT_CHARS) : '');

/**
 * The on-screen evidence the panel cited (`collectStepEvidence`). Client-only knowledge —
 * only the lab knows which gallery candidate is selected — so it arrives as INPUT and the
 * server renders the prompt section itself. Malformed entries are dropped, never rendered
 * half-formed: a prompt that cites a blank URL is worse than one that cites nothing.
 */
function readEvidence(v: unknown): StepEvidence[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    const url = str(e.url);
    const kind = e.kind === 'mesh' ? 'mesh' : 'image';
    return url ? [{ kind, url, label: str(e.label) || 'cited artifact' } as StepEvidence] : [];
  });
}

/**
 * Asset-library picks for this produce. The license is load-bearing (it decides whether an
 * asset can ship), so it is carried verbatim — `libraryBlock` is what flags a missing one,
 * and defaulting it here would silently invent "unrestricted".
 */
function readLibrary(v: unknown): LibraryAsset[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((raw) => {
    const a = (raw ?? {}) as Record<string, unknown>;
    const name = str(a.name);
    if (!name) return [];
    const asset = a as unknown as LibraryAsset;
    return [{
      ...asset,
      name,
      source: str(a.source) as LibraryAsset['source'],
      category: str(a.category) as LibraryAsset['category'],
      license: typeof a.license === 'string' ? a.license.slice(0, MAX_INPUT_CHARS) : '',
      downloadUrl: str(a.downloadUrl),
    }];
  });
}

/** Used only when the caller supplies no direction of its own. */
export const DEFAULT_DIRECTION = 'derive from approved design; minimal commentary';

type StoredLike = { id: string; name: string; lifecycle: string; data?: unknown } & Parameters<typeof labIdentityOf>[0];

function entityToLab(e: NonNullable<StoredLike>): LabEntity {
  return {
    id: e.id,
    name: e.name,
    lifecycle: e.lifecycle as LabEntity['lifecycle'],
    data: e.data,
    links: (e as StoredCatalogEntity).links,
    ...labIdentityOf(e),
  };
}

interface StepGrade {
  status: AcceptanceStatus;
  tier: AcceptanceTier;
  /** The persisted reason (checker's own), kept byte-identical to the other write paths. */
  reason?: string;
  /** What the operator is told — the reason, or the checker's detail when it gave none. */
  told?: string;
}

/**
 * Grade a produced step through the SAME server path every other write path uses
 * (`gradeArtifact` → `serverCheckerFor` + `safeAccept` + a real `CheckerContext`).
 *
 * This route used to call `step.accept(data)` bare: no context, no `safeAccept`, and a
 * hardcoded `pass` fallback. That mattered most for `linksResolve()`, which explicitly
 * self-reports that it CANNOT resolve without a context and returns `pass` — 63 step specs
 * compose it — so a live-produced step's cross-catalog links got a verdict the checker
 * itself disclaims, where the same payload through `/api/pipeline-artifacts` came back
 * `deferred` naming the unresolved targets. A checker that THREW 500'd the route and wrote
 * nothing, instead of degrading to `pending` with the thrown reason.
 *
 * (Honest scope: this path is opt-in and has never run against the real DB — 0 `draft-%`
 * rows, 0 rows carrying `produceDirection`. A trap disarmed before first use.)
 */
function gradeStep(
  catalogId: string,
  entityId: string,
  stepLabel: string,
  data: Record<string, unknown>,
): StepGrade {
  const { graded, raw } = gradeArtifact(catalogId, stepLabel, data, entityId);
  if (!graded || !raw) {
    // No server checker resolved — never an optimistic `pass`. The row says why.
    const reason = graded
      ? 'unverified: acceptance check did not resolve'
      : describeUngraded(catalogId, stepLabel, hasRegisteredChecker);
    return { status: 'pending', tier: 'L0', reason, told: reason };
  }
  return {
    status: raw.status,
    tier: raw.tier,
    ...(raw.reason ? { reason: raw.reason } : {}),
    ...(raw.reason || raw.detail ? { told: raw.reason ?? raw.detail } : {}),
  };
}

/**
 * The one-shot run log's vocabulary (`StepOutcome`). `deferred` is a Rule-5-LEGAL terminal
 * state for an L3/L4 gate and was previously reported to the operator as `fail`; it now
 * says deferral. `pending` has no run-log state of its own, so it reports as `fail` ("did
 * not succeed") — the exact 4-state truth rides along in the response's `status`.
 */
function toOutcome(status: AcceptanceStatus): 'pass' | 'deferred' | 'fail' {
  if (status === 'pass') return 'pass';
  if (status === 'deferred') return 'deferred';
  return 'fail';
}

/**
 * POST /api/one-shot/step
 * Body: {
 *   catalogId: string;
 *   entityId: string;
 *   stepLabel: string;
 *   mode: 'deterministic' | 'cli';
 *   direction?: string;                           // the operator's typed art direction
 *   proposal?: { name: string; data: unknown };   // required for draft entities (id draft-<cat>-<ts>)
 * }
 * `direction` is forwarded to `step.produce(entity, direction)` and embedded in the CLI
 * prompt; DEFAULT_DIRECTION is only the fallback when the caller supplies none. It is also
 * stamped onto the persisted artifact (`data.produceDirection`) so the row records what
 * drove it.
 * Runs a single pipeline step for the given entity and upserts the artifact.
 * Draft entities (created client-side) are resolved via the inline proposal payload;
 * seeded entities are resolved from the static catalog seed as before.
 */
export async function POST(req: NextRequest) {
  // The session runs with permissions skipped: only this app (or a token holder) may start one.
  const denied = requireOperator(req);
  if (denied) return denied;
  try {
    const body = await req.json() as Record<string, unknown>;
    const catalogId = typeof body.catalogId === 'string' ? body.catalogId : '';
    const entityId = typeof body.entityId === 'string' ? body.entityId : '';
    const stepLabel = typeof body.stepLabel === 'string' ? body.stepLabel : '';
    const mode = body.mode === 'cli' ? 'cli' : 'deterministic';
    // Caller-supplied direction wins; the old constant is now only the fallback.
    const direction = typeof body.direction === 'string' && body.direction.trim()
      ? body.direction.trim()
      : DEFAULT_DIRECTION;

    // Optional inline proposal — required when entityId is a draft (not in seededEntities)
    const proposalRaw = body.proposal && typeof body.proposal === 'object' ? body.proposal as Record<string, unknown> : null;
    const proposal = proposalRaw && typeof proposalRaw.name === 'string'
      ? { name: proposalRaw.name, data: proposalRaw.data }
      : null;

    if (!catalogId) return apiError('catalogId is required', 400);
    if (!entityId) return apiError('entityId is required', 400);
    if (!stepLabel) return apiError('stepLabel is required', 400);

    const pipeline = getCatalogPipeline(catalogId);
    if (!pipeline) return apiError(`no pipeline registered for catalog '${catalogId}'`, 404);

    // Items resolves through its label owner (registered, else the bespoke adapter) so the 7 bespoke
    // labels the server already grades can be produced here too, instead of 404ing.
    const step = catalogId === 'items' ? itemsStepSpec(stepLabel) : pipeline.steps.find((s) => s.label === stepLabel);
    if (!step) return apiError(`step '${stepLabel}' not found in catalog '${catalogId}'`, 404);

    // Resolve entity: first check seeded entities, then fall back to the inline proposal
    // (draft entities live only in the client Zustand store and are never seeded server-side).
    let rawEntity: StoredCatalogEntity | undefined;
    const all = seededEntities(catalogId);
    rawEntity = all.find((e) => e.id === entityId);
    if (!rawEntity && proposal) {
      rawEntity = { id: entityId, name: proposal.name, data: proposal.data, catalogId, categoryPath: [], tags: ['one-shot'], lifecycle: 'planned' } as StoredCatalogEntity;
    }
    if (!rawEntity) return apiError(`entity '${entityId}' not found in catalog '${catalogId}' (and no proposal provided)`, 404);

    const entity = entityToLab(rawEntity);

    if (mode === 'deterministic') {
      // No CLI prompt drove a deterministic produce — the stamp records that honestly
      // (empty `prompt`) rather than fabricating one.
      // A data-blind body written for a non-exemplar entity is the exemplar's TEMPLATE: the stamp
      // is part of what is graded, so the registration guard holds its would-be pass at pending.
      const out = stampTemplate(catalogId, step, entity, withProduceDirection(step.produce(entity, direction), { direction, prompt: '' }), direction);
      const data = (out.data ?? {}) as Record<string, unknown>;
      const grade = gradeStep(catalogId, entityId, stepLabel, data);
      // Grade the SUBMITTED data untouched; the provenance stamp is added only to what is
      // persisted (the additive-key pattern `/api/pipeline-artifacts` uses), so acceptance
      // can never shift because of it — and a live-produced artifact stops being invisible
      // to the prompt-fitness join.
      //
      // A deterministic step body IS an author. Leaving it at the `unknown` placeholder
      // `stampPromptVersion` writes made the proof surface answer "how was this made?" with
      // nothing for every row it wrote — and it is precisely the `Code` stamp that makes a
      // stored-but-never-sent prompt legible instead of implying a model session.
      const stamped = stampPromptVersion(
        withProvenance(data, engineProvenance(LAB_PRODUCE_ENGINE, { at: new Date().toISOString() })),
      );

      upsertArtifact({
        catalogId,
        entityId,
        step: stepLabel,
        data: stamped,
        ueAssets: out.ueAssets ?? [],
        status: grade.status,
        tier: grade.tier,
        reason: grade.reason,
      });

      return apiSuccess({
        outcome: toOutcome(grade.status),
        status: grade.status,
        tier: grade.tier,
        stepName: stepLabel,
        reason: grade.told,
        artifactData: stamped,
        ueAssets: out.ueAssets ?? [],
      });
    }

    // CLI mode — the ONE produce path that spends money, so it dispatches the step's REAL
    // prompt. This used to be a third, thinnest builder (entity JSON + direction), which
    // meant the panel listed a quality pack, the canon, the step's wiring contract, the
    // cited evidence, sibling artifacts and the library licenses as "📎 Attached to this
    // prompt" and then sent none of them. `buildStepProducePrompt` is now the single source
    // the panel preview, the headless recipe and this route all read.
    //
    // The client sends INPUTS, never a prompt string: a prompt is not client input, and
    // accepting one would let the preview and the persisted row disagree forever. Only the
    // panel knows which candidate is on screen and which library assets were picked, so
    // those two ride along as data and the server composes.
    const promptText = buildStepProducePrompt(step, entity, direction, {
      catalogId,
      rules: listRules(),
      siblings: Object.fromEntries(listArtifacts(catalogId, entityId).map((artifact) => [artifact.step, artifact.data])),
      linkedEntities: CATALOG_SECTIONS.flatMap((section) => seededEntities(section.catalogId)),
      evidence: readEvidence(body.evidence),
      library: readLibrary(body.library),
      callback: true,
    });

    // Quality Program: this dispatch is governed by model policy like every other one.
    // It was previously the sole CLI produce in the app that spawned unpinned, because
    // `one-shot-step` had no entry in `taskClassForDispatchType`.
    const { model, effort } = resolveDispatchModelChoice({ taskType: ONE_SHOT_STEP_TASK_TYPE });
    const executionId = startExecution(oneShotProjectDir(), promptText, undefined, undefined, {
      enableMcp: true,
      ...(model ? { model } : {}),
      ...(effort ? { effort } : {}),
      attribution: { moduleId: catalogId, taskType: ONE_SHOT_STEP_TASK_TYPE, taskLabel: stepLabel },
    });
    const payload = await awaitCallback(executionId, { timeoutMs: UI_TIMEOUTS.callbackAwaitTimeout, signal: req.signal }) as Record<string, unknown>;

    const mergedData = (withProduceDirection({ data: { ...(payload ?? {}) } }, { direction, prompt: promptText }).data
      ?? {}) as Record<string, unknown>;
    const grade = gradeStep(catalogId, entityId, stepLabel, mergedData);
    // This is the ONE write path in the app that can PROVE a Claude dispatch produced the
    // payload: the choice below is the same object handed to `startExecution`, so the stamp
    // records the model/effort that actually ran (an unpinned dispatch omits them rather
    // than naming a pin that never existed).
    const stamped = stampPromptVersion(
      withProvenance(mergedData, claudeProvenance({ model, effort }, { at: new Date().toISOString() })),
    );

    const cliAssets = Array.isArray(payload.ueAssets) ? (payload.ueAssets as string[]) : [];
    upsertArtifact({
      catalogId,
      entityId,
      step: stepLabel,
      data: stamped,
      ueAssets: cliAssets,
      status: grade.status,
      tier: grade.tier,
      reason: grade.reason,
    });

    return apiSuccess({
      outcome: toOutcome(grade.status),
      status: grade.status,
      tier: grade.tier,
      stepName: stepLabel,
      reason: grade.told,
      artifactData: stamped,
      ueAssets: cliAssets,
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'step failed', 500);
  }
}
