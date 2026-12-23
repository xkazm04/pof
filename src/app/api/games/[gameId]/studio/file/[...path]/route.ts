/**
 * `GET /api/games/[gameId]/studio/file/<explorationId>/<roundId>/<file...>[?w=<width>]` - the path form of the Studio file route,
 * so a spike page framed from here loads its relative assets (`app.js`, `art/x.png`) from the same round folder.
 * Same rules as the `?path=` form (`@/lib/decision-studio/fileServe`).
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { serveStudioFile } from '@/lib/decision-studio/fileServe';
import { studioGame } from '@/lib/decision-studio/routeHelpers';

type Ctx = { params: Promise<{ gameId: string; path: string[] }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const { path: segments } = await ctx.params;
    // `..` and absolute forms are refused by `resolveInArea` whether or not a segment arrives still encoded.
    const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
    return await serveStudioFile(g.gameId, (segments ?? []).map(decode).join('/'), req.nextUrl.searchParams.get('w'), req.headers.get('range'));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio file GET failed', 500);
  }
}
