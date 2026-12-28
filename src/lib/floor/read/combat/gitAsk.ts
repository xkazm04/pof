/**
 * Server-only: asking git when several files of one checkout last changed, with three reads for all of them: what differs from
 * its commit, what the last commit holds, and one walk of the history until every file has its newest commit. The walk of
 * several files can show a commit of a side a merge dropped; such a commit did not make the content the file has, and that
 * file alone is then asked for by itself.
 *
 * `runNow` and `runLater` take any other questions to git the same way: only reading, with a time limit (`../gameHistory`).
 */
import { execFileSync, spawn } from 'node:child_process';

const GIT_MS = 8000;
const QUIET = ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'log.showSignature=false'];
const OTHER = 'other';

/** One git command; `seen` takes output as it comes and says when there is enough. */
export interface Step { args: string[]; seen?: (chunk: string) => boolean }
type Answers = Map<string, string | null>;

/** Reads `log --raw -z`: the newest commit of each wanted file. `want`: repo path -> the content it has now. */
function logScan(want: Map<string, string | undefined>) {
  const found = new Map<string, string>();
  let rest = '', date = '', made: string | undefined;
  return {
    found,
    feed(chunk: string): boolean {
      const tokens = (rest + chunk).split('\0');
      rest = tokens.pop() ?? '';
      for (let t of tokens) {
        if (made !== undefined) {
          if (want.has(t) && !found.has(t)) found.set(t, made === (want.get(t) ?? '') ? new Date(date).toISOString() : OTHER);
          made = undefined;
          continue;
        }
        if (t.startsWith('\u0001')) {
          const end = t.indexOf('\n');
          date = t.slice(1, end < 0 ? undefined : end);
          t = end < 0 ? '' : t.slice(end);
        }
        t = t.replace(/^\n+/, '');
        const parents = /^:*/.exec(t)![0].length;
        if (!parents) continue;
        const sha = t.slice(parents).split(' ')[2 * parents + 1] ?? '';
        made = /^0+$/.test(sha) ? '' : sha;
      }
      return found.size === want.size;
    },
  };
}

/** `rels` are relative to the folder git runs in; `prefix` is that folder within the checkout, `''` or ending in `/`. */
function* plan(rels: string[], prefix: string): Generator<Step, Answers, string> {
  const out: Answers = new Map(rels.map((r) => [r, null]));
  const status = yield { args: ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', ...rels] };
  const dirty = new Set(status.split('\0').map((e) => e.slice(3)));
  const clean = rels.filter((r) => !dirty.has(prefix + r));
  if (!clean.length) return out;
  const listed = yield { args: ['ls-files', '-s', '-z', '--full-name', '--', ...clean] };
  const now = new Map(listed.split('\0').flatMap((e) => {
    const m = /^\d+ ([0-9a-f]+) \d\t([\s\S]+)$/.exec(e);
    return m ? [[m[2], m[1]] as const] : [];
  }));
  const scan = logScan(new Map(clean.map((r) => [prefix + r, now.get(prefix + r)])));
  yield { args: ['log', '--format=%x01%cI', '--raw', '-z', '--no-abbrev', '--no-renames', '--no-relative', '--diff-merges=combined', '--', ...clean], seen: scan.feed };
  for (const rel of clean) {
    const at = scan.found.get(prefix + rel);
    if (at !== OTHER) { out.set(rel, at ?? null); continue; }
    const own = (yield { args: ['log', '-1', '--format=%cI', '--', rel] }).trim();
    out.set(rel, own ? new Date(own).toISOString() : null);
  }
  return out;
}

const full = (root: string, args: string[]) => [...QUIET, '-C', root, ...args];

/** Answers the questions one after the other, holding the server. Throws when git is missing, fails or takes too long. */
export function runNow<T>(root: string, steps: Generator<Step, T, string>): T {
  let step = steps.next();
  while (!step.done) {
    const { args, seen } = step.value;
    const text = execFileSync('git', full(root, args), { encoding: 'utf8', timeout: GIT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    seen?.(text);
    step = steps.next(text);
  }
  return step.value;
}

export const askNow = (root: string, rels: string[], prefix: string): Answers => runNow(root, plan(rels, prefix));

/** One command without holding the server; it is stopped as soon as `seen` has enough. */
function run(root: string, { args, seen }: Step): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', full(root, args), { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: GIT_MS });
    const parts: string[] = [];
    let enough = false;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (enough) return;
      if (!seen) parts.push(chunk);
      else if (seen(chunk)) { enough = true; child.kill(); resolve(''); }
    });
    child.on('error', reject);
    child.on('close', (code) => { if (!enough) { if (code === 0) resolve(parts.join('')); else reject(new Error(`git ${args[0]} did not finish`)); } });
  });
}

/** `runNow` without holding the server. */
export async function runLater<T>(root: string, steps: Generator<Step, T, string>): Promise<T> {
  let step = steps.next();
  while (!step.done) step = steps.next(await run(root, step.value));
  return step.value;
}

export const askLater = (root: string, rels: string[], prefix: string): Promise<Answers> => runLater(root, plan(rels, prefix));
