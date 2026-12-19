/**
 * Where the new game goes, and the two refusals: a non-empty existing folder, and any folder inside the
 * Poof copy that holds this CLI (the user's game must live in its own folder with its own git).
 */
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/** `standard/` (this file is `standard/packages/start/src/target.ts`). */
export const STANDARD_DIR = resolve(HERE, '..', '..', '..');

/** The git work tree holding `standard/` (the nearest ancestor with a `.git`), else `standard/` itself. */
export function findPoofRoot(from: string = STANDARD_DIR): string {
  let d = resolve(from);
  for (;;) {
    if (existsSync(join(d, '.git'))) return d;
    const up = dirname(d);
    if (up === d) return resolve(from);
    d = up;
  }
}

/** The real path of `p`, or of its nearest existing ancestor with the missing tail appended. */
function realish(p: string): string {
  const abs = resolve(p);
  const tail: string[] = [];
  let d = abs;
  while (!existsSync(d)) {
    const up = dirname(d);
    if (up === d) return abs;
    tail.unshift(d.slice(up.length).replace(/^[\\/]+/, ''));
    d = up;
  }
  try {
    return join(realpathSync.native(d), ...tail);
  } catch {
    return abs;
  }
}

const norm = (p: string): string => {
  const r = realish(p);
  const trimmed = r.length > parse(r).root.length ? r.replace(/[\\/]+$/, '') : r;
  return process.platform === 'win32' ? trimmed.toLowerCase() : trimmed;
};

/** Whether `child` is `parent` or inside it (symlinks and, on Windows, case resolved). */
export function isInside(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent);
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep);
}

export type TargetCheck = { ok: true; dir: string; exists: boolean } | { ok: false; reason: string };

/** `dir` given = resolve it from `cwd`; else `<home>/poof-games/<slug>`. */
export function resolveTarget(opts: { dir?: string; cwd: string; home: string; slug: string }): string {
  return opts.dir !== undefined ? resolve(opts.cwd, opts.dir) : join(opts.home, 'poof-games', opts.slug);
}

export function checkTarget(dir: string, poofRoot: string): TargetCheck {
  if (isInside(dir, poofRoot)) {
    return {
      ok: false,
      reason: `${dir} is inside the Poof copy (${poofRoot}). A game lives in its own folder with its own git; pick a folder outside it (the default is ~/poof-games/<name>).`,
    };
  }
  if (!existsSync(dir)) return { ok: true, dir, exists: false };
  if (!statSync(dir).isDirectory()) return { ok: false, reason: `${dir} exists and is a file, not a folder` };
  const entries = readdirSync(dir);
  if (entries.length > 0) {
    return {
      ok: false,
      reason: `${dir} already exists and is not empty (${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}). Nothing was changed; choose another --name or --dir.`,
    };
  }
  return { ok: true, dir, exists: true };
}
