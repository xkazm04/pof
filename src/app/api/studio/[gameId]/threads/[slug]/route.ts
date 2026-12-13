/**
 * `GET /api/studio/[gameId]/threads/[slug]` — `{ thread, messages, board }`: the thread (with `interrupted`
 * derived), its newest messages (`?limit=`, default 200) oldest first, and its board. Read-only.
 * Spark game-cockpit Phase B.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { readBoard } from '@/lib/studio/boardStore';
import { STUDIO_SLUG } from '@/lib/studio/studioTypes';
import { getThreadRow, readMessages, toThreadView } from '@/lib/studio/threadStore';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, slug } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!getGame(gameId).studio) return apiError(`${gameId} has no Studio (GameDef.studio is not declared)`, 404);
    if (!STUDIO_SLUG.test(slug)) return apiError('slug is not a Studio slug', 400);
    const row = getThreadRow(gameId, slug);
    if (!row) return apiError(`no thread ${slug} for ${gameId}`, 404);
    const limitRaw = Number.parseInt(new URL(req.url).searchParams.get('limit') ?? '', 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : undefined;
    return apiSuccess({ thread: toThreadView(row), messages: readMessages(row.id, limit), board: readBoard(gameId, slug) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio thread GET failed', 500);
  }
}
