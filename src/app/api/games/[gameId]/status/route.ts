/**
 * `GET /api/games/[gameId]/status` - the game's project status as `pof.status-snapshot/4` (`buildSnapshot`).
 * 404 when the game has no status yet (nothing was ever written for it): a registered game is told how to write the
 * first facts, an id Poof does not know is refused and told how to register. Runs inbox expiry first (a write).
 * Docs: `docs/architecture/project-status.md`.
 */
import { checkGameRules } from '@/lib/game-status/rules';
import { getStatusDb } from '@/lib/game-status/statusDb';
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { unknownGame } from '@/lib/game-status/gameRefusal';
import { isWellFormedGameId } from '@/lib/games/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const snap = buildSnapshot(gameId, new Date());
    if (!snap) {
      return apiError(unknownGame(gameId)
        ?? `${gameId} has no project status yet: it is registered, and poof_status_write { op: "setMeta" } writes its first facts`, 404);
    }
    const { rules, results } = checkGameRules(getStatusDb(), gameId);
    const brokenMustRules = results.filter((result, index) => {
      const rule = rules[index];
      return result.state === 'broken' && !rule.unreadable && rule.weight === 'must';
    }).length;
    return apiSuccess({ ...snap, ...(brokenMustRules ? { brokenMustRules } : {}) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'status GET failed', 500);
  }
}
