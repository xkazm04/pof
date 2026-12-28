/**
 * `GET /api/games/[gameId]/status/gate` - mints the Floor Plan's short-lived page token (`@/lib/voice/gate`), ONLY for
 * a same-origin browser fetch. The CLI and the agent's tools (Node fetch, no `Sec-Fetch-*` metadata) are refused 403.
 * The page sends it back as `x-poof-gate` on `POST .../status/actions` and re-fetches it before `expiresAt`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { isBrowserFetch, mintGateToken, notThePage } from '@/lib/voice/gate';

type Ctx = { params: Promise<{ gameId: string }> };

export const GET = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const { gameId } = await ctx.params;
  if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
  if (!isBrowserFetch(req.headers)) {
    return apiError(notThePage(req.headers, 'Human gate: the Floor Plan token is issued only to the Floor Plan page in a browser.'), 403);
  }
  return apiSuccess(mintGateToken());
}, 'Unable to give a page token');
