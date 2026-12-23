/**
 * `GET /api/games/[gameId]/thoughts/[id]/file?path=<relative path>` - one picture or audio file a thought made, for the
 * hall's package review. Until the merge the files live in the thought's own worktree; after it (or when the worktree
 * is gone) the path is read from the game's folder. A `session` thought has no worktree; a path its game folder does
 * not hold is read from Poof's folder for the game (concepts and captures, `~/.pof/games/<id>/`). Docs: `docs/architecture/dispatch.md`.
 *
 * The path must be relative, no "..", inside the root after `path.resolve` AND after
 * following links; only `.png .jpg .jpeg .webp .gif .mp3 .wav .ogg .m4a`, at most 16 MB. Unknown thought, game or
 * file: 404.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { getRunState, getThought } from '@/lib/dispatch/thoughtStore';
import { pofGameDir } from '@/lib/floor/read/places';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

const TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
};
const MAX_BYTES = 16 * 1024 * 1024;

function inside(root: string, p: string): boolean {
  const rel = path.relative(root, p);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId, id } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const thought = getThought(gameId, id);
    if (!thought) return apiError(`no thought ${id} for ${gameId}`, 404);

    const rel = req.nextUrl.searchParams.get('path') ?? '';
    if (!rel || path.isAbsolute(rel) || path.win32.isAbsolute(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
      return apiError('path must be relative to the thought\'s worktree', 400);
    }
    if (rel.split(/[\\/]/).includes('..')) return apiError('the path leaves the folder ("..")', 400);
    const type = TYPES[path.extname(rel).toLowerCase()];
    if (!type) return apiError(`only ${Object.keys(TYPES).join(' ')} files are served`, 400);

    const worktree = getRunState(gameId, id)?.worktree;
    let root = worktree && fs.existsSync(worktree) ? worktree : gameRootFor(gameId);
    if (thought.worker === 'session' && !(root && fs.existsSync(path.resolve(root, rel)))) root = pofGameDir(gameId);
    if (!root) return apiError(noGameRootReason(gameId), 404);
    const abs = path.resolve(root, rel);
    if (!inside(root, abs)) return apiError('the path leaves the folder', 400);
    let real: string;
    let realRoot: string;
    try {
      realRoot = await fs.promises.realpath(root);
      real = await fs.promises.realpath(abs);
    } catch {
      return apiError(`no file ${rel} for thought ${id}`, 404);
    }
    if (!inside(realRoot, real)) return apiError('the path leaves the folder (through a link)', 400);
    const stat = await fs.promises.stat(real);
    if (!stat.isFile()) return apiError(`no file ${rel} for thought ${id}`, 404);
    if (stat.size > MAX_BYTES) return apiError(`${rel} is larger than ${MAX_BYTES / (1024 * 1024)} MB`, 400);

    const body = Readable.toWeb(fs.createReadStream(real)) as ReadableStream<Uint8Array>;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(stat.size), 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'thought file GET failed', 500);
  }
}
