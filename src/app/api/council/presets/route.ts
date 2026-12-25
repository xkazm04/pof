/**
 * `GET /api/council/presets` - the named seat sets and the time limits (`{ presets: CouncilPreset[], limits }`). Read-only.
 *
 * `?facts=1` answers `CouncilFacts` instead (`src/lib/council/facts.ts`): what the owner reads before a start. It
 * asks the CLIs on this computer whether they are signed in (a local status command, never a model call), so it
 * starts a process and is for the owner's page (page token) or an operator.
 */
import type { NextRequest } from 'next/server';
import { apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { councilFacts, councilLimits } from '@/lib/council/facts';
import { listPresets } from '@/lib/council/presets';

export const GET = withRoute(async (req: NextRequest) => {
  if (req.nextUrl.searchParams.get('facts') !== '1') return apiSuccess({ presets: listPresets(), limits: councilLimits() });
  const denied = statusGateRefusal(req.headers) ? requireOperator(req) : null;
  if (denied) return denied;
  return apiSuccess(await councilFacts());
}, 'Unable to list council presets');
