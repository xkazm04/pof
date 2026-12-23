import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { submitStepArtifact, CatalogNotFoundError } from '@/lib/catalog/headless';

/**
 * POST /api/catalog/step-submit — the headless "submit your work" endpoint.
 * Body: { catalogId, entityId, step, data, ueAssets? }
 *
 * Persists the produced artifact and returns the SERVER-DERIVED acceptance verdict. It goes
 * through the one write door under the `mcp-submit` policy: a `_provenance` claim in `data` is
 * sanitised (only `Code` is declarable) and the recipe's current `PROMPT_VERSION` is stamped.
 * The pof-mcp `pof_submit_artifact` tool calls this: Claude does the work, the server
 * grades it via the step's own Checker (Claude never self-grades). L3/L4 deferrals are
 * upgraded later by POST /api/pipeline-artifacts/drain (the `pof_drain_gates` tool).
 */
export async function POST(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = (await req.json().catch(() => undefined)) as {
      catalogId?: unknown;
      entityId?: unknown;
      step?: unknown;
      data?: unknown;
      ueAssets?: unknown;
    } | null | undefined;
    // `null` used to throw on `body.catalogId` and surface as a 500.
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return apiError('Request body must be a JSON object', 400);
    }
    if (typeof body.catalogId !== 'string' || typeof body.entityId !== 'string' || typeof body.step !== 'string') {
      return apiError('catalogId, entityId, and step are required', 400);
    }
    if (body.data == null || typeof body.data !== 'object' || Array.isArray(body.data)) {
      return apiError('data (object) is required', 400);
    }
    // Refused, not filtered: dropping a malformed list under a 200 told the caller its assets were
    // recorded while the row held none.
    const ueAssets = body.ueAssets ?? [];
    if (!Array.isArray(ueAssets) || !ueAssets.every((a): a is string => typeof a === 'string')) {
      return apiError('ueAssets must be an array of asset path strings', 400);
    }
    return apiSuccess(
      submitStepArtifact(body.catalogId, body.entityId, body.step, body.data as Record<string, unknown>, ueAssets, {
        policy: 'mcp-submit',
      }),
    );
  } catch (e) {
    if (e instanceof CatalogNotFoundError) return apiError(e.message, 404);
    return apiError(e instanceof Error ? e.message : 'step-submit failed', 500);
  }
}
