/**
 * `GET /api/games/[gameId]/decisions/gate` — mints the Hall's short-lived page token (the Voice page's
 * `@/lib/voice/gate`), ONLY for a same-origin browser fetch. The CLI (Node fetch, no `Sec-Fetch-*` metadata) gets 403.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { isBuiltInGameId } from '@/lib/games/registry';
import { isBrowserFetch, mintGateToken, notThePage } from '@/lib/voice/gate';

type Ctx = { params: Promise<{ gameId: string }> };

export const GET = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const { gameId } = await ctx.params;
  if (!isBuiltInGameId(gameId)) return apiError('Unknown game', 404);
  if (!isBrowserFetch(req.headers)) {
    return apiError(notThePage(req.headers, 'Human gate: the answer token is issued only to the Hall page in a browser.'), 403);
  }
  return apiSuccess(mintGateToken());
}, 'Unable to give a page token');
