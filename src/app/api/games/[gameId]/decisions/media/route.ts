/**
 * `GET /api/games/[gameId]/decisions/media?ask=<id>&opt=<key>&n=<index>` — one image or clip of a decision option,
 * served ONLY when that ask file lists it (`resolveMedia`): the path comes from the ask file, never from the query,
 * and must be an existing png/jpg/webp/gif/mp4/webm file. Honours byte ranges so a clip can be scrubbed.
 */
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { isGameId } from '@/lib/games/registry';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { resolveMedia } from '@/lib/games/decisions/readDecisions';
import { fileResponse } from '@/lib/file-response';

type Ctx = { params: Promise<{ gameId: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isGameId(gameId)) return apiError('Unknown game', 404);
    const root = decisionsRootFor(gameId);
    if (!root) return apiError('no decision folder configured', 404);
    const q = req.nextUrl.searchParams;
    const r = resolveMedia(root, q.get('ask') ?? '', q.get('opt') ?? '', Number(q.get('n') ?? ''));
    if (!r.ok) return apiError(r.reason, r.status);
    return fileResponse(r.file, r.mime, req.headers.get('range'), { 'Cache-Control': 'private, max-age=30' });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'decisions media GET failed', 500);
  }
}
