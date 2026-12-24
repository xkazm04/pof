/* eslint-disable no-console -- a CLI: printing is its output */
// Per-CLI scoped gate: typecheck the whole project (fast, isolates contract breaks), then lint and test ONLY the files
// this CLI changed vs HEAD (new files included), so foreign in-progress work on the shared tree does not fail this
// CLI's gate. Every tool's own exit code counts: a tool that crashed or never started is a red, not an empty result.
//   npm run check:scoped
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { toolPath } from './tool-path.mjs';

const LINTABLE = /\.(tsx?|mjs|cjs|jsx?)$/;
/** The files vitest.config.ts collects. */
const TEST = /^(src\/.*\.test\.tsx?|e2e\/.*\.test\.ts)$/;

/** name -> [program, fixed arguments, print as it runs]. Paths, not npx: no shell, so a space in a file name is safe. `node` = one of `tool-path.mjs`. */
const TOOLS = {
  tsc: ['node', ['tsc', '--noEmit'], false],
  diff: ['git', ['diff', '--name-only', '--diff-filter=d', '-z', 'HEAD'], false],
  untracked: ['git', ['ls-files', '--others', '--exclude-standard', '-z'], false],
  eslint: ['node', ['eslint', '--no-warn-ignored'], true],
  vitest: ['node', ['vitest', 'run'], true],
  memory: [process.execPath, ['scripts/fleet-memory-cap.mjs'], true],
};

/** @param {string} name @param {string[]} args */
function runTool(name, args) {
  const [program, fixed, show] = TOOLS[name];
  let exe = program, first = fixed;
  try { if (program === 'node') [exe, first] = [process.execPath, [toolPath(fixed[0]), ...fixed.slice(1)]]; }
  catch (e) { return { status: null, stdout: '', stderr: e instanceof Error ? e.message : String(e) }; }
  const r = spawnSync(exe, [...first, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: show ? 'inherit' : 'pipe' });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr || r.error?.message || '' };
}

/**
 * The gate. Returns the exit code.
 * @param {{ run?: (name: string, args: string[]) => { status: number | null, stdout: string, stderr?: string }, log?: (line: string) => void }} [io]
 */
export function scopedCheck({ run = runTool, log = console.error } = {}) {
  const red = (what, r) => { log(`scoped-check: ${what}\n${`${r.stdout}\n${r.stderr ?? ''}`.trim() || `(no output, exit ${r.status})`}`); return 1; };

  const tsc = run('tsc', []);
  if (tsc.status !== 0) return red('TypeScript did not pass', tsc);

  const changed = [];
  for (const name of ['diff', 'untracked']) {
    const r = run(name, []);
    if (r.status !== 0) return red('git could not list the changed files', r);
    changed.push(...r.stdout.split(/[\0\n]/).filter(Boolean));
  }
  const lint = changed.filter((f) => LINTABLE.test(f));
  const tests = changed.filter((f) => TEST.test(f));
  if (lint.length && run('eslint', lint).status !== 0) { log('scoped-check: lint failed'); return 1; }
  if (tests.length && run('vitest', tests).status !== 0) { log('scoped-check: a test failed'); return 1; }

  // Artifact-level cap on the shared fleet memory: CLAUDE.md caps each session's append AND the file, and only the first
  // is visible per commit. The check reads the file, not the edit; a red here names the one-command remedy.
  if (run('memory', []).status !== 0) return 1;
  log(`scoped-check: OK (${lint.length} file(s) linted, ${tests.length} test file(s) run)`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(scopedCheck({ log: console.log }));
}
