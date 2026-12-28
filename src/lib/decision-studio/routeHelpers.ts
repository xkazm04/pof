/**
 * Server-only helpers shared by the `/api/games/[gameId]/studio/*` routes: the result envelope.
 */
import { apiError, apiSuccess } from '@/lib/api-utils';
import type { StudioResult } from './studio';

export function respondStudio<T>(r: StudioResult<T>, okStatus = 200): Response {
  return r.ok ? apiSuccess(r.data, okStatus) : apiError(r.error, r.status);
}
