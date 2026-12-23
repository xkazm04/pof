import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { sweepScopeProblem } from '@/app/api/pipeline-artifacts/_lib/sweepBody';
import { requireOperator } from '@/lib/api-auth';
import { listArtifacts } from '@/lib/pipeline-artifacts-db';
import { purgeEntity } from '@/lib/catalog/artifact-purge';
import { artifactUpsertSchema } from '@/lib/catalog/artifact-validation';
import { artifactCommitDeps } from '@/lib/catalog/headless';
import { logger } from '@/lib/logger';
import { acquireLeases, releaseLeases, scopeFromKey, leaseKeysForFilter } from '@/lib/test-gate-runner/drain-lease';
import { commitArtifact } from '@/lib/catalog/artifactCommit';

/** Max issues named in the error string — enough to fix the payload, short enough to render. */
const MAX_REPORTED_ISSUES = 5;

/**
 * Turn zod issues into ONE human-readable sentence naming the offending fields, so the
 * reason survives the `{ success:false, error }` envelope all the way to the operator.
 */
function describeInvalidPayload(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  const named = issues
    .slice(0, MAX_REPORTED_ISSUES)
    .map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`);
  const more = issues.length > MAX_REPORTED_ISSUES ? ` (+${issues.length - MAX_REPORTED_ISSUES} more)` : '';
  return `Invalid artifact payload — ${named.join('; ')}${more}`;
}

/** GET /api/pipeline-artifacts?catalogId=items[&entityId=item-1] → PipelineArtifact[] */
export async function GET(req: NextRequest) {
  try {
    const catalogId = req.nextUrl.searchParams.get('catalogId');
    const entityId = req.nextUrl.searchParams.get('entityId') ?? undefined;
    if (!catalogId) return apiError('catalogId is required', 400);
    const problem = sweepScopeProblem(req.nextUrl.searchParams);
    if (problem) return apiError(problem, 400);
    return apiSuccess(listArtifacts(catalogId, entityId));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Artifacts GET failed', 500);
  }
}

/**
 * POST /api/pipeline-artifacts — the produce @@CALLBACK target. Upserts one step's artifact.
 *
 * Truth rule: when the step belongs to a registered pipeline, the SERVER re-grades the
 * submitted `data` with the step's own Checker and the caller's `status` is discarded —
 * a client can never persist a fabricated `pass` (nor an optimistic `?? 'pass'` default)
 * for a step the server can verify. A registered checker that fails to resolve degrades to
 * `pending`, never `pass`. Only steps with no server checker at all (the synthetic loot-filter
 * catalog) keep the caller-supplied status — and those rows are stamped with an explicit
 * `UNGRADED:` reason naming why nothing could grade them, so a preserved producer status can
 * never be mistaken for a verified one. This matches the headless MCP path
 * (`submitStepArtifact`), so both write paths grade identically.
 *
 * Provenance rule (2026-09-04): every persisted row records WHO produced it in
 * `data._provenance.engine`. A client may DECLARE only an engine it can honestly assert
 * about itself (`engine: 'Code'`, the allow-list in `@/lib/provenance`); an unverifiable
 * claim — top-level or smuggled inside `data._provenance` — is refused and the row records
 * `unknown`, EXCEPT when the server already recorded that same engine for that row (the
 * lab's write-through re-POSTs what `POST /api/one-shot/step` persisted). `_provenance` is
 * a NON-CONTENT key, so none of this can move a verdict or trip the drift banner.
 *
 * The PERSISTED status is the PURE checker verdict (`graded.raw`), NOT the judge-bridged one —
 * the artifact row holds the checker's own truth and judge state lives apart in
 * `judge_verdicts` (bridged only on read). Persisting the bridge here would diverge from the
 * MCP path and skew `summarizeEntity`/rollups, which count straight off `art.status`.
 *
 * All of the above lives in ONE door, `commitArtifact` (`@/lib/catalog/artifactCommit`), shared
 * with the MCP submit and the revision restore — so this write also refuses a step the entity's
 * canon profile does not have (D18 → 404, nothing written) and syncs the derived lifecycle.
 */
export async function POST(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = (await req.json().catch(() => undefined)) as unknown;
    // Unparseable JSON is the caller's error (400) — it used to escape as a 500.
    if (body === undefined) return apiError('Request body is not valid JSON', 400);
    const parsed = artifactUpsertSchema.safeParse(body);
    // The validation DETAIL goes in the `error` STRING, not only in `details`: the standard
    // client (`tryApiFetch`) surfaces `error` and drops `details`, so a payload rejection
    // used to reach the operator as a bare "Invalid artifact payload" with no way to tell
    // WHICH field was wrong. `details` is kept for machine consumers.
    if (!parsed.success) return apiError(describeInvalidPayload(parsed.error.issues), 400, parsed.error.issues);
    const p = parsed.data;
    // The prompt-evolution variant this run was served, read off the RAW body: it is an
    // additive provenance stamp (like `promptVersion`), not part of what gets graded, and
    // the upsert schema is owned by the catalog contract. Absent / `'static'` → nothing is
    // stamped, so an artifact can never claim an experiment that did not run. A producer
    // may equally pass it inside `data._provenance` — the stamp preserves that.
    const promptVariantId =
      typeof body === 'object' && body !== null && typeof (body as { promptVariantId?: unknown }).promptVariantId === 'string'
        ? (body as { promptVariantId: string }).promptVariantId
        : undefined;

    // Grade the SUBMITTED data untouched (the stamp is added only to what is persisted), keep
    // the producer's status only where nothing can grade it — its reason stamped `UNGRADED:` —
    // and record WHO produced it under the `lab-post` policy (client allow-list; a claim the
    // server already recorded on this row survives the lab's re-POST round trip).
    const committed = commitArtifact(
      {
        catalogId: p.catalogId, entityId: p.entityId, step: p.step, data: p.data, ueAssets: p.ueAssets,
        producer: { status: p.status, ...(p.tier ? { tier: p.tier } : {}), ...(p.reason ? { reason: p.reason } : {}) },
      },
      { kind: 'lab-post', declaredEngine: p.engine, promptVersion: p.promptVersion, promptVariantId },
      artifactCommitDeps,
    );
    if (!committed.ok) return apiError(committed.error, 404);
    return apiSuccess(committed.data.artifact);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Artifacts POST failed', 500);
  }
}

/**
 * DELETE /api/pipeline-artifacts?catalogId=items&entityId=item-1[&step=Economy]
 *
 * Destructive, operator-triggered: removes an entity's persisted artifacts (one step
 * when `step` is given, otherwise every step of that entity). It exists because the
 * lab's "Reset" used to clear LOCAL state only — and add-only hydration then re-hydrated
 * the server rows on the next load, silently un-doing the reset. `entityId` is required,
 * so there is no whole-catalog wipe surface here.
 *
 * A step lives in SIX tables, not one (`PURGE_TABLES` in `artifact-purge.ts`: the live row, its
 * superseded revisions, the judge and craft verdicts and both their logs), so the delete goes
 * through `purgeEntity`, which removes all of them in one transaction. Leaving the others behind
 * is what made a "reset" step come back condemned by a judge that had read content it no longer
 * held. The entity's lifecycle is then re-derived from what is left.
 *
 * Returns `{ deleted, artifacts, revisions, verdicts, verdictHistory, craftVerdicts, craftHistory }` — every number a real
 * `changes()` from the statement that ran. It used to return `targets.length`, the number of
 * rows *attempted*, while documenting itself as "the number of rows actually removed": a count
 * that could not be wrong in any observable way because nothing ever looked. `deleted` is kept
 * as the artifact-row count for existing callers (the lab's Reset).
 */
export async function DELETE(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const catalogId = req.nextUrl.searchParams.get('catalogId');
    const entityId = req.nextUrl.searchParams.get('entityId');
    const step = req.nextUrl.searchParams.get('step') ?? undefined;
    if (!catalogId || !entityId) return apiError('catalogId and entityId are required', 400);
    // `&step=` named one step and used to purge the WHOLE entity, revisions and verdicts included.
    if (step !== undefined && !step.trim()) return apiError('step must not be empty when given; leave it out to reset the whole entity', 400);

    // A drain in flight writes its verdict back when the gate returns: deleting the row underneath
    // it brought the step back as a verdict on an empty artifact. Same lease as the restore.
    const keys = leaseKeysForFilter({ catalogId, entityId });
    const acquired = acquireLeases(keys);
    if (!acquired.ok) {
      return apiError(`drain in flight for ${scopeFromKey(acquired.conflict)} — refusing to reset under it; try again when it finishes`, 409);
    }
    try {
      const counts = purgeEntity(catalogId, entityId, step);
      // The lifecycle stands on the rows just removed: re-derive it, or a reset entity keeps its
      // `verified` state and date. Best-effort, as in `commitArtifact` (the delete is the job).
      if (counts.artifacts > 0) {
        try {
          artifactCommitDeps.syncLifecycle(catalogId, entityId);
        } catch (e) {
          logger.warn('pipeline-artifacts DELETE: could not sync derived lifecycle', e);
        }
      }
      return apiSuccess({ deleted: counts.artifacts, ...counts });
    } finally {
      releaseLeases(keys);
    }
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Artifacts DELETE failed', 500);
  }
}
