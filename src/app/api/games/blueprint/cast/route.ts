import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { readCast } from '@/lib/games/blueprint/server/cast';
import { castDatabaseFingerprint } from '@/lib/games/blueprint/server/castDraft';

export const GET = withRoute(async (request: Request) => {
  const expected = request.headers.get('X-PoF-DB');
  const fingerprint = castDatabaseFingerprint(expected);
  if (expected && expected !== fingerprint) return apiError('Wrong test database.', 409);
  const result = apiSuccess(await readCast());
  if (fingerprint) result.headers.set('X-PoF-DB', fingerprint);
  return result;
}, 'Unable to load game records');
