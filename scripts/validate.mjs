// The full check: every part runs, also after a red one, and it ends with one table.
//   npm run validate                        all parts
//   npm run validate -- --all               all parts, also one that would not be run as unchanged
//   npm run validate -- --only lint,build   some parts
// The standard tests are not run while everything they read is what it was at their last green run here
// (validate-cache.mjs); the table says so in place of green.
// Each part's whole output is kept in node_modules/.cache/pof-validate/<part>.log (overwritten by the next run).
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { greenRecord } from './validate-cache.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const LOGS = 'node_modules/.cache/pof-validate';
const TSC = 'node scripts/tool-path.mjs tsc';
const MARKETPLACE = 'npm --prefix apps/marketplace run';
const STANDARD_TESTS = 'node scripts/tool-path.mjs vitest run --config standard/vitest.config.ts';

/**
 * In the order they run. `together` parts run side by side (they are short and share nothing they write); the others
 * run one at a time, because the test runners each take every core. `build` must not overlap the type check: both use
 * `.next/types`.
 */
export const PARTS = [
  { name: 'types', command: 'npm run typecheck', together: true },
  { name: 'lint', command: 'npm run lint', together: true },
  { name: 'standard types', command: `${TSC} -p standard/tsconfig.json --noEmit`, together: true },
  { name: 'agent tools', command: 'npm --prefix tools/pof-mcp run build && npm --prefix tools/pof-mcp test', together: true },
  { name: 'agent plugin', command: 'node --test plugins/poof/test/plugin.test.mjs', together: true },
  { name: 'marketplace types', command: `${MARKETPLACE} typecheck`, together: true },
  { name: 'marketplace lint', command: `${MARKETPLACE} lint`, together: true },
  { name: 'tests', command: 'npm run test' },
  { name: 'standard tests', command: STANDARD_TESTS, unchanged: greenRecord(ROOT, `${LOGS}/standard-tests.green.json`, STANDARD_TESTS) },
  { name: 'marketplace tests', command: `${MARKETPLACE} test` },
  // The type check above is the build's. A throwaway database: collecting page data must never open the owner's.
  { name: 'build', command: 'npx next typegen && npx next build', env: { POF_TYPES_CHECKED: '1', POF_DB_PATH: join(ROOT, LOGS, 'build-db', 'pof.db') }, unsafe: productionServer },
];

/**
 * Why a build must be left out, or ''. `next dev` writes `.next/dev` and is not disturbed (Next 16), but `next start`
 * serves the files a build replaces.
 * @param {() => { status: number | null, stdout: string }} [list] every process's command line
 */
export function productionServer(list = processList, root = ROOT) {
  const r = list();
  if (r.status !== 0 || !r.stdout.trim()) return 'left out: could not see whether a production server is running from .next';
  const here = root.replace(/\\/g, '/').toLowerCase();
  const running = r.stdout.split(/\r?\n/).some((line) => {
    const l = line.replace(/\\/g, '/').toLowerCase();
    return l.includes(`${here}/node_modules/`) && /next(\/dist\/bin\/next)?["']? +["']?start(\s|$)/.test(l);
  });
  return running ? 'left out: a production server (next start) is running from .next; stop it and run again' : '';
}

function processList() {
  const [exe, args] = process.platform === 'win32'
    ? ['powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object CommandLine']]
    : ['ps', ['-Ao', 'args']];
  return spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
}

const SAYS_WHY = /error TS\d+|^\s*(FAIL|×|✖|not ok)|\b\w*Error\b|\d+:\d+\s+error\s|^\s*error\b/i;
/** The first lines that say why, or the last lines when none does. */
export function why(output, lines = 5) {
  const all = output.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).filter((l) => l.trim());
  const named = all.filter((l) => SAYS_WHY.test(l));
  return (named.length ? named.slice(0, lines) : all.slice(-lines)).map((l) => l.trim().slice(0, 200));
}

/** Run one part, its output into its log. */
function runPart(part) {
  mkdirSync(join(ROOT, LOGS), { recursive: true });
  const log = join(ROOT, LOGS, `${part.name.replace(/ /g, '-')}.log`);
  const file = createWriteStream(log);
  const child = spawn(part.command, { cwd: ROOT, shell: true, windowsHide: true, env: { ...process.env, ...part.env } });
  child.stdout.pipe(file, { end: false });
  child.stderr.pipe(file, { end: false });
  return new Promise((done) => {
    const finish = (status) => file.end(() => done({ status, output: existsSync(log) ? readFileSync(log, 'utf8') : '', log }));
    child.on('error', (e) => { file.write(`${e.message}\n`); finish(null); });
    child.on('close', finish);
  });
}

const seconds = (ms) => `${(ms / 1000).toFixed(0)} s`;

/**
 * Returns the exit code: 0 only when every part that ran is green. A part left out is named, and is not green; one not
 * run because nothing it reads changed since its last green run counts as that run. `all` runs those too.
 * @param {{ parts?: typeof PARTS, run?: (part: any) => Promise<{ status: number | null, output: string, log?: string }>, log?: (line: string) => void, now?: () => number, all?: boolean }} [io]
 */
export async function validate({ parts = PARTS, run = runPart, log = console.log, now = Date.now, all = false } = {}) {
  const started = now();
  const one = async (part) => {
    const skip = part.unsafe?.();
    if (skip) { log(`${part.name}: ${skip}`); return { name: part.name, verdict: 'LEFT OUT', ms: 0, why: [skip] }; }
    const hash = part.unchanged?.hash();
    const since = all ? '' : part.unchanged?.greenAt(hash);
    if (since) {
      log(`${part.name}: same as ${since}, not run (nothing they read changed; --all runs them)`);
      return { name: part.name, verdict: `same as ${since}, not run`, ok: true, ms: 0, why: [] };
    }
    part.unchanged?.forget();
    const from = now();
    let r;
    try { r = await run(part); } catch (e) { r = { status: null, output: String(e?.message ?? e) }; }
    const green = r.status === 0;
    log(`${part.name}: ${green ? 'green' : 'RED'} (${seconds(now() - from)})`);
    // A file saved while the tests ran may or may not have been seen: then nothing is kept.
    if (green && hash && part.unchanged.hash() === hash) part.unchanged.keep(hash);
    return { name: part.name, verdict: green ? 'green' : 'RED', ok: green, ms: now() - from, why: green ? [] : [...why(r.output), ...(r.log ? [`all of it: ${r.log}`] : [])] };
  };
  const results = await Promise.all(parts.filter((p) => p.together).map(one));
  for (const part of parts.filter((p) => !p.together)) results.push(await one(part));

  const wide = Math.max(...results.map((r) => r.name.length), 4);
  log(`\n${'part'.padEnd(wide)}  result    time`);
  for (const r of results) {
    log(`${r.name.padEnd(wide)}  ${r.verdict.padEnd(8)}  ${seconds(r.ms)}`);
    for (const line of r.why) log(`${' '.repeat(wide + 2)}${line}`);
  }
  log(`${'total'.padEnd(wide)}            ${seconds(now() - started)}`);
  return results.some((r) => !r.ok) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--only');
  const only = at > 0 ? (process.argv[at + 1] ?? '').split(',') : null;
  const unknown = only?.filter((name) => !PARTS.some((p) => p.name === name)) ?? [];
  if (unknown.length) { console.error(`validate: no such part: ${unknown.join(', ')}. Parts: ${PARTS.map((p) => p.name).join(', ')}`); process.exit(2); }
  process.exit(await validate({ all: process.argv.includes('--all'), parts: only ? PARTS.filter((p) => only.includes(p.name)) : PARTS }));
}
