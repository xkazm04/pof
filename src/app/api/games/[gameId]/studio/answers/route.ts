/**
 * `GET /api/games/[gameId]/studio/answers[?since=<iso>]` - the chat agent's one place to gather what the owner did on
 * the Decision Studio page, instead of answers pasted into chat. Per exploration changed after `since` (all without
 * it), oldest change first: dimension, question, state, the picked variant (label + summary), the override text, the
 * owner's note (latest, plus the notes sent since), verdicts with notes, and pending "more" requests.
 * Answers `{ gameId, since?, next?, answers }`; pass `next` as the following `since`. Read-only; not guarded
 * (the studio GET is not either). A malformed `since` is 400.
 */
import type { NextRequest } from 'next/server';
import { apiFault } from '@/lib/api-utils';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';
import { respondStudio } from '@/lib/decision-studio/routeHelpers';
import { listAnswers } from '@/lib/decision-studio/studio';

export async function GET(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const since = req.nextUrl.searchParams.get('since') ?? undefined;
    return respondStudio(listAnswers(g.gameId, since));
  } catch (e) {
    return apiFault(e, 'reading the answers failed');
  }
}
