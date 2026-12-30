/**
 * Server-only: one named file as plain text, for the proof reader. Poof shows it and does not read it for itself:
 * nothing of it goes into another answer. Served only when the game names the file (`./named`), its name is not one
 * that holds secrets (`./secret`), it is inside one of the game's two folders (`resolveGameFile`: no links out, no
 * `..`, no folders) and its bytes are text. Always `text/plain`, never a page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apiError } from '@/lib/api-utils';
import type { ProofTextMeta } from '@/lib/floor/doorProof';
import { fileReader } from '@/lib/game-status/proof';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { gamePlaces, namedAs } from './named';
import { isSecretName } from './secret';

/** Shown whole up to here; a longer file shows this much of its beginning and of its end. */
export const WHOLE_BYTES = 256 * 1024;
export const HEAD_BYTES = 160 * 1024;
export const TAIL_BYTES = 64 * 1024;
export const TOO_BIG_BYTES = 512 * 1024 * 1024;

type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be';

/** By the bytes: no NUL and hardly any control characters. UTF-16 is told by its mark (PowerShell writes it). */
export function encodingOf(head: Buffer, tail: Buffer): Encoding | undefined {
  if (head[0] === 0xff && head[1] === 0xfe) return 'utf-16le';
  if (head[0] === 0xfe && head[1] === 0xff) return 'utf-16be';
  let odd = 0;
  for (const part of [head, tail]) {
    for (const b of part) {
      if (b === 0) return undefined;
      if (b < 32 && b !== 9 && b !== 10 && b !== 12 && b !== 13 && b !== 27) odd++;
    }
  }
  return odd > (head.length + tail.length) / 100 ? undefined : 'utf-8';
}

function read(abs: string, from: number, length: number): Buffer {
  const buf = Buffer.alloc(length), fd = fs.openSync(abs, 'r');
  try {
    return buf.subarray(0, fs.readSync(fd, buf, 0, length, from));
  } finally {
    fs.closeSync(fd);
  }
}

const decode = (bytes: Buffer, encoding: Encoding): string => new TextDecoder(encoding).decode(bytes);

/** Keep UTF-16 reads aligned and leave out any surrogate pair split by the cut. */
function trimWide(head: Buffer, tail: Buffer, encoding: 'utf-16le' | 'utf-16be', tailOffset: number): [Buffer, Buffer] {
  const unit = (bytes: Buffer, offset: number) => encoding === 'utf-16le' ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset);
  const end = head.length - head.length % 2;
  const start = tailOffset % 2;
  // The log may have been shortened since its size was read.
  const tailEnd = tail.length - (tailOffset + tail.length) % 2;
  const last = end >= 2 ? unit(head, end - 2) : 0;
  const first = tailEnd - start >= 2 ? unit(tail, start) : 0;
  return [
    head.subarray(0, last >= 0xd800 && last <= 0xdbff ? end - 2 : end),
    tail.subarray(first >= 0xdc00 && first <= 0xdfff ? start + 2 : start, Math.max(start, tailEnd)),
  ];
}

/** UTF-8 previews break at a nearby line where possible, and otherwise at a character boundary. */
function trimmed(head: Buffer, tail: Buffer): [Buffer, Buffer] {
  const last = head.lastIndexOf(10), first = tail.indexOf(10);
  let start = first >= 0 && first < tail.length / 2 ? first + 1 : 0;
  while (start < tail.length && (tail[start] & 0xc0) === 0x80) start++;
  let end = last > head.length / 2 ? last + 1 : head.length;
  // Never half a character: step back over the bytes of the one that does not end.
  if (end === head.length) { while (end > 0 && (head[end - 1] & 0xc0) === 0x80) end--; if (head[end - 1] >= 0xc0) end--; }
  return [head.subarray(0, end), tail.subarray(start)];
}

const mb = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`;
const NOT_NAMED = 'No proof or record of this game names this file, so it is not shown.';
const SECRET = 'This file\u2019s name is one that usually holds passwords or keys. Poof does not show it.';

export function proofText(game: FloorGame, asked: string | null): Response {
  const rel = asked?.trim() ?? '';
  if (!rel || rel.includes(':') || rel.includes('\0') || rel.split(/[\\/]+/).includes('..') || path.isAbsolute(rel)) return apiError('That is not a path inside the game\u2019s folder.', 400);
  if (isSecretName(rel)) return apiError(SECRET, 403);
  const { file, checks, gone } = namedAs(game, rel);
  if (!file) return gone ? apiError(`The file is no longer there: ${rel}`, 404) : apiError(NOT_NAMED, 404);
  const places = gamePlaces(game), at = resolveGameFile(game.id, rel, places);
  if (!at.ok) return apiError(at.error.error, at.error.status);
  const { abs, size, place } = at.data;
  // The names on disk are checked too, folders included: a short name or a link must not reach a secret.
  const root = place === 'pof' ? places.pofDir : places.gameRoot;
  if (isSecretName(path.relative(fs.realpathSync.native(root ?? ''), fs.realpathSync.native(abs)))) return apiError(SECRET, 403);
  if (size > TOO_BIG_BYTES) return apiError(`This file is too big to open here: ${mb(size)}.`, 413);
  const whole = size <= WHOLE_BYTES;
  let head = read(abs, 0, whole ? size : HEAD_BYTES), tail = whole ? Buffer.alloc(0) : read(abs, size - TAIL_BYTES, TAIL_BYTES);
  const encoding = encodingOf(head, tail);
  if (!encoding) return apiError('This file is not text, so Poof can not show it here.', 415);
  if (!whole) [head, tail] = encoding === 'utf-8' ? trimmed(head, tail) : trimWide(head, tail, encoding, size - TAIL_BYTES);
  const first = decode(head, encoding), body = first + decode(tail, encoding);
  const reader = fileReader(game.id, places);
  const changed = checks.map((c) => (c.file_size != null ? reader.content(c) : undefined)).filter((c) => c?.state === 'changed').pop();
  const meta: ProofTextMeta = {
    name: rel.split('/').pop() ?? rel, home: place === 'pof' ? 'poof' : 'game', size, modified: fs.statSync(abs).mtime.toISOString(),
    ...(whole ? {} : { cut: { at: first.length, omitted: size - head.length - tail.length } }), ...(changed ? { changed: changed.words } : {}),
  };
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'default-src \'none\'; sandbox',
      'Cache-Control': 'private, no-store', 'X-Poof-File': encodeURIComponent(JSON.stringify(meta)),
    },
  });
}
