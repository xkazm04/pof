/**
 * Server-only: serve one file from a game's Studio file area (`./fileArea.ts`). Used by
 * `GET /api/games/[gameId]/studio/file?path=<rel>` and by `GET .../studio/file/<rel...>` (the path form, so a spike
 * page's relative asset URLs resolve inside the area too).
 *
 * - The path is relative to `<explore root>`: `<explorationId>/<roundId>/<file>`. `..`, an absolute path and a file
 *   whose real path (links followed) leaves the area are 400; a missing file is 404.
 * - Only the types below, at most 128 MB. Every answer carries `X-Content-Type-Options: nosniff` and
 *   `Access-Control-Allow-Origin: *` (a sandboxed spike's module scripts and textures are CORS loads from "null").
 * - Active content (html, js, svg) carries `Content-Security-Policy: sandbox allow-scripts`: opened directly or framed,
 *   it runs in an opaque origin and cannot reach the app (cookies, storage, same-origin APIs). The page frames spikes
 *   in `sandbox="allow-scripts"` iframes, the same rule as the engine host.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { apiError } from '@/lib/api-utils';
import { fileStamp } from '@/lib/floor/read/deps';
import { resized } from '@/lib/floor/read/mediaResize';
import { MEDIA_WIDTHS } from '@/lib/floor/routes';
import { resolveInArea } from './fileArea';

export const STUDIO_FILE_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
};
const ACTIVE = new Set(['.html', '.htm', '.js', '.mjs', '.svg']);
export const STUDIO_FILE_MAX_BYTES = 128 * 1024 * 1024;
export const SPIKE_CSP = 'sandbox allow-scripts';

/** Stills that can be asked for smaller (`?w=`, one of the Floor Plan's `MEDIA_WIDTHS`), as a WebP copy. */
const STILL = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export async function serveStudioFile(gameId: string, rel: string | null, w: string | null = null): Promise<Response> {
  if (rel === null || rel === '') return apiError('give ?path=<path relative to the Studio file area>', 400);
  const ext = path.extname(rel).toLowerCase();
  const type = STUDIO_FILE_TYPES[ext];
  const where = resolveInArea(gameId, rel);
  if (!where.ok) return apiError(where.error.error, where.error.status);
  if (!type) return apiError(`only ${Object.keys(STUDIO_FILE_TYPES).join(' ')} files are served`, 400);
  const stat = await fs.promises.stat(where.data);
  if (!stat.isFile()) return apiError(`no file ${rel} in the file area`, 404);
  if (stat.size > STUDIO_FILE_MAX_BYTES) return apiError(`${rel} is larger than ${STUDIO_FILE_MAX_BYTES / (1024 * 1024)} MB`, 400);
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Content-Length': String(stat.size),
    'Cache-Control': 'private, max-age=60',
    'X-Content-Type-Options': 'nosniff',
    // A spike runs in an opaque origin ("null"), and module scripts, fetch() and WebGL textures are CORS requests:
    // without this a built game (Vite output: type="module" chunks) cannot load its own files. No credentials are
    // ever honoured, so this grants a framed spike read access to its own round's files and nothing of the app's.
    'Access-Control-Allow-Origin': '*',
  };
  if (ACTIVE.has(ext)) headers['Content-Security-Policy'] = SPIKE_CSP;
  const width = STILL.has(ext) ? MEDIA_WIDTHS.find((x) => String(x) === w) : undefined;
  const small = width ? await resized(where.data, fileStamp(where.data), width) : undefined;
  if (small) return new Response(new Uint8Array(small), { status: 200, headers: { ...headers, 'Content-Type': 'image/webp', 'Content-Length': String(small.length) } });
  const body = Readable.toWeb(fs.createReadStream(where.data)) as ReadableStream<Uint8Array>;
  return new Response(body, { status: 200, headers });
}
