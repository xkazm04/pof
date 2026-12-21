/**
 * Server-only: the Floor Plan's media serving (`GET /api/games/[gameId]/files/media?path=`). One file from the game's
 * two places (`resolveGameFile`: the game root first, then `~/.pof/games/<id>/`), by extension, with Range support so
 * audio and video seek without downloading the whole file.
 *
 * - Types: images (`.png .jpg .jpeg .webp .gif`), audio (`.mp3 .ogg .wav`), video (`.mp4 .webm`); anything else is 400.
 * - Size cap: `MEDIA_MAX_BYTES` (64 MB); a larger file is 400 (the media route serves clips and stills, not builds).
 * - `..`, an absolute path and a link that leaves its root are 400; a file in neither place is 404.
 * - Range: one `bytes=a-b`, `bytes=a-` or `bytes=-n` range answers 206 with `Content-Range`; an unsatisfiable or
 *   malformed range answers 416 with `Content-Range: bytes * /<size>`; several ranges are served whole (200).
 * - Every answer: `Accept-Ranges: bytes`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=300`,
 *   `ETag` and `Last-Modified` from the file's time and size; `If-None-Match` / `If-Modified-Since` answer 304, and a
 *   Range whose `If-Range` names another version is served whole.
 * - `?v=` (a content version the page got with the model, `theme.ts` `artHeaders`): the answer is kept for good.
 * - `?w=` (one of `MEDIA_WIDTHS`): a still picture wider than that is served as a WebP of that width (`./mediaResize`),
 *   for thumbnails; a GIF, audio, video or a smaller picture is served as it is.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { apiError } from '@/lib/api-utils';
import { MEDIA_WIDTHS } from '@/lib/floor/routes';
import { fileStamp } from './deps';
import { resized } from './mediaResize';
import { resolveGameFile, type PlacesDeps } from './places';

export const MEDIA_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};
export const MEDIA_MAX_BYTES = 64 * 1024 * 1024;

/** The type for a path's extension, or undefined when the media route does not serve it. */
export function mediaTypeOf(rel: string): string | undefined {
  return MEDIA_TYPES[path.extname(rel).toLowerCase()];
}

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
  const type = mediaTypeOf(rel);
  if (!type) return apiError(`only ${Object.keys(MEDIA_TYPES).join(' ')} files are served`, 400);
  const found = resolveGameFile(gameId, rel, deps);
  if (!found.ok) return apiError(found.error.error, found.error.status);
  const { abs, size } = found.data;
  if (size > MEDIA_MAX_BYTES) return apiError(`${rel} is larger than ${MEDIA_MAX_BYTES / (1024 * 1024)} MB`, 400);
  const stamp = fileStamp(abs);
  const modified = fs.statSync(abs).mtime;
  const width = MEDIA_WIDTHS.find((w) => String(w) === ask.w);
  const small = width !== undefined && STILL.has(type) ? await resized(abs, stamp, width) : undefined;
  const tag = `"${Buffer.from(`${stamp}${small ? `w${width}` : ''}`).toString('base64url')}"`;
  const headers: Record<string, string> = {
    'Content-Type': type,
    ETag: tag,
    'Last-Modified': modified.toUTCString(),
    'Accept-Ranges': 'bytes',
    'Cache-Control': ask.v ? 'private, max-age=31536000, immutable' : 'private, max-age=300',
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
