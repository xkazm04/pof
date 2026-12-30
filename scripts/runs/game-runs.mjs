#!/usr/bin/env node
/**
 * Game run hygiene (docs/agents/run-hygiene.md).
 *   node scripts/runs/game-runs.mjs footprint <game-id>
 *   node scripts/runs/game-runs.mjs close <game-id> <run-id>
 * A run lives in ~/.pof/games/<game-id>/runs/<run-id>/{scratch,deliverables}. Close removes the run's worktrees (listed
 * in <run>/worktrees.json as absolute paths, or made inside scratch/) once each is clean, then deletes scratch/; branches
 * stay. A worktree with uncommitted changes, or one git cannot read, is kept, and so is the scratch/ around it. Exit 1
 * when anything was left behind.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [cmd, gameId, runId] = process.argv.slice(2);
/** An id is one folder name. Anything that climbs or nests would point close at a folder outside the run. */
const isId = (s) => !/[\\/:]/.test(s) && !/^[. ]*$/.test(s);
if (gameId && !isId(gameId)) { process.stderr.write(`not a game id: ${gameId}\n`); process.exit(1); }
const GAME_AREA = gameId ? path.join(os.homedir(), '.pof', 'games', gameId) : '';
const out = (s = '') => process.stdout.write(`${s}\n`);
const fail = (s) => { process.stderr.write(`${s}\n`); process.exit(1); };

function size(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return 0; }
  if (st.isSymbolicLink()) return 0;
  if (!st.isDirectory()) return st.size;
  let n = 0;
  for (const e of fs.readdirSync(p)) n += size(path.join(p, e));
  return n;
}
const gb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });

function gameRepo() {
  const reg = path.join(os.homedir(), '.pof', 'games', gameId, 'repo.txt');
  if (fs.existsSync(reg)) return fs.readFileSync(reg, 'utf8').trim();
  const guess = path.join(os.homedir(), 'kiro', gameId);
  return fs.existsSync(path.join(guess, '.git')) ? guess : null;
}

function footprint() {
  if (!fs.existsSync(GAME_AREA)) fail(`no Poof file area for ${gameId} at ${GAME_AREA}`);
  const repo = gameRepo();
  let total = 0;
  if (repo) {
    const gitDir = size(path.join(repo, '.git'));
    const deps = size(path.join(repo, 'node_modules'));
    const ignored = (git(repo, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory').stdout || '')
      .split('\n').filter(Boolean).filter((p) => !/^(node_modules|dist)\/?$/.test(p));
    const ignoredBytes = ignored.reduce((n, p) => n + size(path.join(repo, p)), 0);
    const all = size(repo); total += all;
    out(`repo ${repo}: ${gb(all)} (git history ${gb(gitDir)}, dependencies ${gb(deps)}, other ignored ${gb(ignoredBytes)})`);
    for (const p of ignored) { const n = size(path.join(repo, p)); if (n > 50e6) out(`  ! ignored scratch in the repo: ${p} ${gb(n)}`); }
    const wts = (git(repo, 'worktree', 'list', '--porcelain').stdout || '').split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).slice(1);
    for (const w of wts) { const n = size(w); total += n; out(`  worktree ${w}: ${gb(n)}`); }
  }
  const area = size(GAME_AREA); total += area;
  out(`file area ${GAME_AREA}: ${gb(area)}`);
  const runs = path.join(GAME_AREA, 'runs');
  if (fs.existsSync(runs)) for (const r of fs.readdirSync(runs)) {
    const s = size(path.join(runs, r, 'scratch')); const d = size(path.join(runs, r, 'deliverables'));
    out(`  run ${r}: scratch ${gb(s)}, deliverables ${gb(d)}${s > 0 && isFinished(r) ? '  ! finished but not closed' : ''}`);
  }
  for (const e of fs.readdirSync(GAME_AREA)) {
    if (['runs', 'explore'].includes(e)) continue;
    const n = size(path.join(GAME_AREA, e)); if (n > 200e6) out(`  ${e}/: ${gb(n)} (outside runs/: move or close it)`);
  }
  out(`total ${gb(total)}`);
}

function isFinished(r) {
  const st = path.join(GAME_AREA, 'runs', r, 'status.json');
  if (!fs.existsSync(st)) return true;
  try { return Boolean(JSON.parse(fs.readFileSync(st, 'utf8')).finishedAt); } catch { return false; }
}

/** Linked worktrees under `dir` (their .git is a file), without following links. */
function worktreesIn(dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  if (entries.some((e) => e.name === '.git' && e.isFile())) return [dir];
  return entries.filter((e) => e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git').flatMap((e) => worktreesIn(path.join(dir, e.name)));
}

/** The worktrees worktrees.json lists. A list that cannot be read stops the close: it says what must not be lost. */
function listedWorktrees(run) {
  const file = path.join(run, 'worktrees.json');
  if (!fs.existsSync(file)) return [];
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fail(`cannot read ${file}: ${e.message}. Nothing was deleted.`); }
  if (!Array.isArray(list) || list.some((w) => typeof w !== 'string')) return fail(`${file} is not a list of paths. Nothing was deleted.`);
  return list.map((w) => path.resolve(w));
}

/** Remove one worktree if it is clean. Returns whether it is gone. */
function dropWorktree(w) {
  const st = git(w, 'status', '--porcelain');
  if (st.status !== 0) { out(`kept worktree ${w}: git could not read it (${(st.stderr || st.error?.message || '').trim().split('\n')[0]})`); return false; }
  if (st.stdout.trim()) { out(`kept worktree ${w}: uncommitted changes, commit or discard them first`); return false; }
  const main = path.dirname(path.resolve(w, git(w, 'rev-parse', '--git-common-dir').stdout.trim()));
  // Without --force, so git itself refuses when a file changed since the look above.
  const r = git(main, 'worktree', 'remove', w);
  out(r.status === 0 ? `removed worktree ${w} (branch kept)` : `could not remove ${w}: ${r.stderr.trim()}`);
  return r.status === 0;
}

function close() {
  if (!runId) fail('usage: close <game-id> <run-id>');
  if (!isId(runId)) fail(`not a run id: ${runId}`);
  const run = path.join(GAME_AREA, 'runs', runId);
  if (!fs.existsSync(run)) fail(`no run at ${run}`);
  if (!isFinished(runId)) fail(`${runId} is still running (status.json has no finishedAt): stop it first`);
  const scratch = path.join(run, 'scratch');
  const listed = listedWorktrees(run);
  // Worktrees first: one made inside scratch/ would otherwise go with it, uncommitted work included.
  const left = [...new Set([...listed, ...worktreesIn(scratch)])].filter((w) => fs.existsSync(w) && !dropWorktree(w));
  const scratchPath = scratch.toLowerCase();
  const inScratch = left.filter((w) => {
    const worktreePath = w.toLowerCase();
    return worktreePath === scratchPath || worktreePath.startsWith(scratchPath + path.sep);
  });
  if (inScratch.length) out(`kept scratch: it holds ${inScratch.join(', ')}`);
  else { const freed = size(scratch); fs.rmSync(scratch, { recursive: true, force: true }); out(`deleted scratch: ${gb(freed)}`); }
  const keep = path.join(run, 'deliverables');
  out(`kept deliverables: ${fs.existsSync(keep) ? gb(size(keep)) : 'none'}`);
  if (left.length) process.exit(1);
}

if (!gameId) fail('usage: game-runs.mjs footprint|close <game-id> [run-id]');
if (cmd === 'footprint') footprint();
else if (cmd === 'close') close();
else fail(`unknown command ${cmd}`);
