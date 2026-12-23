import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { bindIconsAll } from '@/lib/catalog/acceptance/bindIconsAll';
import { listIconLibrary, makeBindIconsDeps } from '@/lib/catalog/acceptance/bindIconsDeps';
import { parseSweepFilter } from '@/lib/catalog/acceptance/regrade';
import { readSweepBody, sweepScopeProblem } from '@/app/api/pipeline-artifacts/_lib/sweepBody';
import '@/lib/catalog/pipelines/registry.generated';

/**
 * Icon-binding pass — the filesystem analog of /drain for 2D art.
 *
 * `generated/icons/` holds gated, already-generated images named for the exact pipeline
 * step they were made for, and the lab renders them; but a produce stub persists only
 * deterministic swatch candidates, so those steps grade `deferred` ("not a generated
 * asset") even though the art exists. This route binds the library art onto each such
 * artifact's selected candidate and RE-GRADES through the normal server checker.
 *
 * It cannot manufacture a pass: the file must exist and match the artifact's own identity
 * — `iconSlug(catalogId, step, entityId)` for the entity's own art, `iconSlug(catalogId,
 * step)` for the per-step fallback — an artifact with no generation history is skipped, and
 * the bind is disclosed in the artifact data (`iconBinding`) with the scope that served it.
 *
 * The library reader and the db wiring live in `bindIconsDeps.ts`, shared with the catalog
 * re-settle (`/api/pipeline-artifacts/settle`), which runs this pass for one catalog.
 */

/** GET — dry-run preview: what WOULD be bound and how each verdict would move. No writes. */
export async function GET(req: NextRequest) {
  try {
    const icons = listIconLibrary();
    const sp = req.nextUrl.searchParams;
    const problem = sweepScopeProblem(sp);
    if (problem) return apiError(problem, 400);
    return apiSuccess(bindIconsAll(parseSweepFilter(sp), makeBindIconsDeps(icons), { apply: false, library: icons.length }));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'bind-icons GET failed', 500);
  }
}

/** POST — apply the bindings. Body: `{ catalogId?, entityId? }`. Idempotent (a candidate
 *  that already carries a real asset is skipped as `already-real`). */
export async function POST(req: NextRequest) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const read = await readSweepBody(req);
    if (!read.ok) return read.error;
    const body = read.data;
    const icons = listIconLibrary();
    const deps = makeBindIconsDeps(icons);
    const summary = bindIconsAll(parseSweepFilter(body), deps, { apply: true, library: icons.length });
    deps.flushLifecycle(); // each rebound entity's lifecycle re-derived once
    return apiSuccess(summary);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'bind-icons POST failed', 500);
  }
}
