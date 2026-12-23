/**
 * Server-only: one file on disk as an HTTP response that honours byte ranges, read as a stream. A media element seeks
 * with many small `Range` requests; only the asked bytes are read, so a long clip never holds the server or its memory.
 * The caller has already decided that the file may be served.
 */
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { parseRange } from '@/lib/voice/audioResponse';

export function fileResponse(file: string, contentType: string, rangeHeader: string | null, headers: Readonly<Record<string, string>>): Response {
  const size = fs.statSync(file).size;
  const base = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', ...headers };
  const r = parseRange(rangeHeader, size);
  if (r === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } });
  const body = Readable.toWeb(fs.createReadStream(file, r ?? undefined)) as ReadableStream<Uint8Array>;
  if (!r) return new Response(body, { status: 200, headers: { ...base, 'Content-Length': String(size) } });
  return new Response(body, {
    status: 206,
    headers: { ...base, 'Content-Range': `bytes ${r.start}-${r.end}/${size}`, 'Content-Length': String(r.end - r.start + 1) },
  });
}
