/**
 * `GET /api/games/[gameId]/files/image?asset=<id>` or `?path=<relative path>` - one image from the game's own folder,
 * for the Floor Plan's views (`ViewImageRefSchema`: `{ asset }` | `{ path }`). The only route that serves game files,
 * and it serves images only. Docs: `docs/architecture/project-status.md`.
 *
 * - The game must resolve (`resolveGame`) and have a root on disk (`gameRootFor`); otherwise 404.
 * - `asset` is looked up in `gs_assets` for this game: its `path`, else its id (an asset id is its repo-relative path).
 *   An unknown asset is 404.
 * - `path` must be relative: an absolute path or one that leaves the root after `path.resolve` is 400, and so is a
 *   file whose real path (symlinks followed) is outside the root's real path.
 * - Only `.png .jpg .jpeg .webp .gif`, at most 8 MB; anything else is 400. A missing file is 404.
 * - Answers the bytes with the type's `Content-Type` and `Cache-Control: private, max-age=300`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/api-utils';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { getStatusDb } from '@/lib/game-status/statusDb';

type Ctx = { params: Promise<{ gameId: string }> };

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
};
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** True when `p` is strictly inside `root` (both absolute, same normalisation). */
function inside(root: string, p: string): boolean {
  const rel = path.relative(root, p);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);

    const q = req.nextUrl.searchParams;
    const asset = q.get('asset');
    const given = q.get('path');
    if ((asset === null) === (given === null)) return apiError('give exactly one of ?asset=<id> or ?path=<relative path>', 400);

    let rel: string;
    if (asset !== null) {
      const row = getStatusDb().prepare('SELECT id, path FROM gs_assets WHERE game_id = ? AND id = ?').get(gameId, asset) as
        { id: string; path: string | null } | undefined;
      if (!row) return apiError(`no asset ${JSON.stringify(asset)} for ${gameId}`, 404);
      rel = row.path ?? row.id;
    } else {
      rel = given as string;
      if (!rel || path.isAbsolute(rel) || path.win32.isAbsolute(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
        return apiError('path must be relative to the game folder', 400);
      }
    }

    if (rel.split(/[\\/]/).includes('..')) return apiError('the path leaves the game folder ("..")', 400);
    const type = IMAGE_TYPES[path.extname(rel).toLowerCase()];
    if (!type) return apiError(`only ${Object.keys(IMAGE_TYPES).join(' ')} images are served`, 400);

    const root = gameRootFor(gameId);
    if (root === null) return apiError(noGameRootReason(gameId), 404);
    const abs = path.resolve(root, rel);
    if (!inside(root, abs)) return apiError('the path leaves the game folder', 400);

    let real: string;
    let realRoot: string;
    try {
      realRoot = await fs.promises.realpath(root);
      real = await fs.promises.realpath(abs);
    } catch {
      return apiError(`no file ${rel} in ${gameId}`, 404);
    }
    if (!inside(realRoot, real)) return apiError('the path leaves the game folder (through a link)', 400);
    const stat = await fs.promises.stat(real);
    if (!stat.isFile()) return apiError(`no file ${rel} in ${gameId}`, 404);
    if (stat.size > IMAGE_MAX_BYTES) return apiError(`${rel} is larger than ${IMAGE_MAX_BYTES / (1024 * 1024)} MB`, 400);

    const body = Readable.toWeb(fs.createReadStream(real)) as ReadableStream<Uint8Array>;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(stat.size), 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'image GET failed', 500);
  }
}
