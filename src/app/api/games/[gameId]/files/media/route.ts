/**
 * `GET /api/games/[gameId]/files/media?path=<relative path>[&w=<width>][&v=<version>]` - one media file of a game for the Floor Plan v2 (images,
 * GIF reels, audio, video), from the game root or Poof's per-game area `~/.pof/games/<id>/`, Range supported.
 * The rules (types, the 64 MB cap, path guards, Range) are `serveMedia` in `@/lib/floor/read/media`. The game must
 * resolve (a built-in or a registered game); otherwise 404.
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { serveMedia } from '@/lib/floor/read/media';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const q = req.nextUrl.searchParams, h = req.headers;
    return await serveMedia(gameId, q.get('path'), h.get('range'), {}, {
      w: q.get('w'), v: q.get('v'), ifNoneMatch: h.get('if-none-match'), ifModifiedSince: h.get('if-modified-since'), ifRange: h.get('if-range'),
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'media GET failed', 500);
  }
}
