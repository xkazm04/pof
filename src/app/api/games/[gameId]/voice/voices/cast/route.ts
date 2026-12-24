/**
 * `POST /api/games/[gameId]/voice/voices/cast` `{ voiceId }` — HUMAN GATED, like a verdict (`gate.ts`):
 * casting a character's voice is the owner's click in the Voice room, never a CLI or agent call.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { writeCastingLog } from '@/lib/voice/castingView';
import { getVoiceDb, questRoot, VOICE_GAMES } from '@/lib/voice/conn';
import { gateRefusal } from '@/lib/voice/gate';
import { getVoice } from '@/lib/voice/voice-db';
import { castByOwner } from '@/lib/voice/ownerActions';

type Ctx = { params: Promise<{ gameId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!VOICE_GAMES.includes(gameId)) return apiError(`No voice room for ${gameId}`, 404);
    const refusal = gateRefusal(req.headers);
    if (refusal) return apiError(refusal, 403);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b.voiceId !== 'string') return apiError('voiceId is required', 400);
    const db = getVoiceDb();
    const v = getVoice(db, b.voiceId);
    if (!v || v.gameId !== gameId) return apiError(`no voice ${b.voiceId}`, 404);
    const voice = castByOwner(db, v.id);
    // The log names the cast voice, also one cast outside a round (null when the character has no rounds).
    return apiSuccess({ voice, log: writeCastingLog(db, questRoot(), gameId, v.characterId) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'voice cast POST failed', 500);
  }
}
