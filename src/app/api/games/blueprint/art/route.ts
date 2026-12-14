import { apiError, withRoute } from '@/lib/api-utils';
import { castMedia } from '@/lib/games/blueprint/server/castArt';

export const GET = withRoute(async (request: Request) => {
  const result = await castMedia(request);
  return result instanceof Response ? result : apiError(result.error, result.status);
}, 'Could not load cast art.');
