import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { CollectionId, RecordId } from '@/lib/game-status/recordShape';
import { rulesRead } from '@/lib/game-status/rules';
import { RULE_STATES, RuleReadId } from '@/lib/game-status/ruleShape';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { resolveGame } from '@/lib/games/registered/registeredGames';

const Query = z.object({
  state: z.enum(RULE_STATES).optional(),
  rule: RuleReadId.optional(),
  collection: CollectionId.optional(),
  record: RecordId.optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ gameId: string }> }) {
  try {
    const { gameId } = await ctx.params;
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return apiError(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '), 400);
    const query = parsed.data;
    if (Boolean(query.collection) !== Boolean(query.record)) return apiError('collection and record are required together', 400);
    const data = rulesRead(getStatusDb(), gameId, query);
    if (!data) return apiError('Unknown design rule', 404);
    return apiSuccess(data);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Rules read failed', 500);
  }
}
