/**
 * `GET /api/games/[gameId]/art/media?round=<r>&image=<base>` — one image of an art round, served ONLY when the round
 * folder holds it (directly or under `img/`), looked up by base name from the folder listing (`resolveArtMedia`);
 * the path never comes from the query.
 */
import fs from 'node:fs';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { resolveArtMedia } from '@/lib/games/art/readArtRounds';
import { audioResponse } from '@/lib/voice/audioResponse';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    const q = req.nextUrl.searchParams;
    const r = resolveArtMedia(getGame(gameId), q.get('round') ?? '', q.get('image') ?? '');
    if (!r.ok) return apiError(r.reason, r.status);
    const res = audioResponse(fs.readFileSync(r.file), r.mime, req.headers.get('range'), 'private, max-age=60');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'art media GET failed', 500);
  }
}
