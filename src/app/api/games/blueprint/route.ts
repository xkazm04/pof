import { apiSuccess, withRoute } from '@/lib/api-utils';
import { readProduction } from '@/lib/games/blueprint/server/production';

export const GET = withRoute(async () => apiSuccess(readProduction()), 'Unable to load game records');
