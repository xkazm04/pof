import { apiSuccess, apiError } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { generateTexture, type ScenarioTextureOptions } from '@/lib/scenario';
import { detectSeamsFromUrl } from '@/lib/visual-gen/seam-check';
import { logger } from '@/lib/logger';

/** A texture side in whole pixels. Anything outside is a mistake, and is refused before it is paid for. */
const MIN_SIDE = 64;
const MAX_SIDE = 4096;
const isSide = (v: unknown) => v === undefined || (Number.isInteger(v) && (v as number) >= MIN_SIDE && (v as number) <= MAX_SIDE);

export async function POST(request: Request) {
  // Spends Scenario credit: refuse a cross-site POST (a text/plain form skips CORS preflight).
  const denied = requireOperator(request);
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => undefined);
    // A body that is not a JSON object is the caller's error (400), not a server fault.
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return apiError('Request body must be a JSON object', 400);
    }
    const prompt = body.prompt;

    if (!prompt || typeof prompt !== 'string') {
      return apiError('Missing or invalid "prompt" field', 400);
    }
    if (!isSide(body.width) || !isSide(body.height)) {
      return apiError(`width and height must be whole numbers from ${MIN_SIDE} to ${MAX_SIDE}`, 400);
    }
    if (!process.env.SCENARIO_API_KEY) {
      return apiError('SCENARIO_API_KEY not configured', 500);
    }

    const opts: ScenarioTextureOptions = {
      prompt,
      modelId: typeof body?.modelId === 'string' ? body.modelId : undefined,
      width: typeof body?.width === 'number' ? body.width : undefined,
      height: typeof body?.height === 'number' ? body.height : undefined,
    };
    const result = await generateTexture(opts);

    // Seam / tileability pass on the albedo — Scenario's "seamless" output is
    // best-effort, so flag a visible wrap-around mismatch before it reaches UE5.
    // Never let a seam-check failure break generation (detectSeamsFromUrl returns null).
    const seam = result.albedoUrl ? await detectSeamsFromUrl(result.albedoUrl) : null;

    return apiSuccess({ ...result, seam });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.warn(`[api/scenario] ${message}`);
    return apiError(message, 500);
  }
}
