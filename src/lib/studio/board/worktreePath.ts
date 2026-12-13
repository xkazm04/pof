/**
 * Server-only (fs): the ONE path door for a Studio thread's worktree (spark game-cockpit Phase B). Every path a
 * session names (doc/code/diff cards, ask media, ready media, the file route) is worktree-relative and resolved
 * here: no absolute path, no `..` segment, no NUL, and the real path (symlinks followed) must stay inside the
 * worktree's real path. A string result is the reason the path is refused.
 */
import fs from 'node:fs';
import path from 'node:path';

/** A git ref a diff card may name as its base (branch, tag, sha); never an option (`-`) or a range. */
export const GIT_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
export const isGitRef = (s: string): boolean => GIT_REF.test(s) && !s.includes('..') && !s.endsWith('/') && !s.endsWith('.lock');

/** The lexical half: the absolute path `rel` names inside `worktree`, or the reason it cannot. */
export function lexicalWorktreePath(worktree: string, rel: string): string | { refused: string } {
  if (typeof rel !== 'string' || rel.trim() === '') return { refused: 'the path is empty' };
  if (rel.includes('\0')) return { refused: 'the path holds a NUL byte' };
  if (path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.startsWith('\\') || rel.startsWith('/')) {
    return { refused: `${rel} is absolute; name a path relative to the thread's worktree` };
  }
  const parts = rel.split(/[\\/]+/);
  if (parts.includes('..')) return { refused: `${rel} climbs out with ..` };
  if (parts[0] === '.git') return { refused: `${rel} is inside .git` };
  const abs = path.resolve(worktree, ...parts);
  const back = path.relative(worktree, abs);
  if (back === '' || back.startsWith('..') || path.isAbsolute(back)) return { refused: `${rel} is not inside the worktree` };
  return abs;
}

/** An EXISTING file inside the worktree (real path re-checked), or the reason it is refused. */
export function resolveWorktreeFile(worktree: string, rel: string): { ok: true; file: string; size: number } | { ok: false; reason: string } {
  const abs = lexicalWorktreePath(worktree, rel);
  if (typeof abs !== 'string') return { ok: false, reason: abs.refused };
  let realRoot: string;
  let real: string;
  try { realRoot = fs.realpathSync(worktree); } catch { return { ok: false, reason: 'the thread worktree is not on disk' }; }
  try { real = fs.realpathSync(abs); } catch { return { ok: false, reason: `${rel} is not in the worktree` }; }
  const back = path.relative(realRoot, real);
  if (back === '' || back.startsWith('..') || path.isAbsolute(back)) return { ok: false, reason: `${rel} resolves outside the worktree` };
  const st = fs.statSync(real);
  if (!st.isFile()) return { ok: false, reason: `${rel} is not a file` };
  return { ok: true, file: real, size: st.size };
}
