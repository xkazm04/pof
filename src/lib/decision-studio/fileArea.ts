/**
 * Server-only: the Decision Studio's file area, `<dir of the DB>/games/<gameId>/explore/` (`~/.pof/games/<id>/explore/`
 * by default, `POF_DB_PATH`'s folder in tests). Media and spike pages live here, never in the game repo.
 *
 * Layout: `<explore>/<explorationId>/<roundId>/<files>`; a variant's `files` are relative to its round folder.
 *
 * Every path that comes from outside is checked twice: lexically (relative, no `..`, stays inside after
 * `path.resolve`) and on disk (the file's real path, links followed, is inside the area's real path).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { isSecretName } from '@/lib/floor/read/proof/secret';
import { logger } from '@/lib/logger';
import { gameRootFor } from '@/lib/games/gameRoot';
import { isWellFormedGameId } from '@/lib/games/types';
import type { Result } from '@/types/result';

/** Studio ids (`ex-`, `r-`, `v-`, `rq-` + hex) are the only folder names the service makes. */
const ID_RE = /^[a-z]{1,3}-[0-9a-f]{8,32}$/;

/** `<db dir>/games/<gameId>/explore`, absolute. Throws on a malformed game id (callers check it first). */
export function exploreRoot(gameId: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  if (!isWellFormedGameId(gameId)) throw new Error(`not a game id: ${JSON.stringify(gameId)}`);
  return path.join(path.dirname(path.resolve(resolveDbPath(env))), 'games', gameId, 'explore');
}

/** The folder of one round. Ids are checked so a forged id cannot walk out of the area. */
export function roundDir(gameId: string, explorationId: string, roundId: string): string {
  if (!ID_RE.test(explorationId) || !ID_RE.test(roundId)) throw new Error('malformed exploration or round id');
  return path.join(exploreRoot(gameId), explorationId, roundId);
}

/** True when `p` is strictly inside `root` (both absolute, same normalisation). */
export function isInside(root: string, p: string): boolean {
  const rel = path.relative(root, p);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function isAbsoluteAnywhere(p: string): boolean {
  return path.isAbsolute(p) || path.win32.isAbsolute(p) || path.posix.isAbsolute(p) || p.startsWith('\\');
}

/** Refuses an empty, absolute or `..` path; answers the lexically resolved absolute path under `base`. */
export function lexicalInside(base: string, rel: string): Result<string, string> {
  if (typeof rel !== 'string' || rel.trim() === '') return { ok: false, error: 'path is required' };
  if (rel.includes('\0')) return { ok: false, error: 'path must not contain NUL' };
  if (isAbsoluteAnywhere(rel)) return { ok: false, error: 'path must be relative to the file area' };
  if (rel.split(/[\\/]/).includes('..')) return { ok: false, error: 'the path leaves the file area ("..")' };
  const abs = path.resolve(base, rel);
  if (!isInside(base, abs)) return { ok: false, error: 'the path leaves the file area' };
  return { ok: true, data: abs };
}

/**
 * Resolve a path relative to the game's explore root to an existing file's real path, or refuse:
 * `..`, an absolute path, and a file whose real path (links followed) is outside the area are refused (`status` 400);
 * a missing file is 404.
 */
export function resolveInArea(gameId: string, rel: string): Result<string, { error: string; status: 400 | 404 }> {
  const root = exploreRoot(gameId);
  const lex = lexicalInside(root, rel);
  if (!lex.ok) return { ok: false, error: { error: lex.error, status: 400 } };
  let realRoot: string;
  let real: string;
  try {
    realRoot = fs.realpathSync(root);
    real = fs.realpathSync(lex.data);
  } catch {
    return { ok: false, error: { error: `no file ${rel} in the file area`, status: 404 } };
  }
  if (!isInside(realRoot, real)) return { ok: false, error: { error: 'the path leaves the file area (through a link)', status: 400 } };
  return { ok: true, data: real };
}

/** True when an existing `rel` (relative to `dir`) is a regular file whose real path stays inside `dir`. */
export function fileInsideDir(dir: string, rel: string): boolean {
  const lex = lexicalInside(dir, rel);
  if (!lex.ok) return false;
  try {
    const real = fs.realpathSync(lex.data);
    return isInside(fs.realpathSync(dir), real) && fs.statSync(real).isFile();
  } catch {
    return false;
  }
}

// ── copyFrom: bring files the agent made elsewhere into a round folder ────────────────────────────────────────

/** Folders never copied out of a source tree (build caches, VCS). */
const SKIP_DIRS = new Set(['node_modules', '.git', '.vite', '.cache', '__pycache__']);
export const COPY_MAX_FILES = 500;
export const COPY_MAX_BYTES = 256 * 1024 * 1024;

/** The real roots a copy source may live in: the game's folder (when it has one) and the game's explore area. */
export function copySourceRoots(gameId: string): string[] {
  const roots: string[] = [];
  const game = gameRootFor(gameId);
  for (const r of [game, exploreRoot(gameId)]) {
    if (!r) continue;
    try { roots.push(fs.realpathSync(r)); } catch { /* not on disk: not a root */ }
  }
  return roots;
}

/**
 * Copy each absolute `sources` entry (a file, or a folder whose CONTENTS are copied) into `destDir`, regular files only
 * (links are skipped, `SKIP_DIRS` are not entered). Every source must resolve (real path) inside one of `allowedRoots`.
 * Answers the copied files relative to `destDir`, `index.html` first when there is one.
 *
 * What is copied is served to the page, so a name that usually holds secrets (`@/lib/floor/read/proof/secret`) is
 * refused when asked for by itself, and left behind (and named in `skipped`) inside a folder.
 */
export function copyInto(sources: readonly string[], destDir: string, allowedRoots: readonly string[]): Result<string[], string> & { skipped?: string[] } {
  const skipped: string[] = [];
  const plan: { from: string; rel: string; size: number }[] = [];
  let bytes = 0;
  for (const src of sources) {
    if (typeof src !== 'string' || !path.isAbsolute(src)) return { ok: false, error: `copyFrom entries must be absolute paths; got ${JSON.stringify(src)}` };
    let real: string;
    // A colon after the drive names a stream of another file (`.env::$DATA`).
    if (process.platform === 'win32' && src.slice(2).includes(':')) return { ok: false, error: `copyFrom: ${src} is not a plain file or folder name` };
    try { real = fs.realpathSync(src); } catch { return { ok: false, error: `copyFrom: ${src} does not exist` }; }
    if (!allowedRoots.some((r) => real === r || isInside(r, real))) {
      return { ok: false, error: `copyFrom: ${src} is outside the game folder and the Studio file area` };
    }
    const root = allowedRoots.find((r) => real === r || isInside(r, real))!;
    // The long name too: Windows answers to a short one (`SECRET~1.JSO`) that the rule does not know.
    const long = fs.realpathSync.native(real);
    if (isSecretName(path.relative(root, real)) || isSecretName(path.basename(long))) {
      return { ok: false, error: `copyFrom: ${src} is not copied: its name says it holds secrets, and what is copied here is shown on a page` };
    }
    const st = fs.statSync(real);
    if (st.isFile()) {
      plan.push({ from: real, rel: path.basename(real), size: st.size });
      bytes += st.size;
    } else if (st.isDirectory()) {
      const walk = (dir: string, prefix: string): string | null => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const from = path.join(dir, ent.name);
          const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
          if (ent.isDirectory()) {
            if (SKIP_DIRS.has(ent.name)) continue;
            if (isSecretName(path.relative(root, from))) { skipped.push(`${rel}/`); continue; }
            const err = walk(from, rel);
            if (err) return err;
          } else if (ent.isFile()) {
            if (isSecretName(path.relative(root, from))) { skipped.push(rel); continue; }
            const size = fs.statSync(from).size;
            plan.push({ from, rel, size });
            bytes += size;
            if (plan.length > COPY_MAX_FILES) return `copyFrom: more than ${COPY_MAX_FILES} files`;
          }
          // Links and other entries are skipped: a link could point anywhere.
        }
        return null;
      };
      const err = walk(real, '');
      if (err) return { ok: false, error: err };
    }
    if (plan.length > COPY_MAX_FILES) return { ok: false, error: `copyFrom: more than ${COPY_MAX_FILES} files` };
    if (bytes > COPY_MAX_BYTES) return { ok: false, error: `copyFrom: more than ${COPY_MAX_BYTES / (1024 * 1024)} MB` };
  }
  const seen = new Set<string>();
  for (const p of plan) {
    // Windows keeps one file for `A.png` and `a.png`.
    const name = p.rel.toLowerCase();
    if (seen.has(name)) return { ok: false, error: `copyFrom: two sources both give ${p.rel}` };
    seen.add(name);
  }
  for (const p of plan) {
    const to = path.join(destDir, ...p.rel.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(p.from, to);
  }
  const rels = plan.map((p) => p.rel).sort((a, b) => a.localeCompare(b));
  const entry = rels.indexOf('index.html');
  if (entry > 0) rels.unshift(...rels.splice(entry, 1));
  if (skipped.length === 0) return { ok: true, data: rels };
  logger.warn(`[studio] copyFrom left out ${skipped.length} name(s) that usually hold secrets: ${skipped.join(', ')}`);
  if (rels.length === 0) return { ok: false, error: `copyFrom: nothing to copy; left out as secrets: ${skipped.join(', ')}` };
  return { ok: true, data: rels, skipped };
}
