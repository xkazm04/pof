/**
 * The Poof file area the council may write into, and the guards that keep client-supplied paths
 * inside it. Outputs land in `<dir of the DB>/games/<gameId>/explore/...` (`~/.pof/games/` by
 * default); an `outDir` from a request is not trusted: it must resolve inside that root, with no
 * symlink escape. Context refs may also live in a known game folder; a file that by its name holds secrets is never one,
 * because a ref is sent to the models.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { isSecretName } from '@/lib/floor/read/proof/secret';
import type { Result } from '@/types/result';

/** `<dir of the DB>/games`: the root every council `outDir` must live under. */
export function fileAreaRoot(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return path.join(path.dirname(resolveDbPath(env)), 'games');
}

function key(p: string): string {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** True when `child` is strictly inside `parent` (not equal to it). */
export function isStrictlyInside(parent: string, child: string): boolean {
  const rel = path.relative(key(parent), key(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** The deepest existing ancestor's real path, with the missing tail re-appended. */
function realish(p: string): string {
  let cur = path.resolve(p);
  const tail: string[] = [];
  while (!fs.existsSync(cur)) {
    const up = path.dirname(cur);
    if (up === cur) break;
    tail.unshift(path.basename(cur));
    cur = up;
  }
  let real = cur;
  try {
    real = fs.realpathSync.native(cur);
  } catch {
    /* keep the lexical path */
  }
  return path.join(real, ...tail);
}

/** Accept `outDir` only when it is absolute and lies inside the file area root (after resolving links). */
export function checkOutDir(outDir: unknown, root: string = fileAreaRoot()): Result<string, string> {
  if (typeof outDir !== 'string' || outDir.trim() === '') return { ok: false, error: 'outDir (an absolute folder) is required' };
  if (!path.isAbsolute(outDir)) return { ok: false, error: `outDir must be an absolute path inside ${root}` };
  const resolved = path.resolve(outDir);
  if (!isStrictlyInside(root, resolved)) return { ok: false, error: `outDir must be inside the Poof file area ${root}; refused ${resolved}` };
  if (!isStrictlyInside(realish(root), realish(resolved))) {
    return { ok: false, error: `outDir resolves (through a link) outside the Poof file area ${root}; refused` };
  }
  return { ok: true, data: resolved };
}

/** Accept refs only when each is an absolute existing file inside one of `roots` whose name does not say it holds secrets. */
export function checkRefs(refs: unknown, roots: readonly string[]): Result<string[], string> {
  if (refs === undefined) return { ok: true, data: [] };
  if (!Array.isArray(refs)) return { ok: false, error: 'brief.refs must be an array of absolute file paths' };
  const out: string[] = [];
  for (const r of refs) {
    if (typeof r !== 'string' || !path.isAbsolute(r)) return { ok: false, error: `brief.refs: "${String(r)}" is not an absolute path` };
    const resolved = path.resolve(r);
    // `.env::$DATA` opens `.env` on Windows under a name no rule knows.
    if (process.platform === 'win32' && resolved.slice(2).includes(':')) return { ok: false, error: `brief.refs: ${resolved} is not a plain file name` };
    const real = realish(resolved);
    const root = roots.map(realish).find((x) => isStrictlyInside(x, real));
    if (root === undefined) {
      return { ok: false, error: `brief.refs: ${resolved} is outside the Poof file area and every known game folder` };
    }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return { ok: false, error: `brief.refs: ${resolved} is not a file on disk` };
    // The real name (a link or a Windows short name can hide it), and the one that was given.
    if (isSecretName(path.relative(root, real)) || isSecretName(path.basename(resolved))) {
      return { ok: false, error: `brief.refs: ${resolved} is not sent to a model: its name says it holds secrets` };
    }
    out.push(resolved);
  }
  return { ok: true, data: out };
}
