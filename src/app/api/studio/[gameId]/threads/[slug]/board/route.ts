/**
 * `GET /api/studio/[gameId]/threads/[slug]/board` - the thread's board (`StudioBoard`: live cards in order, the
 * newest ops first). Read-only. The `inbox` thread reads as an empty board until something lands in it.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { routeGame, routeThread } from '@/lib/studio/board/routeThread';
import { readBoard } from '@/lib/studio/boardStore';
import { INBOX_SLUG } from '@/lib/studio/studioTypes';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, slug } = await ctx.params;
    if (slug === INBOX_SLUG) {
      const g = routeGame(gameId, slug);
      return g.ok ? apiSuccess(readBoard(gameId, slug)) : g.response;
    }
    const t = routeThread(gameId, slug);
    if (!t.ok) return t.response;
    return apiSuccess(readBoard(gameId, slug));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio board GET failed', 500);
  }
}
