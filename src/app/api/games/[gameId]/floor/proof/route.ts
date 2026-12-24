/**
 * `GET /api/games/[gameId]/floor/proof?path=<relative path>` - a file a claim, check or record of the game names, as
 * plain text for the proof reader. The rules (which files, secret names, path guards, text only, size) are
 * `proofText` in `@/lib/floor/read/proof/text`. A refusal is the usual envelope; the file itself is `text/plain`.
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { logger } from '@/lib/logger';
import { floorGame } from '@/lib/floor/read/game';
import { proofText } from '@/lib/floor/read/proof/text';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    const game = floorGame(gameId);
    if (!game.ok) return apiError(game.error.error, game.error.status);
    return proofText(game.data, req.nextUrl.searchParams.get('path'));
  } catch (e) {
    logger.error('[floor] the proof reader failed:', e);
    return apiError('The file could not be read.', 500);
  }
}
