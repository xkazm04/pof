// The quick check of one piece of work on a tree others are changing too:
//   npm run check:scoped -- <file> <file> ...     judges these files
//   npm run check:scoped                          judges every uncommitted file, and says which
// It runs the whole type check (an error in a file that is not yours does not fail it, unless your files cause it),
// lint of the files, the tests that use them, and ALWAYS the guards that read the code (guard-tests.mjs).
// Every tool's own exit code counts: a tool that crashed or never started is a red, not an empty result.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { guardTests, testsNaming } from './guard-tests.mjs';
import { toolPath } from './tool-path.mjs';
import { typeBaseline } from './type-baseline.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const LINTABLE = /\.(tsx?|mjs|cjs|jsx?)$/;
/** Packages of their own: the root lint, type check and test run do not cover them. */
const OWN_CHECK = [
  [/^standard\//, 'npm run check:standard'],
  [/^apps\/marketplace\//, 'npm run check:marketplace'],
  [/^(tools\/pof-mcp|plugins\/poof)\//, 'npm run check:agents'],
];

/** name -> [program, fixed arguments, print as it runs]. Paths, not npx: no shell, so a space in a file name is safe. `node` = one of `tool-path.mjs`. */
const TOOLS = {
  tsc: ['node', ['tsc', '--noEmit', '--pretty', 'false'], false],
  diff: ['git', ['diff', '--name-only', '-z', 'HEAD'], false],
  untracked: ['git', ['ls-files', '--others', '--exclude-standard', '-z'], false],
  eslint: ['node', ['eslint', '--no-warn-ignored', '--max-warnings', '0'], true],
  vitest: ['node', ['vitest', 'related', '--run', '--passWithNoTests', '--maxWorkers=4'], true],
  memory: [process.execPath, ['scripts/fleet-memory-cap.mjs'], true],
};

/** @param {string} name @param {string[]} args */
function runTool(name, args) {
  let [exe, fixed, show] = TOOLS[name];
  try { if (exe === 'node') [exe, fixed] = [process.execPath, [toolPath(fixed[0]), ...fixed.slice(1)]]; }
  catch (e) { return { status: null, stdout: '', stderr: e instanceof Error ? e.message : String(e) }; }
  const r = spawnSync(exe, [...fixed, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: show ? 'inherit' : 'pipe' });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr || r.error?.message || '' };
}

/** TypeScript's plain output as one entry per error: `{ file, key, text }`. `file` is '' for an error of no file. */
export function typeErrors(output, root = ROOT) {
  const roots = [root, root.split(sep).join('/')];
  const errors = [];
  for (const line of output.split(/\r?\n/)) {
    const head = /^(?:(.+?)\(\d+,\d+\): )?error (TS\d+): (.*)$/.exec(line);
    if (head) errors.push({ file: (head[1] ?? '').replace(/\\/g, '/'), message: [head[2], head[3]], text: line });
    else if (/^\s+\S/.test(line) && errors.length) { const last = errors.at(-1); last.message.push(line.trim()); last.text += `\n${line}`; }
  }
  return errors.map((e) => ({ file: e.file, text: e.text, key: roots.reduce((s, r) => s.split(r).join(''), [e.file, ...e.message].join('\n')) }));
}

/** Read diagnostics from a completed type check. A failed invocation without diagnostics cannot be judged. */
function checkedTypeErrors(tsc, log) {
  const output = `${tsc.stdout}\n${tsc.stderr ?? ''}`;
  const errors = typeErrors(output);
  if (tsc.status === null || (tsc.status !== 0 && !errors.length)) {
    log(`scoped-check: TypeScript did not pass\n${output.trim() || `(no output, exit ${tsc.status})`}`);
    return null;
  }
  return errors;
}

/** 0 when no type error is the caller's; says whose each one is. */
function judgeTypes(files, tsc, { run, log, baseline }) {
  const errors = checkedTypeErrors(tsc, log);
  if (!errors) return 1;
  const mine = new Set(files);
  const inMine = errors.filter((e) => !e.file || mine.has(e.file));
  let caused = [];
  const elsewhere = errors.filter((e) => e.file && !mine.has(e.file));
  let theirs = [];
  if (elsewhere.length) {
    log('scoped-check: type errors outside your files. Checking the tree without your change...');
    const base = baseline(files);
    if (!base.ok) {
      log(`scoped-check: CAN NOT TELL whether these are yours (${base.reason}), so it fails:\n${elsewhere.map((e) => e.text).join('\n')}`);
      return 1;
    }
    const before = new Set(typeErrors(base.output, base.root).map((e) => e.key));
    theirs = elsewhere.filter((e) => before.has(e.key));
    caused = elsewhere.filter((e) => !before.has(e.key));
    if (caused.length) {
      // A neighbour may have saved between the two runs: an error that is gone by now is nobody's.
      const current = checkedTypeErrors(run('tsc', []), log);
      if (!current) return 1;
      const now = new Set(current.map((e) => e.key));
      caused = caused.filter((e) => now.has(e.key));
    }
  }
  if (theirs.length) log(`scoped-check: in a file that is not yours (there without your change too, does not fail):\n${theirs.map((e) => e.text).join('\n')}`);
  if (inMine.length) log(`scoped-check: type errors in your files:\n${inMine.map((e) => e.text).join('\n')}`);
  if (caused.length) log(`scoped-check: type errors your files cause elsewhere (not there without them):\n${caused.map((e) => e.text).join('\n')}`);
  return inMine.length || caused.length ? 1 : 0;
}

const onDisk = (f) => existsSync(resolve(ROOT, f)) && statSync(resolve(ROOT, f)).isFile();

/** The files to judge: the ones named, or all uncommitted ones. */
function chosenFiles(named, { run, log, exists }) {
  const changed = [];
  for (const name of ['diff', 'untracked']) {
    const r = run(name, []);
    if (r.status !== 0) { log(`scoped-check: git could not list the changed files\n${r.stderr ?? ''}`.trim()); return null; }
    changed.push(...r.stdout.split(/[\0\n]/).filter(Boolean));
  }
  if (!named.length) {
    log(`scoped-check: no files named, so all ${changed.length} uncommitted file(s):\n${changed.map((f) => `  ${f}`).join('\n')}`);
    return changed;
  }
  const files = named.map((f) => relative(ROOT, resolve(ROOT, f)).split(sep).join('/'));
  const unknown = files.filter((f) => !exists(f) && !changed.includes(f));
  if (unknown.length) { log(`scoped-check: no such file: ${unknown.join(', ')}`); return null; }
  return files;
}

/**
 * The gate. Returns the exit code.
 * @param {{
 *   files?: string[], run?: (name: string, args: string[]) => { status: number | null, stdout: string, stderr?: string },
 *   log?: (line: string) => void, exists?: (file: string) => boolean,
 *   baseline?: (files: string[]) => { ok: boolean, output?: string, root?: string, reason?: string },
 *   guards?: () => string[], naming?: (files: string[]) => string[],
 * }} [io]
 */
export function scopedCheck({ files: named = [], run = runTool, log = console.error, exists = onDisk,
  baseline = (files) => typeBaseline(ROOT, files), guards = () => guardTests(ROOT), naming = (files) => testsNaming(ROOT, files) } = {}) {
  const files = chosenFiles(named, { run, log, exists });
  if (!files) return 1;

  // Every part runs, also after a red one: one run says everything that is wrong.
  const red = [];
  if (judgeTypes(files, run('tsc', []), { run, log, baseline })) red.push('types');

  const lint = files.filter((f) => LINTABLE.test(f) && exists(f));
  if (lint.length && run('eslint', lint).status !== 0) red.push('lint');

  const own = OWN_CHECK.filter(([match]) => files.some((f) => match.test(f))).map(([, command]) => command);
  const here = files.filter((f) => !OWN_CHECK.some(([match]) => match.test(f)) && exists(f));
  const always = guards();
  const tests = [...new Set([...here, ...naming(files), ...always])];
  log(`scoped-check: tests that use the files, and ${always.length} guard(s) that read the code`);
  if (run('vitest', tests).status !== 0) red.push('tests');

  // Artifact-level cap on the shared fleet memory: CLAUDE.md caps each session's append AND the file, and only the
  // first is visible per commit.
  if (run('memory', []).status !== 0) red.push('fleet memory');

  for (const command of own) log(`scoped-check: NOT CHECKED HERE, run it yourself: ${command}`);
  if (red.length) { log(`scoped-check: FAILED (${red.join(', ')})`); return 1; }
  log(`scoped-check: OK (${files.length} file(s), ${lint.length} linted)${own.length ? '; see NOT CHECKED HERE above' : ''}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(scopedCheck({ files: process.argv.slice(2), log: console.log }));
}
