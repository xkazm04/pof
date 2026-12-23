/**
 * `GET /api/games/[gameId]/art/media?round=<r>&image=<base>` — one image of an art round, served ONLY when the round
 * folder holds it (directly or under `img/`), looked up by base name from the folder listing (`resolveArtMedia`);
 * the path never comes from the query.
 */
import fs from 'node:fs';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getGame, isBuiltInGameId } from '@/lib/games/registry';
import { resolveArtMedia } from '@/lib/games/art/readArtRounds';
import { fileResponse } from '@/lib/file-response';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isBuiltInGameId(gameId)) return apiError('Unknown game', 404);
    const q = req.nextUrl.searchParams;
    const r = resolveArtMedia(getGame(gameId), q.get('round') ?? '', q.get('image') ?? '');
    if (!r.ok) return apiError(r.reason, r.status);
    // Asked for every time and answered 304 while the file is the same, so a replaced picture is never shown old.
    const st = fs.statSync(r.file);
    const headers = { 'Cache-Control': 'private, no-cache', ETag: `"${st.mtimeMs}-${st.size}"` };
    if (req.headers.get('if-none-match') === headers.ETag) return new Response(null, { status: 304, headers });
    return fileResponse(r.file, r.mime, req.headers.get('range'), headers);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'art media GET failed', 500);
  }
}
