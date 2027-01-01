/**
 * Server-only: what a file was when a check or an asset named it, and whether it still is. Its size, modified time and
 * content hash, and the game's commit, are stored with the row (`@/lib/game-status`); they are compared on every read.
 * This answers whether the content moved, never whether the verdict did: the two are reported apart.
 *
 * Hashing is bounded: the same size and time is unchanged without reading the file, a file over `HASH_MAX_BYTES` is
 * never read, a hash is kept by path, size and time, and one read or write hashes at most its budget.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gitHeadOf } from '@/lib/games/godot/readEvidence';
import { repoOf } from './combat/history';
import { dayWords } from './derive';
import { dependOn, dependOnFile, dependOnNow } from './deps';
import { resolveGameFile, type FileHome, type PlacesDeps } from './places';

export const HASH_MAX_BYTES = 64 * 1024 * 1024;
/** The most one page read hashes; what is left is compared on the next read, since hashes are kept. */
export const READ_BUDGET_BYTES = 128 * 1024 * 1024;
/** The most one write hashes (an import of many large files). */
export const WRITE_BUDGET_BYTES = 2 * 1024 * 1024 * 1024;
const KEPT_MAX = 20_000;
const CHUNK = 1024 * 1024;

export interface Budget { left: number }
export interface Print { size: number; mtime: number; hash: string | null }

const kept = new Map<string, string>();

/** The hash of a file as it is at this size and time; undefined when it is too large, over the budget or unreadable. */
function hashOf(abs: string, size: number, mtime: number, budget: Budget): string | undefined {
  if (size > HASH_MAX_BYTES) return undefined;
  const key = `${abs}\u0000${size}\u0000${mtime}`;
  const had = kept.get(key);
  if (had) return had;
  if (size > budget.left) return undefined;
  budget.left -= size;
  try {
    const sum = createHash('sha256'), buf = Buffer.allocUnsafe(Math.min(CHUNK, size || 1)), fd = fs.openSync(abs, 'r');
    try {
      for (let n = fs.readSync(fd, buf); n > 0; n = fs.readSync(fd, buf)) sum.update(buf.subarray(0, n));
    } finally {
      fs.closeSync(fd);
    }
    const hash = sum.digest('hex');
    if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value as string);
    kept.set(key, hash);
    return hash;
  } catch {
    return undefined;
  }
}

/** The file as it is now, to store with a row. `known`: the print already stored, whose hash still holds at the same size and time. */
export function printOf(abs: string, budget: Budget, known?: Print): Print | undefined {
  try {
    const st = fs.statSync(abs), size = st.size, mtime = Math.floor(st.mtimeMs);
    const same = known && known.size === size && known.mtime === mtime ? known.hash : null;
    return { size, mtime, hash: same ?? hashOf(abs, size, mtime, budget) ?? null };
  } catch {
    return undefined;
  }
}

/** The game's commit, read only; null when the folder is no git repository or git does not answer. */
export const commitOf = (root: string | null | undefined): string | null => (root ? gitHeadOf(root) : null);

/** The commit a game is at, watched before it is read. A copy that keeps no log of its commits moves its index instead. */
export function headWatched(root: string): string | null {
  dependOnFile(path.join(root, '.git'));
  const repo = repoOf(root), log = repo && path.join(repo.gitDir, 'logs', 'HEAD');
  if (repo && log) for (const f of [path.join(repo.gitDir, 'HEAD'), log, ...(fs.existsSync(log) ? [] : [path.join(repo.gitDir, 'index')])]) dependOnFile(f);
  const head = gitHeadOf(root);
  // There are commits and git named none: it was too slow. That is not an answer to keep.
  if (!head && log && fs.existsSync(log)) dependOnNow('head');
  return head;
}

export type ContentState = 'unchanged' | 'changed' | 'missing' | 'not-known' | 'too-large';
export interface Content { state: ContentState; words: string }

/** A row's stored print: the columns `file_*`, and when they were taken. */
export interface Stored {
  path: string; home: FileHome | null; size: number | null; mtime: number | null; hash: string | null; at: string | null;
}

let pending = 0;

/** Whether the file a row named is still what it was. `verb`: what was done to it then ("checked", "imported"). */
export function contentSince(gameId: string, was: Stored, places: PlacesDeps, budget: Budget, verb: string, find: typeof resolveGameFile = resolveGameFile): Content {
  if (was.size === null || was.mtime === null) return { state: 'not-known', words: `Not known: what the file was when it was ${verb} was not stored.` };
  // Looked for where it was, so a copy of the same name in the other folder does not stand in for it.
  const f = find(gameId, was.path, was.home === 'poof' ? { gameRoot: null, pofDir: places.pofDir } : places);
  if (!f.ok || (was.home && (f.data.place === 'pof' ? 'poof' : 'game') !== was.home)) return { state: 'missing', words: `the file is not there: ${was.path}` };
  const st = fs.statSync(f.data.abs), mtime = Math.floor(st.mtimeMs);
  const when = was.at ? ` on ${dayWords(was.at)}` : '';
  const unchanged: Content = { state: 'unchanged', words: `${was.path} is as it was when it was ${verb}${when}.` };
  const changed: Content = { state: 'changed', words: `${was.path} changed since it was ${verb}: ${verb}${when}, file changed on ${dayWords(new Date(mtime).toISOString())}.` };
  if (st.size !== was.size) return changed;
  if (mtime === was.mtime) return unchanged;
  if (st.size > HASH_MAX_BYTES) return { state: 'too-large', words: `${was.path} is too large to compare; its date changed since it was ${verb}${when}.` };
  if (!was.hash) return { state: 'not-known', words: `Not known: the date of ${was.path} changed, and its content was not stored.` };
  const now = hashOf(f.data.abs, st.size, mtime, budget);
  if (now) return now === was.hash ? unchanged : changed;
  // Not compared on this read: an answer that must not be kept, so the next request looks again.
  dependOn(`uncompared:${f.data.abs}`, () => String(++pending));
  return { state: 'not-known', words: `Not known yet: ${was.path} has not been compared on this read.` };
}
