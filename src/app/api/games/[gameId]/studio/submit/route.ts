/**
 * `POST /api/games/[gameId]/studio/submit` `StudioSubmit` - HUMAN GATED: the Decision Studio page's batch submit.
 * Refused 403 unless it is a browser fetch carrying the page token in `x-poof-gate` (the Floor Plan's gate,
 * `@/lib/game-status/gate`; the page gets a token from `GET .../status/gate`). Applies verdicts and notes, then at
 * most one of: `pickVariantId` (writes the decision's answer through `recordOwnerAction` in the same transaction),
 * `finish: 'kept'` (ends the question with every option marked keep), `override` (an `owner` round with one variant, picked), `more` (with `preset`: a council run into the next round's
 * folder; without: a request for the chat agent), `park` (true sets the question aside and stops its council run, false
 * takes it up again). An optional `note` travels with any of them: stored as the
 * exploration's `ownerNote` (history in `studio_notes`) and, with a pick, appended to the answer. Answers `{ exploration, inboxId?, councilRunId?, roundId?, requestId?, note? }`.
 * A council run that does not start leaves its direction as a request to the agent (`requestId`, with `note` saying why).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiFault, readJsonObject } from '@/lib/api-utils';
import { routeGame, type GameCtx } from '@/lib/game-status/routeGame';
import { statusGateRefusal } from '@/lib/game-status/gate';
import { respondStudio } from '@/lib/decision-studio/routeHelpers';
import { submit } from '@/lib/decision-studio/studio';
import type { StudioSubmit } from '@/lib/decision-studio/types';

export async function POST(req: NextRequest, ctx: GameCtx) {
  try {
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const refusal = statusGateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/Floor Plan/g, 'Decision Studio'), 403);
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    return respondStudio(submit(g.gameId, body.data as unknown as StudioSubmit));
  } catch (e) {
    return apiFault(e, 'studio submit failed');
  }
}
