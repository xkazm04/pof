/**
 * `POST /api/games/[gameId]/voice/casting/request` `{ characterId, direction?, takeBack? }` — HUMAN GATED
 * (`gate.ts`): the owner asks for voices for a character, or takes that back. It starts nothing and costs nothing:
 * the request waits for an agent, which hears of it through its inbox.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { getVoiceDb, questRoot, VOICE_GAMES } from '@/lib/voice/conn';
import { gateRefusal } from '@/lib/voice/gate';
import { syncQueue } from '@/lib/voice/lineQueue';
import { listLines } from '@/lib/voice/voice-db';
import { listRounds } from '@/lib/voice/castingDb';
import { castingCharacters } from '@/lib/voice/castingView';
import { askForVoices, takeBackRequest } from '@/lib/voice/castingRequest';

type Ctx = { params: Promise<{ gameId: string }> };
const ID = /^[a-z0-9-]+$/;

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!VOICE_GAMES.includes(gameId)) return apiError(`No voice room for ${gameId}`, 404);
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b.characterId !== 'string' || !ID.test(b.characterId)) return apiError('characterId is required', 400);
    const id = b.characterId;
    const db = getVoiceDb();
    if (b.takeBack === true) {
      takeBackRequest(db, gameId, id);
      return apiSuccess({ request: null });
    }
    syncQueue(db, gameId, questRoot());
    const known = castingCharacters(db, questRoot(), gameId).some((c) => c.id === id)
      || listLines(db, gameId).some((l) => l.speaker === id) || listRounds(db, gameId, id).length > 0;
    if (!known) return apiError(`no character ${id} to cast`, 404);
    const direction = typeof b.direction === 'string' && b.direction.trim() ? b.direction.trim().slice(0, 2000) : null;
    const r = askForVoices(db, gameId, id, direction);
    return r.ok ? apiSuccess({ request: r.data }) : apiError(r.error, 409);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'voice casting request POST failed', 500);
  }
}
