/**
 * `GET /api/studio/[gameId]/threads/[slug]/file?path=<rel>` - a text file from the thread's worktree for doc/code
 * cards: `{ path, text, truncated }` (max 400 KB, text only; the path is worktree-relative, no `..`, no absolute,
 * real path re-checked inside the worktree). `&diff=1[&base=<ref>][&path=<rel>]` - the `git diff <base>...HEAD`
 * text instead (base defaults to the game's Studio base, i.e. against the merge-base with it). Read-only. A thread
 * without a worktree (the inbox) 404.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { readWorktreeText, worktreeDiff } from '@/lib/studio/board/fileRead';
import { routeThread } from '@/lib/studio/board/routeThread';

type Ctx = { params: Promise<{ gameId: string; slug: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, slug } = await ctx.params;
    const t = routeThread(gameId, slug);
    if (!t.ok) return t.response;
    if (!t.thread.worktree) return apiError(`thread ${slug} has no worktree`, 404);
    const q = req.nextUrl.searchParams;
    const rel = q.get('path') ?? undefined;
    if (q.get('diff') === '1') {
      const r = await worktreeDiff(t.thread.worktree, q.get('base') || t.game.studio!.base, rel || undefined);
      return r.ok ? apiSuccess(r.file) : apiError(r.reason, r.status);
    }
    if (!rel) return apiError('path is required', 400);
    const r = readWorktreeText(t.thread.worktree, rel);
    return r.ok ? apiSuccess(r.file) : apiError(r.reason, r.status);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'studio file GET failed', 500);
  }
}
