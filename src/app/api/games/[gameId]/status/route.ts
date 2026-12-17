/**
 * `GET /api/games/[gameId]/status` - the game's project status as `pof.status-snapshot/3` (`buildSnapshot`).
 * 404 when the game has no status yet (nothing was ever written for it). Runs inbox expiry first (a write).
 * Docs: `docs/architecture/project-status.md`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const snap = buildSnapshot(gameId, new Date());
    if (!snap) return apiError(`${gameId} has no project status yet`, 404);
    return apiSuccess(snap);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'status GET failed', 500);
  }
}
