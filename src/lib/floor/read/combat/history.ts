/**
 * Server-only: when a file of the game last changed, as the game's own history says it. Never the time of the copy on this
 * disk. `null` when history can not say: no git, a shallow copy, a file that is not committed or differs from its commit.
 * Git is only asked to read (no hooks, no monitor, no index write), and an answer is kept while the file and the history
 * are as they were. A route asks for all its files first (`primeDates`, which does not hold the server); `changedAt` then
 * answers from what is kept, and asks by itself only for what was not.
 */
import fs from 'node:fs';
import path from 'node:path';
import { dependOnFile, fileStamp } from '../deps';
import { askLater, askNow } from './gitAsk';

/** The most file names one command line takes. */
const AT_ONCE = 60;
const kept = new Map<string, { stamp: string; iso: string | null }>();

export interface Repo { top: string; gitDir: string }

/** The checkout `root` lies in (`.git` is a file in a worktree). */
export function repoOf(root: string): Repo | undefined {
  for (let top = path.resolve(root); ; top = path.dirname(top)) {
    const at = path.join(top, '.git');
    const st = fs.statSync(at, { throwIfNoEntry: false });
    if (st?.isDirectory()) return { top, gitDir: at };
    if (st) {
      const to = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(at, 'utf8'))?.[1];
      return to ? { top, gitDir: path.resolve(top, to) } : undefined;
    }
    if (top === path.dirname(top)) return undefined;
  }
}

/** What one file's answer is kept by, or undefined when history can not say anything of it. */
function look(root: string, rel: string) {
  const repo = repoOf(root);
  const name = path.posix.normalize(rel.replace(/\\/g, '/'));
  if (!repo || fs.existsSync(path.join(repo.gitDir, 'shallow')) || /^(\.\.(\/|$)|\/|[a-z]:)/i.test(name)) return undefined;
  const watched = [path.join(root, name), path.join(repo.gitDir, 'index'), path.join(repo.gitDir, 'logs', 'HEAD')];
  const within = path.relative(repo.top, path.resolve(root)).replace(/\\/g, '/');
  return { name, watched, prefix: within ? `${within}/` : '', key: `${root}\u0000${name}`, stamp: watched.map(fileStamp).join('|') };
}

function keep(key: string, stamp: string, iso: string | null): void {
  if (kept.size > 2000) kept.clear();
  kept.set(key, { stamp, iso });
}

/** Ask git once a checkout for every file not already known, without blocking. What fails is left to `changedAt`. */
export async function primeDates(files: { root: string | null; rel: string }[]): Promise<void> {
  const by = new Map<string, Map<string, NonNullable<ReturnType<typeof look>>>>();
  for (const { root, rel } of files) {
    try {
      const file = root ? look(root, rel) : undefined;
      if (root && file && kept.get(file.key)?.stamp !== file.stamp) by.set(root, (by.get(root) ?? new Map()).set(file.name, file));
    } catch { /* `changedAt` answers for this one */ }
  }
  await Promise.all([...by].map(async ([root, wanted]) => {
    const all = [...wanted.values()];
    for (let from = 0; from < all.length; from += AT_ONCE) {
      const some = all.slice(from, from + AT_ONCE);
      try {
        const said = await askLater(root, some.map((f) => f.name), some[0].prefix);
        for (const f of some) keep(f.key, f.stamp, said.get(f.name) ?? null);
      } catch { /* one odd name must not cost the others: `changedAt` asks them one by one */ }
    }
  }));
}

export function changedAt(root: string | null, rel: string): string | null {
  if (!root) return null;
  try {
    const file = look(root, rel);
    if (!file) return null;
    for (const f of file.watched) dependOnFile(f);
    const hit = kept.get(file.key);
    if (hit?.stamp === file.stamp) return hit.iso;
    const iso = askNow(root, [file.name], file.prefix).get(file.name) ?? null;
    keep(file.key, file.stamp, iso);
    return iso;
  } catch { return null; }
}
