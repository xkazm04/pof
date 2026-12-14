import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { castDraftResultSchema } from '@/lib/games/blueprint/cast';
import { readCast } from '@/lib/games/blueprint/server/cast';
import { castDatabaseFingerprint, saveCastDraft } from '@/lib/games/blueprint/server/castDraft';

export const POST = withRoute(async (request: Request) => {
  const denied = requireOperator(request);
  if (denied) return denied;
  const expected = request.headers.get('X-PoF-DB');
  if (expected && expected !== castDatabaseFingerprint(expected)) return apiError('Wrong test database.', 409);
  const body = await readJsonObject(request);
  if (!body.ok) return body.error;
  const parsed = castDraftResultSchema.safeParse(body.data);
  if (!parsed.success) return apiError('Invalid sheet draft.', 400);
  const result = saveCastDraft(await readCast(), parsed.data);
  return result.ok ? apiSuccess(result.data) : apiError(result.error, result.status);
}, 'Could not save this sheet.');
