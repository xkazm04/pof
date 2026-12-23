import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { artifactUpsertSchema } from '@/lib/catalog/artifact-validation';
import { commitArtifact } from '@/lib/catalog/artifactCommit';
import { artifactCommitDeps } from '@/lib/catalog/headless';
import { isPreviewHydratable } from '@/lib/preview/browser-mirror';

/**
 * POST /api/preview/tune — the browser preview's tuning round-trip. Accepts one step's
 * full merged `data` and upserts it through the SAME truth rule as every other write path:
 * the server re-grades with the step's own checker; the caller's status is discarded.
 * A browser session can converge on better constants but can never fabricate a pass.
 * The preview runs on another port of this machine, so a page on any loopback origin may call this, and so may a caller
 * that is no page (no `Origin`). A page from anywhere else is refused: this route writes.
 * Spec: docs/research/dual-execution-preview-spec.md
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  Vary: 'Origin',
};
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The calling page's origin when it is served from this machine; null for any other page. */
function localOrigin(origin: string): string | null {
  try {
    const u = new URL(origin);
    return /^https?:$/.test(u.protocol) && LOOPBACK.has(u.hostname) ? origin : null;
  } catch {
    return null; // e.g. "null", a sandboxed or file page
  }
}

function corsFor(req: NextRequest): (res: Response) => Response {
  const origin = req.headers.get('origin');
  const allowed = origin === null ? null : localOrigin(origin);
  return (res) => {
    for (const [k, v] of Object.entries(CORS_HEADERS)) res.headers.set(k, v);
    if (allowed) res.headers.set('Access-Control-Allow-Origin', allowed);
    return res;
  };
}

export async function OPTIONS(req: NextRequest) {
  return corsFor(req)(new Response(null, { status: 204 }));
}

export async function POST(req: NextRequest) {
  const withCors = corsFor(req);
  try {
    const origin = req.headers.get('origin');
    if (origin !== null && !localOrigin(origin)) return withCors(apiError('Only a preview served from this machine can tune', 403));
    // Malformed JSON is the caller's error: `undefined` fails the schema → 400, not a 500.
    const parsed = artifactUpsertSchema.safeParse(await req.json().catch(() => undefined));
    if (!parsed.success) return withCors(apiError('Invalid tune payload', 400, parsed.error.issues));
    const p = parsed.data;
    if (!isPreviewHydratable(p.catalogId)) {
      return withCors(apiError(`catalog "${p.catalogId}" is not preview-tunable`, 403));
    }

    // The one door every artifact writer uses: it stores the PURE checker verdict, stamps who wrote it, refuses a step
    // the entity's canon profile does not have, and brings the entity's lifecycle up to date.
    const committed = commitArtifact(
      {
        catalogId: p.catalogId, entityId: p.entityId, step: p.step, data: p.data, ueAssets: p.ueAssets,
        producer: { status: p.status, ...(p.tier ? { tier: p.tier } : {}), ...(p.reason ? { reason: p.reason } : {}) },
      },
      { kind: 'lab-post', declaredEngine: p.engine, promptVersion: p.promptVersion },
      artifactCommitDeps,
    );
    if (!committed.ok) return withCors(apiError(committed.error, 404));
    const { artifact: saved, graded } = committed.data;
    return withCors(apiSuccess({ saved, regraded: graded, status: saved.status, tier: saved.tier, reason: saved.reason }));
  } catch (e) {
    return withCors(apiError(e instanceof Error ? e.message : 'Preview tune failed', 500));
  }
}
