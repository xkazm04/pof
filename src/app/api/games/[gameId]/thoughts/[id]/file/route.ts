/**
 * `GET /api/games/[gameId]/thoughts/[id]/file?path=<relative path>` - one picture or audio file a thought made, for the
 * hall's package review. Until the merge the files live in the thought's own worktree; after it (or when the worktree
 * is gone) the path is read from the game's folder. A `session` thought has no worktree; a path its game folder does
 * not hold is read from Poof's folder for the game (concepts and captures, `~/.pof/games/<id>/`). Docs: `docs/architecture/dispatch.md`.
 *
 * The path must be relative, no "..", inside the root after `path.resolve` AND after
 * following links; only `.png .jpg .jpeg .webp .gif .mp3 .wav .ogg .m4a`, at most 16 MB. Unknown thought, game or
 * file: 404. The rules are `findThoughtFile` (`@/lib/dispatch/thoughtFiles`). `v` (the file's stamp) is not read: it
 * makes the address of a replaced file a new one, so an open page asks for it.
 */
import fs from 'node:fs';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { findThoughtFile, thoughtFolders } from '@/lib/dispatch/thoughtFiles';
import { getRunState, getThought } from '@/lib/dispatch/thoughtStore';
import { pofGameDir } from '@/lib/floor/read/places';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const thought = getThought(gameId, id);
    if (!thought) return apiError(`no thought ${id} for ${gameId}`, 404);

    const folders = thoughtFolders({ worker: thought.worker, worktree: getRunState(gameId, id)?.worktree }, gameRootFor(gameId), pofGameDir(gameId));
    if (!folders.length) return apiError(noGameRootReason(gameId), 404);
    const file = findThoughtFile(folders, req.nextUrl.searchParams.get('path') ?? '');
    if (!file.ok) return apiError(file.error.status === 404 ? `${file.error.error} for thought ${id}` : file.error.error, file.error.status);

    const body = Readable.toWeb(fs.createReadStream(file.data.abs)) as ReadableStream<Uint8Array>;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': file.data.type, 'Content-Length': String(file.data.size), 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'thought file GET failed', 500);
  }
}
