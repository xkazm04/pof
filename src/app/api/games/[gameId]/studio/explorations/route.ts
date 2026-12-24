/**
 * `POST /api/games/[gameId]/studio/explorations` `{ dimension, question, by? }` - open an exploration of one decision
 * (`requireOperator`: the agent, the MCP tools and the seed script). One `exploring` exploration per decision at a
 * time: a second one is 409 naming the open one; a game with no status is 409 (nobody would see it). Answers 201
 * `{ exploration }`, with `settled` (a sentence) when the owner has already settled the decision.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { studioGame, type GameCtx } from '@/lib/decision-studio/routeHelpers';
import { hasStatus } from '@/lib/game-status/snapshot';
import { settledNotice } from '@/lib/decision-studio/settledNotice';
import { openExploration } from '@/lib/decision-studio/studio';

export async function POST(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const denied = requireOperator(req);
    if (denied) return denied;
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    // The Hall lists decisions from the game's status: with none, the question would be on no page at all.
    if (!hasStatus(g.gameId)) {
      return apiError(`${g.gameId} has no status yet, so the Hall shows no decisions and the owner would never see this question. Record what the game is first (poof_status_write, for example its pitch), then open it.`, 409);
    }
    const r = openExploration(g.gameId, body.data.dimension as string, body.data.question as string, { by: body.data.by });
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess({ exploration: r.data, ...settledNotice(g.gameId, r.data.dimension) }, 201);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'opening the exploration failed', 500);
  }
}
