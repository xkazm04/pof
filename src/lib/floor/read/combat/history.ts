/**
 * Server-only: when a file of the game last changed, as the game's own history says it. Never the time of the copy on this
 * disk. `null` when history can not say: no git, a shallow copy, a file that is not committed or differs from its commit.
 * Git is only asked to read (no hooks, no monitor, no index write), and an answer is kept while the file and the history
 * are as they were.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dependOnFile, fileStamp } from '../deps';

const GIT_MS = 8000;
const QUIET = ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'log.showSignature=false'];
const kept = new Map<string, { stamp: string; iso: string | null }>();

/** The git folder of the checkout `root` lies in (`.git` is a file in a worktree). */
function gitDirOf(root: string): string | undefined {
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    const at = path.join(dir, '.git');
    const st = fs.statSync(at, { throwIfNoEntry: false });
    if (st?.isDirectory()) return at;
    if (st) {
      const to = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(at, 'utf8'))?.[1];
      return to ? path.resolve(dir, to) : undefined;
    }
    if (dir === path.dirname(dir)) return undefined;
  }
}

const git = (root: string, args: string[]): string =>
  execFileSync('git', [...QUIET, '-C', root, ...args], { encoding: 'utf8', timeout: GIT_MS, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function ask(root: string, rel: string): string | null {
  if (git(root, ['status', '--porcelain', '--', rel])) return null;
  const at = git(root, ['log', '-1', '--format=%cI', '--', rel]);
  return at ? new Date(at).toISOString() : null;
}

export function changedAt(root: string | null, rel: string): string | null {
  if (!root) return null;
  try {
    const gitDir = gitDirOf(root);
    if (!gitDir || fs.existsSync(path.join(gitDir, 'shallow'))) return null;
    const watched = [path.join(root, rel), path.join(gitDir, 'index'), path.join(gitDir, 'logs', 'HEAD')];
    for (const f of watched) dependOnFile(f);
    const key = `${root}\u0000${rel}`, stamp = watched.map(fileStamp).join('|');
    const hit = kept.get(key);
    if (hit?.stamp === stamp) return hit.iso;
    const iso = ask(root, rel);
    if (kept.size > 400) kept.clear();
    kept.set(key, { stamp, iso });
    return iso;
  } catch { return null; }
}
