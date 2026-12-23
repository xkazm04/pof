/* eslint-disable no-console -- CLI harness; stdout is its interface. */
/**
 * Delegate a task to codex-cli under Claude's oversight.
 *
 *   npx tsx scripts/codex/dispatch.ts run <task.json> [--timeout-min 30]
 *   npx tsx scripts/codex/dispatch.ts diff <id>
 *   npx tsx scripts/codex/dispatch.ts resume <id> "<follow-up instructions>"
 *   npx tsx scripts/codex/dispatch.ts land <id>          # apply to the main tree — does NOT commit
 *   npx tsx scripts/codex/dispatch.ts discard <id>
 *   npx tsx scripts/codex/dispatch.ts record <id> --verdict accepted|accepted-after-revision|rejected --class <taskClass> [--notes "…"]
 *   npx tsx scripts/codex/dispatch.ts stats | list
 *
 * A write task runs in its OWN git worktree (`<POF_CODEX_HOME>/wt/<id>`, branch `codex/<id>`) so
 * it can never touch the shared tree other sessions use; `node_modules` is a junction to the main
 * repo's so it can run tests. The overseer reads the diff, resumes with instructions or lands it,
 * and commits with a pathspec itself. Codex never commits (it is told so in every brief).
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { routeTask } from '../../src/lib/codex-exec/routing';
import { buildCodexExecArgs, buildCodexResumeArgs, PROMPT_FROM_STDIN } from '../../src/lib/codex-exec/args';
import { parseCodexEvents } from '../../src/lib/codex-exec/events';
import { CODEX_REPORT_SCHEMA, renderBrief, type CodexTask } from '../../src/lib/codex-exec/brief';
import { parseLedger, summarizeLedger, type CodexVerdict, type LedgerEntry } from '../../src/lib/codex-exec/ledger';
import { latestWeeklyPercent, meterRefusal } from '../../src/lib/codex-exec/meter';
import { runCodex, stallMinutes, type RunEnd } from './runner';

const REPO = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const HOME = process.env.POF_CODEX_HOME ?? resolve(REPO, '..', 'pof-codex');
const LEDGER = process.env.POF_CODEX_LEDGER ?? join(homedir(), 'Documents/Obsidian/pof/Diablo/Codex/ledger.jsonl');

const runDir = (id: string) => join(HOME, 'runs', id);
const wtDir = (id: string) => join(HOME, 'wt', id);
const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const repoOf = (task: CodexTask) => task.repo ?? REPO;

interface RunState {
  task: CodexTask; model: string; effort: string; cwd: string; threadId: string | null;
  rounds: number; secs: number; outputTokens: number; status: string;
  /** PID of the current round's child — lets `list` notice a run whose host died mid-flight. */
  pid?: number;
  /**
   * HEAD of the worktree at creation. The agent's work is read as a diff against THIS, so a commit it made
   * (despite the brief) is still seen. Absent in state files written before it was recorded; those keep the
   * old read (staged vs the worktree's own HEAD).
   */
  base?: string;
}
const loadState = (id: string): RunState => JSON.parse(readFileSync(join(runDir(id), 'state.json'), 'utf8')) as RunState;
const saveState = (id: string, s: RunState) => writeFileSync(join(runDir(id), 'state.json'), JSON.stringify(s, null, 2));

/**
 * Stage the worktree's working state and return the args that read ALL of the agent's work: `git diff --cached <base>`
 * is index-vs-base, so commits and uncommitted edits both count. Bare `--cached` compares with the worktree's own HEAD,
 * which a commit by the agent moves past its work; that work then read as "nothing to land".
 */
function staged(cwd: string, base?: string): string[] {
  git(cwd, 'add', '-A', '--', '.', ':!node_modules');
  return base ? ['diff', '--cached', base] : ['diff', '--cached'];
}

function changes(cwd: string): string[] {
  return git(cwd, 'status', '--porcelain').stdout.split('\n').filter(Boolean);
}

function report(id: string, eventsPath: string, lastPath: string, secs: number, end: RunEnd) {
  const s = parseCodexEvents(existsSync(eventsPath) ? readFileSync(eventsPath, 'utf8') : '');
  const st = loadState(id);
  const last = existsSync(lastPath) ? readFileSync(lastPath, 'utf8') : '';
  st.threadId = s.threadId ?? st.threadId;
  st.secs += secs;
  st.outputTokens += s.usage?.outputTokens ?? 0;
  st.status = s.completed ? 'awaiting-review' : end.ended === 'exited' ? 'incomplete' : `${end.ended}${end.rung ? ` (${end.rung} kill)` : ''}`;
  st.pid = undefined;
  saveState(id, st);
  console.log(`\n=== ${id} · ${st.model}/${st.effort} · round ${st.rounds} · ${secs}s · ${s.completed ? 'completed' : 'NOT COMPLETED'} ===`);
  console.log(`commands: ${s.commands.length} (${s.failedCommands.length} failed) · tokens out ${s.usage?.outputTokens ?? '?'}`);
  for (const c of s.failedCommands) console.log(`  failed: exit ${c.exitCode} · ${c.command.slice(-100)}`);
  for (const e of s.errors) console.log(`  ERROR: ${e}`);
  if (st.task.access === 'write-verified') console.log(`worktree changes:\n  ${changes(st.cwd).join('\n  ') || '(none)'}`);
  console.log(`report:\n${last || '(no final message)'}`);
}

/** The weekly meter as the newest session log reports it; null when no recent log carries one. */
function weeklyMeter(): number | null {
  // The sessions folder also holds loose files from older Codex versions, so only directories are walked.
  const newestDirs = (d: string) => readdirSync(d).sort().reverse().map((n) => join(d, n)).filter((p) => statSync(p).isDirectory());
  const base = join(homedir(), '.codex/sessions');
  try {
    for (const y of newestDirs(base)) for (const m of newestDirs(y)) for (const day of newestDirs(m)) {
      const logs = readdirSync(day).filter((f) => f.endsWith('.jsonl')).map((f) => join(day, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs).slice(0, 20);
      for (const f of logs) {
        const used = latestWeeklyPercent(readFileSync(f, 'utf8'));
        if (used !== null) return used;
      }
    }
  } catch { /* an unreadable log is an unknown meter, never a stop */ }
  return null;
}

async function run(taskPath: string, timeoutMin: number) {
  const task = JSON.parse(readFileSync(taskPath, 'utf8')) as CodexTask;
  const refusal = meterRefusal(weeklyMeter());
  if (refusal) throw new Error(refusal);
  const dir = runDir(task.id);
  if (existsSync(dir)) throw new Error(`run ${task.id} already exists — discard it or pick a new id`);
  mkdirSync(dir, { recursive: true });
  const routed = routeTask(task.tier, task.hints);
  const route = task.model ? { ...routed, model: task.model } : routed;
  let cwd = REPO;
  let base: string | undefined;
  if (task.access === 'write-verified') {
    cwd = wtDir(task.id);
    const add = git(repoOf(task), 'worktree', 'add', '-b', `codex/${task.id}`, cwd, task.base ?? 'HEAD');
    if (add.status !== 0) throw new Error(`worktree add failed: ${add.stderr}`);
    base = git(cwd, 'rev-parse', 'HEAD').stdout.trim() || undefined;
    for (const p of task.copyIgnored?.paths ?? []) cpSync(join(task.copyIgnored!.from, p), join(cwd, p), { recursive: true });
    if (!task.repo) {
      const j = spawnSync('cmd', ['/c', 'mklink', '/J', join(cwd, 'node_modules'), join(REPO, 'node_modules')], { encoding: 'utf8' });
      if (j.status !== 0) throw new Error(`node_modules junction failed: ${j.stderr || j.stdout}`);
      // The pinned reference clone is a git-EXCLUDED junction in the main tree (/diablo W16), so a fresh worktree lacks it and a
      // delegate cannot check the engine source (cx-b13 had to skip its spot-checks). Mirror it; remove it with rmdir, never recursively.
      if (existsSync(join(REPO, '.reference'))) spawnSync('cmd', ['/c', 'mklink', '/J', join(cwd, '.reference'), join(REPO, '.reference')], { encoding: 'utf8' });
      // Gitignored GENERATED files are absent from a fresh worktree, and typecheck needs them
      // (cx-001 had to discover this and run the generator itself).
      const gen = spawnSync(process.execPath, ['scripts/gen-pipeline-registry.mjs'], { cwd, encoding: 'utf8' });
      if (gen.status !== 0) throw new Error(`gen:pipelines failed in the worktree: ${gen.stderr || gen.stdout}`);
    }
  }
  const brief = renderBrief(task);
  writeFileSync(join(dir, 'brief.md'), brief);
  writeFileSync(join(dir, 'schema.json'), JSON.stringify(task.outputSchema ?? CODEX_REPORT_SCHEMA));
  saveState(task.id, { task, model: route.model, effort: route.effort, cwd, threadId: null, rounds: 1, secs: 0, outputTokens: 0, status: 'running', base });
  const last = join(dir, 'report-1.json');
  const args = buildCodexExecArgs({
    route, access: task.access, prompt: PROMPT_FROM_STDIN, cwd, lastMessagePath: last,
    outputSchemaPath: join(dir, 'schema.json'), images: task.images?.map((p) => resolve(REPO, p)),
    // Never ephemeral: a run the watchdog had to stop must stay resumable, read-only or not.
    ephemeral: false,
  });
  console.log(`dispatching ${task.id} → ${route.model} (${route.effort}, ${route.why}) in ${cwd}`);
  const t0 = Date.now();
  const events1 = join(dir, 'events-1.jsonl');
  let end = await runCodex(args, cwd, brief, events1, timeoutMin, stallMinutes(route.effort), (pid) => { const st = loadState(task.id); st.pid = pid; saveState(task.id, st); });
  // Refused at capacity before a session existed: nothing to resume, so the first round is simply re-run.
  for (const wait of CAPACITY_BACKOFF_MIN) {
    const s = parseCodexEvents(existsSync(events1) ? readFileSync(events1, 'utf8') : '');
    if (s.threadId || !s.errors.some((e) => CAPACITY.test(e))) break;
    console.error(`${task.id}: model at capacity before the session started — re-running in ${wait} min`);
    await new Promise((r) => setTimeout(r, wait * 60_000));
    writeFileSync(events1, '');
    end = await runCodex(args, cwd, brief, events1, timeoutMin, stallMinutes(route.effort), (pid) => { const st = loadState(task.id); st.pid = pid; saveState(task.id, st); });
  }
  if (end.code !== 0) console.error(`codex exited ${end.code} (${end.ended})`);
  report(task.id, join(dir, 'events-1.jsonl'), last, Math.round((Date.now() - t0) / 1000), end);
  await retryOnCapacity(task.id, join(dir, 'events-1.jsonl'), timeoutMin);
}

/**
 * "Selected model is at capacity" ends a round mid-task (seen 2026-09-26 on gpt-5.6-sol with 6 runs in flight): the
 * session is intact, so the run is resumed after a backoff instead of being reported as a failed task. Bounded — a
 * capacity outage longer than the ladder is reported as it is.
 */
const CAPACITY = /at capacity/i;
const CAPACITY_BACKOFF_MIN = [1, 2, 4, 8, 10, 10];
async function retryOnCapacity(id: string, eventsPath: string, timeoutMin: number) {
  for (const wait of CAPACITY_BACKOFF_MIN) {
    const s = parseCodexEvents(existsSync(eventsPath) ? readFileSync(eventsPath, 'utf8') : '');
    if (s.completed || !s.errors.some((e) => CAPACITY.test(e))) return;
    if (!loadState(id).threadId) { console.error(`${id}: capacity error before a session existed — re-run it`); return; }
    console.error(`${id}: model at capacity — resuming in ${wait} min`);
    await new Promise((r) => setTimeout(r, wait * 60_000));
    eventsPath = await resumeRound(id, 'You were interrupted by a model-capacity error, not by the reviewer. Continue the task exactly where you stopped, then report.', timeoutMin);
  }
}

async function resume(id: string, instructions: string, timeoutMin: number) {
  await retryOnCapacity(id, await resumeRound(id, instructions, timeoutMin), timeoutMin);
}

/** One follow-up round; returns its events path. */
async function resumeRound(id: string, instructions: string, timeoutMin: number): Promise<string> {
  const st = loadState(id);
  if (!st.threadId) throw new Error(`${id} has no session id (read-only runs are ephemeral and cannot be resumed)`);
  st.rounds += 1; saveState(id, st);
  const n = st.rounds;
  const last = join(runDir(id), `report-${n}.json`);
  // `exec resume` accepts no `--approve-for-me` (its only escalation flag is the sandbox bypass,
  // never used), so a follow-up round cannot start vitest on Windows (`spawn EPERM`). cx-003's
  // round 2 spent 4 attempts learning that; say it up front — the overseer runs the tests.
  const prompt = `Reviewer follow-up (round ${n}). Apply it and report again with the same JSON schema.\n`
    + 'NOTE: in a follow-up round the sandbox cannot start test runners (spawn EPERM; no escalation is available). '
    + 'Do not retry them: report each test command as not run; the reviewer runs them. Typecheck and eslint still work.\n\n'
    + instructions;
  const t0 = Date.now();
  const end = await runCodex(buildCodexResumeArgs({ threadId: st.threadId, prompt: PROMPT_FROM_STDIN, lastMessagePath: last, outputSchemaPath: join(runDir(id), 'schema.json') }), st.cwd, prompt, join(runDir(id), `events-${n}.jsonl`), timeoutMin, stallMinutes(st.effort), (pid) => { const s2 = loadState(id); s2.pid = pid; saveState(id, s2); });
  report(id, join(runDir(id), `events-${n}.jsonl`), last, Math.round((Date.now() - t0) / 1000), end);
  return join(runDir(id), `events-${n}.jsonl`);
}

function diff(id: string) {
  const { cwd, base } = loadState(id);
  const read = staged(cwd, base);
  process.stdout.write(git(cwd, ...read, '--stat').stdout + '\n' + git(cwd, ...read).stdout);
}

function land(id: string) {
  const { cwd, task, base } = loadState(id);
  const read = staged(cwd, base);
  const files = git(cwd, ...read, '--name-only').stdout.split('\n').filter(Boolean);
  if (!files.length) { console.log('nothing to land'); return; }
  // Refuse to land onto another session's live WIP in the shared tree.
  const busy = git(repoOf(task), 'status', '--porcelain', '--', ...files).stdout.split('\n').filter(Boolean);
  if (busy.length) throw new Error(`main tree has uncommitted changes in files this patch touches — resolve first:\n  ${busy.join('\n  ')}`);
  const patch = git(cwd, ...read, '--binary').stdout;
  const patchPath = join(runDir(id), 'land.patch');
  writeFileSync(patchPath, patch);
  // Working tree ONLY: `--3way` would stage into the SHARED index, where another session's bare
  // `git commit` sweeps it up (repo law since 906783b6). The overseer stages with a pathspec.
  const ap = git(repoOf(task), 'apply', patchPath);
  if (ap.status !== 0) throw new Error(`git apply failed:\n${ap.stderr}`);
  console.log(`landed ${files.length} file(s) from ${id} into the main tree (NOT committed):\n  ${files.join('\n  ')}`);
  console.log(`commit with a pathspec, e.g.: git commit -m "…" -- ${files.join(' ')}`);
  if (task.scope.length) {
    const outside = files.filter((f) => !task.scope.some((s) => f === s || f.startsWith(s.replace(/\/?$/, '/'))));
    if (outside.length) console.log(`WARNING: outside the brief's scope: ${outside.join(', ')}`);
  }
}

function discard(id: string) {
  const st = loadState(id);
  if (st.task.access === 'write-verified' && existsSync(st.cwd)) {
    // rmdir removes the JUNCTION only; a recursive delete would follow it into the real node_modules.
    for (const link of ['node_modules', '.reference'].map((n) => join(st.cwd, n)).filter((p) => existsSync(p))) {
      spawnSync('cmd', ['/c', 'rmdir', link]);
      if (existsSync(link)) throw new Error(`${link} is still linked, so the worktree was left alone: removing it could reach through the link`);
    }
    const gone = git(repoOf(st.task), 'worktree', 'remove', '--force', st.cwd);
    if (gone.status !== 0) throw new Error(`the worktree ${st.cwd} is still there: ${gone.stderr.trim()}`);
    const branch = git(repoOf(st.task), 'branch', '-D', `codex/${id}`);
    if (branch.status !== 0) console.error(`branch codex/${id} was not removed: ${branch.stderr.trim()}`);
  }
  st.status = 'discarded'; saveState(id, st);
  console.log(`discarded ${id} (run records kept in ${runDir(id)})`);
}

function record(id: string, verdict: CodexVerdict, taskClass: string, notes: string) {
  const st = loadState(id);
  const entry: LedgerEntry = {
    id, at: new Date().toISOString(), tier: st.task.tier, taskClass, model: st.model, effort: st.effort,
    verdict, rounds: st.rounds, secs: st.secs, outputTokens: st.outputTokens, notes,
  };
  mkdirSync(dirname(LEDGER), { recursive: true });
  appendFileSync(LEDGER, JSON.stringify(entry) + '\n');
  console.log(`ledger ← ${id}: ${verdict} after ${st.rounds} round(s)`);
}

function stats() {
  const entries = existsSync(LEDGER) ? parseLedger(readFileSync(LEDGER, 'utf8')) : [];
  console.log(`${entries.length} delegated task(s)\n`);
  for (const s of summarizeLedger(entries)) {
    console.log(`${s.key.padEnd(52)} n=${s.n}  first-pass ${(s.firstPass * 100).toFixed(0)}%  accepted ${(s.accepted * 100).toFixed(0)}%  rounds ${s.meanRounds.toFixed(1)}`);
  }
}

function list() {
  const root = join(HOME, 'runs');
  for (const id of existsSync(root) ? readdirSync(root) : []) {
    const s = loadState(id);
    // A run still marked running whose child PID is gone: the dispatcher itself died mid-flight.
    const orphaned = s.status === 'running' && s.pid
      && !spawnSync('tasklist', ['/FI', `PID eq ${s.pid}`, '/NH'], { encoding: 'utf8' }).stdout.includes(String(s.pid));
    console.log(`${id.padEnd(28)} ${(orphaned ? 'HOST DIED?' : s.status).padEnd(16)} ${s.model}/${s.effort} rounds=${s.rounds} ${s.task.title}`);
  }
}

const [cmd, a1, a2] = process.argv.slice(2);
const opt = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const timeoutMin = Number(opt('timeout-min') ?? 30);
(async () => {
  switch (cmd) {
    case 'run': return run(a1, timeoutMin);
    case 'resume': return resume(a1, a2, timeoutMin);
    case 'diff': return diff(a1);
    case 'land': return land(a1);
    case 'discard': return discard(a1);
    case 'record': return record(a1, opt('verdict') as CodexVerdict, opt('class') ?? 'unclassified', opt('notes') ?? '');
    case 'stats': return stats();
    case 'list': return list();
    default: console.error('usage: dispatch.ts run|resume|diff|land|discard|record|stats|list …'); process.exit(2);
  }
})().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
