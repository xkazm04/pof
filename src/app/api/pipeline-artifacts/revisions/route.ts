import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { listRevisions, getRevision } from '@/lib/pipeline-artifacts-db';
import { artifactCommitDeps, gradeArtifact, hasRegisteredChecker } from '@/lib/catalog/headless';
import { commitArtifact, deriveVerdict, stepScopeRefusal } from '@/lib/catalog/artifactCommit';
import { acquireLeases, releaseLeases, scopeFromKey, leaseKeysForFilter } from '@/lib/test-gate-runner/drain-lease';

/**
 * GET /api/pipeline-artifacts/revisions?catalogId&entityId&step
 *   → the step's superseded versions, newest first.
 *
 * POST /api/pipeline-artifacts/revisions  { revisionId }
 *   → restore that version as the live artifact.
 *
 * POST /api/pipeline-artifacts/revisions  { revisionId, dryRun: true }
 *   → what that restore WOULD persist ({ wouldStatus, wouldTier, wouldReason, regraded,
 *     archivedStatus }) with NO write: same `gradeArtifact` run (a read-only checker pass),
 *     no upsert, so no archive of the current version and no spent history slot. It lets the
 *     operator compare before committing a restore instead of try-then-undo.
 *
 * The restore is deliberately NOT a raw copy of the archived row. It re-runs the step's own
 * Checker over the archived `data` through the same `gradeArtifact` the produce POST uses,
 * for two reasons: an archived verdict can be stale (the checker may have been tightened
 * since that version was written), and trusting a stored `status` would re-open exactly the
 * fabricated-pass hole the POST route closed by server-grading every submission.
 *
 * A restore is itself an ordinary content-changing upsert, so the version it replaces is
 * archived in turn — reverting is undoable. It goes through the one write door
 * (`commitArtifact`, `restore` policy): the archived row's own `_provenance` is kept verbatim,
 * a step with no server checker keeps the archived status but its reason is stamped
 * `UNGRADED:` (never indistinguishable from a verified reason), and the lifecycle is synced.
 */
export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const catalogId = p.get('catalogId');
    const entityId = p.get('entityId');
    const step = p.get('step');
    if (!catalogId || !entityId || !step) {
      return apiError('catalogId, entityId and step are all required', 400);
    }
    return apiSuccess(listRevisions(catalogId, entityId, step));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Revisions GET failed', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = (await req.json().catch(() => undefined)) as { revisionId?: unknown; dryRun?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return apiError('Request body must be a JSON object', 400);
    }
    // Only a number names a revision: `Number(true)` is 1, which restored revision 1.
    const revisionId = body.revisionId;
    if (typeof revisionId !== 'number' || !Number.isInteger(revisionId) || revisionId <= 0) {
      return apiError('revisionId (a positive integer) is required', 400);
    }
    // `dryRun: "true"` is a caller asking NOT to write; it used to fall through to the live restore.
    if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') return apiError('dryRun must be a boolean', 400);

    const rev = getRevision(revisionId);
    if (!rev) return apiError(`revision ${revisionId} not found`, 404);

    // Re-grade rather than restoring the archived verdict (see the route doc). One verdict
    // for both paths: the dry run reports exactly what the restore below would persist (the
    // RAW checker verdict — never the judge-bridged `result`).
    const producer = { status: rev.status, ...(rev.tier ? { tier: rev.tier } : {}), ...(rev.reason ? { reason: rev.reason } : {}) };

    if (body.dryRun === true) {
      // The restore refuses a step the entity does not have: say so here, not a verdict it would never store.
      const refusal = stepScopeRefusal(rev.catalogId, rev.entityId, rev.step);
      if (refusal) return apiError(refusal, 404);
      const { graded, raw } = gradeArtifact(rev.catalogId, rev.step, rev.data, rev.entityId);
      const { status, tier, reason } = deriveVerdict({
        catalogId: rev.catalogId, step: rev.step, graded, raw, producer, hasRegisteredChecker,
      });
      return apiSuccess({
        regraded: graded,
        wouldStatus: status,
        wouldTier: tier ?? null,
        // An ungraded step keeps its archived verdict on restore — say that, never imply a re-proof.
        wouldReason: graded
          ? (reason ?? null)
          : `no server checker grades this step — a restore keeps the archived “${rev.status}” verdict`,
        archivedStatus: rev.status,
      });
    }

    // The write takes the same lease a drain holds for this entity, so a restore cannot be
    // overwritten by an in-flight drain's write-back (nor land under one). Dry run is exempt.
    const keys = leaseKeysForFilter({ catalogId: rev.catalogId, entityId: rev.entityId });
    const acquired = acquireLeases(keys);
    if (!acquired.ok) {
      return apiError(`drain in flight for ${scopeFromKey(acquired.conflict)} — refusing to restore over it`, 409);
    }
    let committed: ReturnType<typeof commitArtifact>;
    try {
      committed = commitArtifact(
        { catalogId: rev.catalogId, entityId: rev.entityId, step: rev.step, data: rev.data, ueAssets: rev.ueAssets, producer },
        { kind: 'restore' },
        artifactCommitDeps,
      );
    } finally {
      releaseLeases(keys);
    }
    if (!committed.ok) return apiError(committed.error, 404);

    return apiSuccess({
      artifact: committed.data.artifact,
      /** True when the restored status came from a fresh checker run rather than the archive. */
      regraded: committed.data.graded,
      /** Surfaced so the UI can say a restore did not bring back the verdict it displayed. */
      archivedStatus: rev.status,
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Revision restore failed', 500);
  }
}
