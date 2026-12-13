/**
 * `GET /api/games/[gameId]/nights/[night]/media?lane=<laneId>&n=<index>` — one image, clip or text take of a night
 * page lane, served ONLY when that night's lanes.json lists it (`resolveNightMedia`): the page's encoded copy
 * `v/<media id>.<ext>` when there is one, else the entry's `src`. The path never comes from the query. Honours byte
 * ranges so a clip can be scrubbed.
 */
import fs from 'node:fs';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getGame, isGameId } from '@/lib/games/registry';
import { resolveNightMedia } from '@/lib/games/nights/readNights';
import { audioResponse } from '@/lib/voice/audioResponse';

type Ctx = { params: Promise<{ gameId: string; night: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, night } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    const q = req.nextUrl.searchParams;
    const n = q.get('n');
    const r = resolveNightMedia(getGame(gameId), night, q.get('lane') ?? '', n === null || n === '' ? NaN : Number(n));
    if (!r.ok) return apiError(r.reason, r.status);
    const res = audioResponse(fs.readFileSync(r.file), r.mime, req.headers.get('range'), 'private, max-age=30');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'night media GET failed', 500);
  }
}
