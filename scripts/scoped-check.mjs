// The gate of one change: typecheck the whole project (fast, isolates contract breaks), lint the files changed vs HEAD (new files
// included), and run the tests that change can break: every test that imports a changed file, however far away, names one, or
// lists the source tree itself, since no import leads to those. Prints failures and totals only.
// Every tool's own exit code counts: a tool that crashed or never started is a red, not an empty result.
//   npm run check:scoped
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { toolPath } from './tool-path.mjs';

const LINTABLE = /\.(tsx?|mjs|cjs|jsx?)$/;
/** The files vitest.config.ts collects. */
const TEST = /^src\/.*\.test\.tsx?$/;
/** A test with one of these lists files by itself: a change can break it without any import between the two. */
const READS_TREE = /\b(readdirSync|globSync|ls-files)\b/;
/** Names too common to say which file a test means. */
const COMMON_NAME = /^(index|route|page|layout|types)\.\w+$/;
/** From this share of the suite on, all of it is run: it costs little more, and nothing is left out. */
const ALL_FROM = 1 / 3;

/** name -> [program, fixed arguments, print as it runs]. Paths, not npx: no shell, so a space in a file name is safe. `node` = one of `tool-path.mjs`. */
const TOOLS = {
  tsc: ['node', ['tsc', '--noEmit'], false],
  diff: ['git', ['diff', '--name-only', '--diff-filter=d', '-z', 'HEAD'], false],
  untracked: ['git', ['ls-files', '--others', '--exclude-standard', '-z'], false],
  eslint: ['node', ['eslint', '--no-warn-ignored', '--max-warnings', '0'], true],
  // Only names files, in about 4 s: vitest follows the imports of every test.
  related: ['node', ['vitest', 'list', '--filesOnly', '--changed', 'HEAD'], false],
  suite: ['git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src'], false],
  vitest: ['node', ['vitest', 'run', '--reporter=agent'], true],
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

/** Does this test list files, or name a changed one? A deleted test that is not committed yet is still listed: nothing to run. */
function readsFiles(/** @type {string} */ file, /** @type {string[]} */ names, /** @type {(file: string) => string} */ read) {
  let text;
  try { text = read(file); } catch { return false; }
  return READS_TREE.test(text) || names.some((n) => text.includes(n));
}

/**
 * The gate. Returns the exit code.
 * @param {{ run?: (name: string, args: string[]) => { status: number | null, stdout: string, stderr?: string }, log?: (line: string) => void, read?: (file: string) => string }} [io]
 */
export function scopedCheck({ run = runTool, log = console.error, read = (f) => readFileSync(f, 'utf8') } = {}) {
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
  if (lint.length && run('eslint', lint).status !== 0) { log('scoped-check: lint failed'); return 1; }

  let tested = 'no test: nothing a test can reach was changed';
  if (changed.some((f) => !/\.md$/.test(f))) {
    const related = run('related', []);
    if (related.status !== 0) return red('vitest could not list the tests of this change', related);
    const suite = run('suite', []);
    if (suite.status !== 0) return red('git could not list the tests', suite);
    const all = suite.stdout.split('\0').filter((f) => TEST.test(f));
    const pick = new Set(related.stdout.split(/\r?\n/).map((l) => l.replace(/^\[[^\]]*\]\s*/, '').trim()).filter((f) => TEST.test(f)));
    const near = pick.size;
    const names = changed.map((f) => f.split('/').slice(-1)[0]).filter((n) => !COMMON_NAME.test(n));
    for (const f of all) if (!pick.has(f) && readsFiles(f, names, read)) pick.add(f);
    const whole = pick.size >= all.length * ALL_FROM;
    tested = whole ? `the whole suite: ${near} of ${all.length} test files are related` : `${pick.size} test files: ${near} related, ${pick.size - near} that read files`;
    if (run('vitest', whole ? [] : [...pick]).status !== 0) { log(`scoped-check: a test failed (${tested})`); return 1; }
  }

  // Artifact-level cap on the shared fleet memory: CLAUDE.md caps each session's append AND the file, and only the first
  // is visible per commit. The check reads the file, not the edit; a red here names the one-command remedy.
  if (run('memory', []).status !== 0) return 1;
  log(`scoped-check: OK (${lint.length} file(s) linted; ${tested})`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(scopedCheck({ log: console.log }));
}
