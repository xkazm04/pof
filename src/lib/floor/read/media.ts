/**
 * Server-only: the Floor Plan's media serving (`GET /api/games/[gameId]/files/media?path=`). One file from the game's
 * two places (`resolveGameFile`: the game root first, then `~/.pof/games/<id>/`), by extension, with Range support so
 * audio and video seek without downloading the whole file.
 *
 * - Types: pictures, sounds, videos and 3D models (`mediaKind.ts` is the table); anything else is 400.
 * - Size cap: by kind (`MEDIA_LIMIT`); a larger file is 400.
 * - `..`, an absolute path and a link that leaves its root are 400; a file in neither place is 404.
 * - Range: one `bytes=a-b`, `bytes=a-` or `bytes=-n` range answers 206 with `Content-Range`; an unsatisfiable or
 *   malformed range answers 416 with `Content-Range: bytes * /<size>`; several ranges are served whole (200).
 * - Every answer: `Accept-Ranges: bytes`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=10`,
 *   `ETag` and `Last-Modified` from the file's time and size; `If-None-Match` / `If-Modified-Since` answer 304, and a
 *   Range whose `If-Range` names another version is served whole.
 * - `?v=` (a content version the page got with the model, `theme.ts` `artHeaders`): the answer is kept for good.
 * - `?w=` (one of `MEDIA_WIDTHS`): a still picture wider than that in its EXIF orientation is served as a WebP of that width (`./mediaResize`),
 *   for thumbnails; a GIF, a sound, a model or a smaller picture is served as it is. A video answers with a still of it
 *   (`./videoStill`), never with the video: 404 when no still can be made.
 */
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { apiError } from '@/lib/api-utils';
import { MEDIA_EXTENSIONS, MEDIA_LIMIT, mediaKind, mediaType } from '@/lib/floor/mediaKind';
import { MEDIA_WIDTHS } from '@/lib/floor/routes';
import { fileStamp } from './deps';
import { resized } from './mediaResize';
import { resolveGameFile, type PlacesDeps } from './places';
import { videoStill } from './videoStill';

export type ByteRange = { start: number; end: number };

/**
 * Parse a `Range` header against a file size: null = serve whole (no header, or several ranges, or another unit);
 * `'unsatisfiable'` = 416; else the inclusive byte range.
 */
export function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (!header) return null;
  const m = /^\s*bytes\s*=\s*(.+)$/i.exec(header);
  if (!m) return null;
  const spec = m[1].trim();
  if (spec.includes(',')) return null;
  const r = /^(\d*)\s*-\s*(\d*)$/.exec(spec);
  if (!r || (r[1] === '' && r[2] === '')) return 'unsatisfiable';
  if (size === 0) return 'unsatisfiable';
  if (r[1] === '') {
    const n = Number(r[2]);
    if (n === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(r[1]);
  const end = r[2] === '' ? size - 1 : Math.min(Number(r[2]), size - 1);
  if (start >= size || end < start) return 'unsatisfiable';
  return { start, end };
}

/** What else a request may say: `w`, `v` from the query, the conditional headers. */
export interface MediaAsk { w?: string | null; v?: string | null; ifNoneMatch?: string | null; ifModifiedSince?: string | null; ifRange?: string | null }

/** Stills that can be drawn smaller (a GIF may be animated, so it is served as it is). */
const STILL: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp']);

function unchanged(ask: MediaAsk, tag: string, modified: Date): boolean {
  if (ask.ifNoneMatch) return ask.ifNoneMatch.split(',').some((t) => t.trim().replace(/^W\//, '') === tag || t.trim() === '*');
  if (!ask.ifModifiedSince) return false;
  const since = Date.parse(ask.ifModifiedSince);
  return Number.isFinite(since) && Math.floor(modified.getTime() / 1000) * 1000 <= since;
}

/** Serve one media file of a game; `rel` is the `?path=` value. */
export async function serveMedia(gameId: string, rel: string | null, rangeHeader: string | null, deps: PlacesDeps = {}, ask: MediaAsk = {}): Promise<Response> {
  if (rel === null || rel.trim() === '') return apiError('give ?path=<path relative to the game folder or ~/.pof/games/<id>/>', 400);
  const type = mediaType(rel), kind = mediaKind(rel);
  if (!type) return apiError(`only ${MEDIA_EXTENSIONS.join(' ')} files are served`, 400);
  const found = resolveGameFile(gameId, rel, deps);
  if (!found.ok) return apiError(found.error.error, found.error.status);
  const { abs, size } = found.data;
  if (size > MEDIA_LIMIT[kind]) return apiError(`${rel} is larger than ${MEDIA_LIMIT[kind] / (1024 * 1024)} MB`, 400);
  const stamp = fileStamp(abs);
  const modified = fs.statSync(abs).mtime;
  const width = MEDIA_WIDTHS.find((w) => String(w) === ask.w);
  const small = width === undefined ? undefined : kind === 'video' ? await resized(abs, stamp, width, videoStill) : STILL.has(type) ? await resized(abs, stamp, width) : undefined;
  if (kind === 'video' && ask.w && !small) return apiError(`no still of ${rel} could be made (ffmpeg makes it)`, 404);
  const tag = `"${Buffer.from(`${stamp}${small ? `w${width}` : ''}`).toString('base64url')}"`;
  const headers: Record<string, string> = {
    'Content-Type': type,
    ETag: tag,
    'Last-Modified': modified.toUTCString(),
    'Accept-Ranges': 'bytes',
    'Cache-Control': ask.v ? 'private, max-age=31536000, immutable' : 'private, max-age=10',
    'X-Content-Type-Options': 'nosniff',
  };
  if (unchanged(ask, tag, modified)) return new Response(null, { status: 304, headers });
  if (small) {
    return new Response(new Uint8Array(small), { status: 200, headers: { ...headers, 'Content-Type': 'image/webp', 'Accept-Ranges': 'none', 'Content-Length': String(small.length) } });
  }
  const sameVersion = !ask.ifRange || ask.ifRange === tag || ask.ifRange === headers['Last-Modified'];
  const range = parseRange(sameVersion ? rangeHeader : null, size);
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
  }
  if (range === null) {
    const body = Readable.toWeb(fs.createReadStream(abs)) as ReadableStream<Uint8Array>;
    return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
  }
  const body = Readable.toWeb(fs.createReadStream(abs, { start: range.start, end: range.end })) as ReadableStream<Uint8Array>;
  return new Response(body, {
    status: 206,
    headers: { ...headers, 'Content-Length': String(range.end - range.start + 1), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` },
  });
}

/** Most files one look answers for. */
const STAMPS_MAX = 2000;

/** `[time:size, time]` of each named media file the page may be served; the others are left out. No file is read. */
export function mediaStamps(gameId: string, paths: readonly string[], deps: PlacesDeps = {}): Record<string, [string, number]> {
  const files: Record<string, [string, number]> = {};
  for (const rel of paths.slice(0, STAMPS_MAX)) {
    if (!mediaType(rel)) continue;
    const found = resolveGameFile(gameId, rel, deps);
    const st = found.ok ? fs.statSync(found.data.abs, { throwIfNoEntry: false }) : undefined;
    if (st) files[rel] = [`${st.mtimeMs}:${st.size}`, st.mtimeMs];
  }
  return files;
}
