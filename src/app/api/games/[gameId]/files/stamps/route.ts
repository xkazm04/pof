/**
 * `POST /api/games/[gameId]/files/stamps` `{ paths: string[] }` - the time and size of the media files an open page
 * shows, so it can see one replaced on disk (`floor/data/mediaWatch`). It writes nothing; it is a POST because a room
 * names hundreds of paths, so it takes no page token: whoever may read (`src/proxy.ts`) may ask. The path rules are
 * those of `files/media`; a file that may not be served is left out.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiFault, apiSuccess } from '@/lib/api-utils';
import { routeGame } from '@/lib/game-status/routeGame';
import { refuseCrossSite } from '@/lib/api-auth';
import { mediaStamps } from '@/lib/floor/read/media';

type Ctx = { params: Promise<{ gameId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = refuseCrossSite(req);
    if (denied) return denied;
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const body = (await req.json().catch(() => null)) as { paths?: unknown } | null;
    const paths = body?.paths;
    if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string')) return apiError('paths must be a list of file paths', 400);
    return apiSuccess({ now: Date.now(), files: mediaStamps(g.gameId, paths as string[]) });
  } catch (e) {
    return apiFault(e, 'media stamps failed');
  }
}
