/**
 * Server-only: the picture of a character small enough to be a face beside its name. The production names a character
 * by any of its files, often a sprite sheet: a strip of poses shows its first pose, a sheet of many rows and columns
 * says nothing at 46 px and is left out (its record shows it whole). Told apart by the picture's own size and, for a
 * large one, by a file name that says what it animates (a large portrait stays a portrait).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { FloorGame } from '../game';
import { imagePath } from '../l0/snapshotAreas';
import { resolveGameFile } from '../places';

export interface Face { image?: string; /** The picture is a row of poses: show its first one. */ strip?: boolean }

/** A PNG's width and height from its header; nothing for another format or an unreadable file. */
function pngSize(file: string): [number, number] | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(24);
    if (fs.readSync(fd, b, 0, 24, 0) < 24 || b.toString('latin1', 1, 4) !== 'PNG') return undefined;
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  } catch { return undefined; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

const MOVES = /(?:^|[_-])(?:walk|run|idle|attack|acts?|hit|death|die|cast|dodge|roll|anim|sheet|rotation)s?(?=[_.-]|$)/i;

/** What a picture of this size and name is: a face, a row of poses, or a sheet of them. */
export function faceKind([w, h]: readonly [number, number], name: string): 'face' | 'strip' | 'sheet' {
  if (Math.min(w, h) >= 500 && MOVES.test(name)) return 'sheet';
  return w / h >= 2.4 ? 'strip' : 'face';
}

export function faceOf(game: FloorGame, image: unknown): Face {
  const rel = imagePath(game, image);
  if (!rel) return {};
  // The file the media route serves: the game's folder first, then Poof's own area for the game.
  const at = resolveGameFile(game.id, rel, { gameRoot: game.root });
  const size = at.ok ? pngSize(at.data.abs) : undefined;
  const kind = size ? faceKind(size, path.basename(rel)) : 'face';
  return kind === 'sheet' ? {} : { image: rel, ...(kind === 'strip' ? { strip: true } : {}) };
}
