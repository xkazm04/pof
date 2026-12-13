/**
 * `GET  /api/studio/[gameId]/threads` — the game's Studio threads (the inbox included, created on first read).
 * `POST /api/studio/[gameId]/threads` `StudioCreateThread { slug, title }` — operator only: inserts the thread
 * `preparing` and makes its worktree in the background (the thread turns `idle` or `failed` + reason; watch the
 * thread's stream or re-read). A game without `studio` answers 404 with the reason. Spark game-cockpit Phase B.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { getOriginFromRequest } from '@/lib/constants';
import { getGame, isGameId } from '@/lib/games/registry';
import { ensureStudioMcpConfig } from '@/lib/studio/studioMcp';
import { createThread, ensureInboxThread, listThreadRows, openAsksByLane, toThreadView } from '@/lib/studio/threadStore';
import { logger } from '@/lib/logger';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
    ensureInboxThread(gameId);
    const asks = openAsksByLane(gameId);
    return apiSuccess({ threads: listThreadRows(gameId).map((r) => toThreadView(r, asks)) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio threads GET failed', 500);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const made = createThread(gameId, { slug: body.data.slug, title: body.data.title });
    if (!made.ok) return apiError(made.error.reason, made.error.status);
    // The session's tools must call back into this server on the port the owner is using.
    const mcp = ensureStudioMcpConfig(getOriginFromRequest(req));
    if (!mcp.ok) logger.warn(`[studio] MCP config not written: ${mcp.error}`);
    return apiSuccess({ thread: toThreadView(made.data.row) }, 202);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio threads POST failed', 500);
  }
}
