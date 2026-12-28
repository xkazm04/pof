/**
 * `GET /api/games/[gameId]/files/media?path=<relative path>[&w=<width>][&v=<version>]` - one media file of a game for the Floor Plan (pictures,
 * sounds, videos, 3D models), from the game root or Poof's per-game area `~/.pof/games/<id>/`, Range supported.
 * The rules (types, size limits, path guards, Range) are `serveMedia` in `@/lib/floor/read/media`. The game must
 * resolve (a built-in or a registered game); otherwise 404.
 */
import type { NextRequest } from 'next/server';
import { apiFault } from '@/lib/api-utils';
import { routeGame } from '@/lib/game-status/routeGame';
import { serveMedia } from '@/lib/floor/read/media';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const { gameId } = g;
    const q = req.nextUrl.searchParams, h = req.headers;
    return await serveMedia(gameId, q.get('path'), h.get('range'), {}, {
      w: q.get('w'), v: q.get('v'), ifNoneMatch: h.get('if-none-match'), ifModifiedSince: h.get('if-modified-since'), ifRange: h.get('if-range'),
    });
  } catch (e) {
    return apiFault(e, 'media GET failed');
  }
}
