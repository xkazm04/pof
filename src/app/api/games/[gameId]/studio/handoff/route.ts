/**
 * `POST /api/games/[gameId]/studio/handoff` `{}` - HUMAN GATED (the submit route's gate: a browser fetch carrying the
 * page token from `GET .../status/gate` in `x-poof-gate`): "Move to the Floor Plan" at the end of onboarding. Sets the
 * phase to `production` (only from empty or `concept`), logs the planned "Fill the Floor Plan rooms" run and queues a
 * `handoff` studio request for the agent (`src/lib/decision-studio/floorPlanHandoff.ts`). Idempotent: a repeat answers
 * the same refs with `already: true` and writes nothing. Answers `HandoffResult`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiFault } from '@/lib/api-utils';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { handOff } from '@/lib/decision-studio/floorPlanHandoff';
import { respondStudio } from '@/lib/decision-studio/routeHelpers';

export async function POST(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/Floor Plan/g, 'Decision Studio'), 403);
    return respondStudio(handOff(g.gameId));
  } catch (e) {
    return apiFault(e, 'studio handoff failed');
  }
}
