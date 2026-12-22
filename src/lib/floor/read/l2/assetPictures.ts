/**
 * Server-only: picture files on disk as an asset page reads them: the size, pixels, format and alpha a file's own
 * header states (no decoding), the pictures of a folder, and the newest copy Poof's per-game area kept of a picture
 * the game no longer holds. Read-only; a file nobody can read gives no facts, never a guess.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Picture } from '@/lib/floor/model/l2/asset';
import { dependOn, fileStamp } from '../deps';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { pofGameDir, resolveGameFile } from '../places';

const PICTURE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
export const isPicture = (file: string): boolean => PICTURE_EXT.has(path.posix.extname(file.replace(/\\/g, '/')).toLowerCase());

export interface HeaderFacts { format: string; w: number; h: number; alpha?: boolean }

function jpeg(b: Buffer): HeaderFacts | undefined {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { format: 'JPEG', h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), alpha: false };
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return undefined;
}

function webp(b: Buffer): HeaderFacts | undefined {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { format: 'WebP', w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), alpha: (b[20] & 0x10) !== 0 };
  if (kind === 'VP8 ') return { format: 'WebP', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, alpha: false };
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { format: 'WebP', w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1, alpha: ((bits >>> 28) & 1) === 1 };
  }
  return undefined;
}

/** Pixels, format and alpha from the first bytes of a PNG, JPEG, WebP or GIF; undefined when they are not there. */
export function headerFacts(b: Buffer): HeaderFacts | undefined {
  if (b.length >= 29 && b.readUInt32BE(0) === 0x89504e47) {
    const colour = b[25];
    return { format: 'PNG', w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: colour === 4 || colour === 6 || b.includes('tRNS', 29, 'latin1') };
  }
  if (b.length >= 10 && b.toString('latin1', 0, 3) === 'GIF') return { format: 'GIF', w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b);
  return undefined;
}

const facts = new Map<string, HeaderFacts | undefined>();

function readFacts(abs: string): { size: number; mtime: Date; facts?: HeaderFacts } | undefined {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) return undefined;
    const key = `${abs}|${st.size}|${st.mtimeMs}`;
    if (!facts.has(key)) {
      // A JPEG keeps its size after its metadata; the others state it in the first bytes.
      const buf = Buffer.alloc(Math.min(st.size, /\.jpe?g$/i.test(abs) ? 256 * 1024 : 1024));
      const fd = fs.openSync(abs, 'r');
      try { fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
      facts.set(key, headerFacts(buf));
    }
    return { size: st.size, mtime: st.mtime, facts: facts.get(key) };
  } catch {
    return undefined;
  }
}

/** `flash_pistol_1.png` -> `flash pistol 1`. */
export const fileWords = (rel: string): string => path.posix.basename(rel).replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || rel;

/** A game file as a picture, or undefined when the game holds no such file. `kept` marks a copy Poof kept. */
export function pictureOf(game: FloorGame, rel: string, name?: string, kept?: boolean): Picture | undefined {
  const at = resolveGameFile(game.id, rel, { gameRoot: game.root });
  if (!at.ok) return undefined;
  const f = readFacts(at.data.abs);
  if (!f) return undefined;
  return compact({
    path: rel, name: trunc(name, 600) ?? fileWords(rel), bytes: f.size, w: f.facts?.w || undefined, h: f.facts?.h || undefined, format: f.facts?.format,
    alpha: f.facts?.alpha, ...(kept ? { kept: true, at: f.mtime.toISOString().slice(0, 10) } : {}),
  }) as Picture;
}

/** The folder around a game picture: its picture files and its neighbour folders' (one level), relative paths. */
export function pictureFolder(game: FloorGame, rel: string): { here: string[]; near: string[] } {
  const none = { here: [], near: [] };
  const at = resolveGameFile(game.id, rel, { gameRoot: game.root });
  if (!at.ok) return none;
  const dir = path.posix.dirname(rel.replace(/\\/g, '/'));
  const absDir = path.dirname(at.data.abs);
  const list = (abs: string) => { try { return fs.readdirSync(abs, { withFileTypes: true }); } catch { return []; } };
  const entries = list(absDir);
  const here = entries.filter((e) => e.isFile() && isPicture(e.name)).map((e) => path.posix.join(dir, e.name));
  const near: string[] = [];
  const look = (abs: string, relDir: string) => { for (const e of list(abs)) if (e.isFile() && isPicture(e.name)) near.push(path.posix.join(relDir, e.name)); };
  for (const e of entries) if (e.isDirectory()) look(path.join(absDir, e.name), path.posix.join(dir, e.name));
  const up = path.posix.dirname(dir);
  if (dir !== '.' && up !== '.') {
    for (const e of list(path.dirname(absDir))) {
      if (e.isDirectory() && e.name !== path.posix.basename(dir)) look(path.join(path.dirname(absDir), e.name), path.posix.join(up, e.name));
      else if (e.isFile() && isPicture(e.name)) near.push(path.posix.join(up, e.name));
    }
  }
  const order = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
  return { here: here.sort(order), near: near.sort(order) };
}

const AREA_CAP = 40_000;
const areas = new Map<string, { dirs: string[]; stamp: string; files: string[] }>();
/** A folder's stamp changes when a file or folder in it comes or goes. */
const foldersStamp = (dirs: readonly string[]): string => dirs.map(fileStamp).join('|');

/** Every file of Poof's per-game area (relative paths), listed again only when one of its folders has changed. */
export function keptFiles(gameId: string): string[] {
  let dir: string;
  try { dir = pofGameDir(gameId); } catch { return []; }
  const depend = (dirs: readonly string[]) => dependOn(`area:${dir}`, () => foldersStamp(dirs));
  const known = areas.get(dir);
  if (known && foldersStamp(known.dirs) === known.stamp) { depend(known.dirs); return known.files; }
  const files: string[] = [];
  const dirs: string[] = [];
  const stamps: string[] = [];
  const walk = (abs: string, rel: string) => {
    if (files.length >= AREA_CAP) return;
    dirs.push(abs);
    stamps.push(fileStamp(abs));
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(abs, e.name), r);
      else if (e.isFile()) files.push(r);
    }
  };
  walk(dir, '');
  areas.set(dir, { dirs, stamp: stamps.join('|'), files });
  depend(dirs);
  return files;
}

/** How many path segments two paths share from the end. */
export function sharedTail(a: string, b: string): number {
  const x = a.toLowerCase().split('/').reverse();
  const y = b.toLowerCase().split('/').reverse();
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  return n;
}

/** The copy Poof kept of a picture the game no longer holds: same file name, closest folders, newest first. */
export function keptCopy(game: FloorGame, named: string): Picture | undefined {
  const rel = named.replace(/\\/g, '/');
  const hits = keptFiles(game.id).map((f) => ({ f, tail: sharedTail(f, rel) })).filter((x) => x.tail > 0);
  if (!hits.length) return undefined;
  const best = Math.max(...hits.map((x) => x.tail));
  const pictures = hits.filter((x) => x.tail === best).slice(0, 40).map((x) => pictureOf(game, x.f, fileWords(rel), true)).filter((p): p is Picture => p !== undefined);
  return pictures.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || a.path.localeCompare(b.path))[0];
}
