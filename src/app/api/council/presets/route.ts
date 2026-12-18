/** `GET /api/council/presets` - the named seat sets (`{ presets: CouncilPreset[] }`). Read-only. */
import { apiSuccess, withRoute } from '@/lib/api-utils';
import { listPresets } from '@/lib/council/presets';

export const GET = withRoute(async () => apiSuccess({ presets: listPresets() }), 'Unable to list council presets');
