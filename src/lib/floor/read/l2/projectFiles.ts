/**
 * Server-only: a game's project as `git` lists it: the tracked files and which of them name a word. `git` answers from
 * its index in tens of milliseconds where a walk of the tree takes seconds, and never lists build output. A game that
 * is not a git checkout (or a machine without git) answers undefined, which a page shows as "not searched", never as
 * "none". Answers are remembered for ten minutes per game folder.
 */
import { execFileSync } from 'node:child_process';

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

function remembered<T>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = make();
  if (cache.size > 400) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}

function git(root: string, args: string[]): string | undefined {
  try {
    return execFileSync('git', ['-C', root, '-c', 'core.quotepath=off', ...args], { encoding: 'utf8', timeout: 8000, windowsHide: true, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    // `git grep` exits 1 when nothing matches: an answer, not a failure.
    return e instanceof Error && 'status' in e && e.status === 1 ? '' : undefined;
  }
}

/** Tracked files matching the pathspecs, relative to the root. */
export function projectFiles(root: string | null, specs: readonly string[]): string[] | undefined {
  if (!root) return undefined;
  return remembered(`ls|${root}|${specs.join(' ')}`, () => git(root, ['ls-files', '--', ...specs])?.split('\n').filter(Boolean));
}

const SOURCES = ['*.gd', '*.tscn', '*.tres', '*.cs', '*.ts', '*.tsx', '*.js', '*.mjs', '*.json', '*.html', '*.css', '*.cfg', '*.toml', '*.yaml', '*.rs', '*.lua', '*.py', '*.h', '*.cpp', '*.ini'];

/** word -> the source files that contain it, for many words in one search; undefined = not searched. */
export function filesNaming(root: string | null, words: readonly string[]): Map<string, string[]> | undefined {
  const list = [...new Set(words)].filter((w) => w.length > 2).sort();
  if (!root || !list.length) return undefined;
  return remembered(`grep|${root}|${list.join('|')}`, () => {
    const out = git(root, ['grep', '-I', '-o', '-F', ...list.flatMap((w) => ['-e', w]), '--', ...SOURCES]);
    if (out === undefined) return undefined;
    const by = new Map<string, Set<string>>(list.map((w) => [w, new Set<string>()]));
    for (const line of out.split('\n')) {
      const at = line.lastIndexOf(':');
      if (at > 0) by.get(line.slice(at + 1))?.add(line.slice(0, at));
    }
    return new Map([...by].map(([k, v]) => [k, [...v].sort()]));
  });
}
