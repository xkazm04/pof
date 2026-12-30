import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiFault, apiSuccess } from '@/lib/api-utils';
import { CollectionId, RecordId } from '@/lib/game-status/recordShape';
import { rulesRead } from '@/lib/game-status/rules';
import { RULE_STATES, RuleReadId } from '@/lib/game-status/ruleShape';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';

const Query = z.object({
  state: z.enum(RULE_STATES).optional(),
  rule: RuleReadId.optional(),
  collection: CollectionId.optional(),
  record: RecordId.optional(),
});

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const { gameId } = g;
    const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return apiError(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '), 400);
    const query = parsed.data;
    if (Boolean(query.collection) !== Boolean(query.record)) return apiError('collection and record are required together', 400);
    const data = rulesRead(getStatusDb(), gameId, query);
    if (!data) return apiError('Unknown design rule', 404);
    return apiSuccess(data);
  } catch (e) {
    return apiFault(e, 'rules GET failed');
  }
}
