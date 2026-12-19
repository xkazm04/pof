/**
 * The new game's own git: `git init`, `git add -A`, one commit, all with `cwd` = the new folder.
 * Git being absent or refusing (no identity configured, say) is a warning, never a failure: the game still plays.
 */
import { spawnSync } from 'node:child_process';

/**
 * Variables that point git at some OTHER repository. A hook or a parent git process may have set them
 * (a pre-commit hook running the tests sets GIT_DIR and GIT_INDEX_FILE); left in, `git add -A` would
 * stage into that repository instead of the new game's. They are dropped for every call here.
 */
const REPO_LOCATION_VARS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_NAMESPACE',
];

export function gitEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const k of Object.keys(env)) if (REPO_LOCATION_VARS.includes(k.toUpperCase())) delete env[k];
  return env;
}

export type GitResult = { ok: true } | { ok: false; missing: boolean; step: string; detail: string };

export interface GitOptions {
  /** The git executable (tests pass a missing one). */
  bin?: string;
  env?: NodeJS.ProcessEnv;
}

export function initGameRepo(dir: string, message: string, opts: GitOptions = {}): GitResult {
  const bin = opts.bin ?? 'git';
  const env = gitEnv(opts.env ?? process.env);
  const steps: [string, string[]][] = [
    ['git init', ['init', '-q']],
    ['git add -A', ['add', '-A']],
    ['git commit', ['commit', '-q', '-m', message]],
  ];
  for (const [step, args] of steps) {
    const r = spawnSync(bin, args, { cwd: dir, env, encoding: 'utf8', windowsHide: true });
    if (r.error !== undefined) {
      const missing = (r.error as NodeJS.ErrnoException).code === 'ENOENT';
      return { ok: false, missing, step, detail: missing ? `${bin} was not found on PATH` : r.error.message };
    }
    if (r.status !== 0) return { ok: false, missing: false, step, detail: `${r.stderr ?? ''}${r.stdout ?? ''}`.trim() || `exit ${r.status}` };
  }
  return { ok: true };
}

/** The warning printed when git did not finish; the game is created either way. */
export function gitWarning(r: Extract<GitResult, { ok: false }>, dir: string): string {
  if (r.missing) {
    return `warning: git is not installed, so the game has no history yet. It still plays. Install git (https://git-scm.com), then run "git init" in ${dir}.`;
  }
  return `warning: ${r.step} failed in ${dir}, so the game has no first commit. It still plays. Git said:\n${r.detail
    .split('\n')
    .map((l) => `    ${l}`)
    .join('\n')}`;
}
