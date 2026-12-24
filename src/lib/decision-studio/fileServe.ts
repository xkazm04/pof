/**
 * Server-only: serve one file from a game's Studio file area (`./fileArea.ts`). Used by
 * `GET /api/games/[gameId]/studio/file?path=<rel>` and by `GET .../studio/file/<rel...>` (the path form, so a spike
 * page's relative asset URLs resolve inside the area too).
 *
 * - The path is relative to `<explore root>`: `<explorationId>/<roundId>/<file>`. `..`, an absolute path and a file
 *   whose real path (links followed) leaves the area are 400; a missing file is 404.
 * - Only the types in `./fileKinds.ts`, at most 128 MB; the types a web build adds (wasm, sound, models, fonts, data)
 *   only from inside a round folder. Every answer carries `X-Content-Type-Options: nosniff` and
 *   `Access-Control-Allow-Origin: *` (a sandboxed spike's module scripts and textures are CORS loads from "null").
 * - A byte range is answered as that range, so a clip can be scrubbed.
 * - Active content carries the policy of `./spikePage.ts`: an opaque origin with no network beyond the option's own
 *   folder. `?play=1` (and any top-level navigation to a page) answers the wrapper that also keeps it there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apiError } from '@/lib/api-utils';
import { getOriginFromRequest } from '@/lib/constants';
import { fileResponse } from '@/lib/file-response';
import { fileStamp } from '@/lib/floor/read/deps';
import { resized } from '@/lib/floor/read/mediaResize';
import { MEDIA_WIDTHS } from '@/lib/floor/routes';
import { resolveInArea } from './fileArea';
import { ANYWHERE_TYPES, STUDIO_FILE_MAX_BYTES, STUDIO_FILE_TYPES } from './fileKinds';
import { SVG_CSP, folderUrlOf, pageCsp, pageUrlOf, wrapperCsp, wrapperHtml } from './spikePage';

export { STUDIO_FILE_MAX_BYTES, STUDIO_FILE_TYPES };

const PAGE = new Set(['.html', '.htm']);
const SCRIPT = new Set(['.js', '.mjs']);
const IN_ROUND = /^ex-[0-9a-f]+\/r-[0-9a-f]+\/.+/;

/** Stills that can be asked for smaller (`?w=`, one of the Floor Plan's `MEDIA_WIDTHS`), as a WebP copy. */
const STILL = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export interface ServeAsk {
  w?: string | null;
  range?: string | null;
  /** The address the request was sent to: the policy names the option's folder on it. */
  origin: string;
  /** `?play=1`, or the browser says this is a whole-window navigation. */
  play?: boolean;
}

/** What a file route asks with: the width, the byte range, its own address, and whether a whole page is wanted. */
export function serveAsk(req: { nextUrl: { searchParams: URLSearchParams }; headers: { get(name: string): string | null } }): ServeAsk {
  const q = req.nextUrl.searchParams;
  return {
    w: q.get('w'), range: req.headers.get('range'), origin: getOriginFromRequest(req),
    play: q.get('play') === '1' || req.headers.get('sec-fetch-dest') === 'document',
  };
}

export async function serveStudioFile(gameId: string, rel: string | null, ask: ServeAsk): Promise<Response> {
  if (rel === null || rel === '') return apiError('give ?path=<path relative to the Studio file area>', 400);
  const ext = path.extname(rel).toLowerCase();
  const type = STUDIO_FILE_TYPES[ext];
  const where = resolveInArea(gameId, rel);
  if (!where.ok) return apiError(where.error.error, where.error.status);
  if (!type) return apiError(`only ${Object.keys(STUDIO_FILE_TYPES).join(' ')} files are served`, 400);
  const unixRel = rel.replace(/\\/g, '/');
  if (!ANYWHERE_TYPES.has(ext) && !IN_ROUND.test(unixRel)) return apiError(`${ext} files are served only from inside an option's folder`, 400);
  const stat = await fs.promises.stat(where.data);
  if (!stat.isFile()) return apiError(`no file ${rel} in the file area`, 404);
  if (stat.size > STUDIO_FILE_MAX_BYTES) return apiError(`${rel} is larger than ${STUDIO_FILE_MAX_BYTES / (1024 * 1024)} MB`, 400);
  const headers: Record<string, string> = {
    'Cache-Control': 'private, max-age=60',
    'X-Content-Type-Options': 'nosniff',
    // A spike runs in an opaque origin ("null"), and module scripts, fetch() and WebGL textures are CORS requests:
    // without this a built game (Vite output: type="module" chunks) cannot load its own files. No credentials are
    // ever honoured, so this grants a framed spike read access to what its policy lets it ask for and nothing more.
    'Access-Control-Allow-Origin': '*',
    'Referrer-Policy': 'no-referrer',
    'X-DNS-Prefetch-Control': 'off',
  };
  // A page's address answers two different documents (itself in a frame, the wrapper in a window): never from a cache.
  if (PAGE.has(ext)) Object.assign(headers, { 'Cache-Control': 'no-store', Vary: 'Sec-Fetch-Dest' });
  if (PAGE.has(ext) || SCRIPT.has(ext)) {
    const folder = folderUrlOf(ask.origin, gameId, unixRel);
    if (PAGE.has(ext) && ask.play) {
      return new Response(wrapperHtml(pageUrlOf(ask.origin, gameId, unixRel)), {
        headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': wrapperCsp(folder) },
      });
    }
    headers['Content-Security-Policy'] = pageCsp(folder);
  }
  if (ext === '.svg') headers['Content-Security-Policy'] = SVG_CSP;
  const width = STILL.has(ext) ? MEDIA_WIDTHS.find((x) => String(x) === ask.w) : undefined;
  const small = width ? await resized(where.data, fileStamp(where.data), width) : undefined;
  if (small) return new Response(new Uint8Array(small), { status: 200, headers: { ...headers, 'Content-Type': 'image/webp', 'Content-Length': String(small.length) } });
  return fileResponse(where.data, type, ask.range ?? null, headers);
}
