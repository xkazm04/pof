/**
 * `POST /api/games/[gameId]/nights/[night]/verdicts` `{ calls: [{ key, choice, note? }] }` (`NightVerdictsSubmit`) —
 * records the owner's answers to that night's calls, merged by key into `<pageDir>/verdicts.json`, and answers the
 * merged `NightVerdictsFile`. Behind `requireOperator` (cross-site browser requests refused; a configured
 * `POF_OPERATOR_TOKEN` must be presented). A non-object body, an unknown key or choice, a note over the cap or a
 * duplicate key is 400 and writes nothing; an unreadable verdicts.json is 409 (never overwritten). See
 * `writeNightVerdicts.ts`.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { gateRefusal } from '@/lib/voice/gate';
import { getGame, isGameId } from '@/lib/games/registry';
import { STUDIO_NIGHT_ID } from '@/lib/games/nights/nightTypes';
import { isNightId } from '@/lib/games/nights/nightsConfig';
import { writeNightVerdicts } from '@/lib/games/nights/writeNightVerdicts';

type Ctx = { params: Promise<{ gameId: string; night: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    // Owner decisions sit behind the human gate (fleet DECISION 2026-11-03): only the Night room page, holding a
    // token minted by `/api/games/[gameId]/decisions/gate` for a browser fetch, may record a verdict.
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal.replace(/Voice room/g, 'Night room'), 403);
    const { gameId, night } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    if (!isNightId(night)) return apiError('night must look like n39 (or be studio)', 400);
    const game = getGame(gameId);
    if (night === STUDIO_NIGHT_ID ? !game.studio : !game.nights) return apiError(`${gameId} has no ${night === STUDIO_NIGHT_ID ? 'Studio page' : 'night pages'}`, 404);
    const body: unknown = await req.json().catch(() => null);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return apiError('body must be a JSON object { calls }', 400);
    const r = await writeNightVerdicts(game, night, (body as { calls?: unknown }).calls);
    if (!r.ok) return apiError(r.reason, r.status);
    return apiSuccess(r.file);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'night verdicts POST failed', 500);
  }
}
