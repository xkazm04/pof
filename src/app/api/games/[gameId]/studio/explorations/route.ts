/**
 * `POST /api/games/[gameId]/studio/explorations` `{ dimension, question }` - open an exploration of one decision
 * (`requireOperator`: the agent, the MCP tools and the seed script). One `exploring` exploration per decision at a
 * time: a second one is 409 naming the open one. Answers 201 `{ exploration }`.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';
import { openExploration } from '@/lib/decision-studio/studio';

export async function POST(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const r = openExploration(g.gameId, body.data.dimension as string, body.data.question as string);
    return r.ok ? apiSuccess({ exploration: r.data }, 201) : apiError(r.error, r.status);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'opening the exploration failed', 500);
  }
}
