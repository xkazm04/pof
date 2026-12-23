/**
 * Harness Orchestrator — autonomous game development loop.
 *
 * v3 improvements:
 * - Streaming pool: areas processed as they complete, not batched
 * - Self-healing: typecheck/lint failures trigger inline fix sessions
 * - Soft deps: promoted-with-gaps areas unblock dependents immediately
 * - Dev server lifecycle: auto-start for visual gate, keep alive across iterations
 * - Aggressive promotion: after retries, promote failed areas so plan never stalls
 */

import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import type { ProjectContext } from '@/lib/prompt-context';
import type {
  GamePlan,
  HarnessConfig,
  HarnessCostTotals,
  HarnessEvent,
  ModuleArea,
  ProgressEntry,
  RunEndReason,
  VerificationGate,
  VerificationReport,
} from './types';
import type { GameBuildGuide } from './types';
import { buildGamePlan, updatePlanStats, planRatePct } from './plan-builder';
import {
  executeArea,
  parseAreaResult,
  readAgentsMd,
  appendAgentsMd,
} from './executor';
import { spawnClaudeSession, wrapHarnessResult, killProcessTree, type TreeKillOutcome } from './claude-session';
import { verify, formatVerificationSummary, detectGates, checkSuccessReachable } from './verifier';
import { resolveUeEnv } from './ue-gates';
import { GATE_MAX_BUFFER_BYTES, gateTimeoutMs, runGateCommand } from './gate-command';
import { formatChangeRoutingLines, visualSpecDiscoverable, type RouterEnv } from './change-router';
import {
  createEmptyGuide,
  appendGuideStep,
  loadGuide,
  saveGuide,
} from './guide-generator';
import {
  createCheckpointer,
  checkpointBranch,
  type Checkpointer,
  type CheckpointState,
} from './checkpoint';
import { startRun, finalizeRun, reopenRun, getRun, type HarnessRunStatus } from '@/lib/harness-runs-db';
import { pidAlive } from '@/lib/council/slots';
import { readJsonFile, readJsonFileState, writeJsonFile, StateFileCorruptError } from './state-io';
import { reconcileReportedFeatures, markUnreportedUnverified } from './feature-match';
import { logger } from '@/lib/logger';

// ── State I/O ───────────────────────────────────────────────────────────────

function planPath(sp: string) { return path.join(sp, 'game-plan.json'); }
function progressPath(sp: string) { return path.join(sp, 'progress.json'); }
function costPath(sp: string) { return path.join(sp, 'cost.json'); }
function checkpointsPath(sp: string) { return path.join(sp, 'checkpoints.json'); }
function runMetaPath(sp: string) { return path.join(sp, 'run-meta.json'); }
function configPath(sp: string) { return path.join(sp, 'harness-config.json'); }

// ── Durable run identity (statePath ⇄ runId binding) ─────────────────────────

/**
 * The durable link between a `statePath` and the `runId` its on-disk plan /
 * progress / cost belong to. Written on start; read on rehydrate after a process
 * restart so a resume continues the SAME run instead of minting a new id and
 * fragmenting history. `parentRunId` records provenance when a fresh start over a
 * completed statePath explicitly FORKS rather than resumes.
 */
export interface RunMeta {
  runId: string;
  projectPath: string;
  statePath: string;
  startedAt: string;
  /** Set when this run forked from a prior (completed) run at the same statePath. */
  parentRunId?: string;
}

/** Read the persisted run-meta for a statePath, or null when none exists. */
export function readRunMeta(statePath: string): RunMeta | null {
  return readJsonFile<RunMeta | null>(runMetaPath(statePath), null);
}

function saveRunMeta(sp: string, meta: RunMeta): void {
  try { writeJsonFile(runMetaPath(sp), meta); } catch { /* best-effort */ }
}

/** Persist the full config so a post-restart rehydrate can rebuild the orchestrator. */
function saveConfigSnapshot(sp: string, config: HarnessConfig): void {
  try { writeJsonFile(configPath(sp), config); } catch { /* best-effort */ }
}

/** Read the persisted config snapshot for a statePath, or null. */
export function readConfigSnapshot(statePath: string): HarnessConfig | null {
  return readJsonFile<HarnessConfig | null>(configPath(statePath), null);
}

/**
 * A `harness_runs` status is RESUMABLE when it is non-terminal-done: `paused` (a
 * clean pause), `interrupted` (reaped after a crash/restart), or `running` (a
 * stranded row whose owning process is gone). `completed`/`error` are terminal —
 * a fresh start over them FORKS with provenance instead. With the row's `ownerPid`, a run
 * another live process is working on is not resumable.
 */
export function isResumableStatus(status: HarnessRunStatus | undefined, ownerPid?: number | null): boolean {
  if (status === 'running') return !ownedByAnotherLiveProcess(ownerPid);
  return status === 'paused' || status === 'interrupted';
}

function ownedByAnotherLiveProcess(pid: number | null | undefined): pid is number {
  return pid != null && pid !== process.pid && pidAlive(pid);
}

/** Two loops must never share one plan and one git branch: refuse a run another live process works on. */
function assertNotHeldElsewhere(runId: string, statePath: string): void {
  const row = getRun(runId);
  if (row?.status !== 'running' || !ownedByAnotherLiveProcess(row.ownerPid)) return;
  throw new Error(
    `Run ${runId} at ${statePath} is being worked on by another process (process id ${row.ownerPid}). ` +
    `Stop that process first, or use a different statePath.`,
  );
}

export type RunIdentityMode = 'fresh' | 'resume' | 'fork';

export interface RunIdentity {
  mode: RunIdentityMode;
  /** For 'resume' the adopted runId; for 'fresh'/'fork' the runId is minted in runLoop. */
  resumeRunId?: string;
  /** For 'fork', the prior run this one descends from. */
  parentRunId?: string;
}

/**
 * Decide whether a start pointed at `statePath` should RESUME the prior run
 * (same runId), FORK it with provenance (new runId → parent), or start FRESH.
 *
 * Default (no `forceFork`): resume when a run-meta exists and the prior run is
 * resumable; fork when the prior run is terminal-done; fresh when no run-meta.
 * `forceFork` always forks from an existing run-meta (records the parent).
 */
export function resolveRunIdentity(
  statePath: string,
  opts: { forceFork?: boolean; projectPath?: string } = {},
): RunIdentity {
  // Missing means no run here yet. Damaged means a run whose id can not be read: starting fresh over
  // it would put a second run on the first one's plan, so the caller is told instead.
  const read = readJsonFileState<RunMeta | null>(runMetaPath(statePath), null);
  if (read.state === 'corrupt') throw new StateFileCorruptError(runMetaPath(statePath), read.error ?? 'unparseable');
  const meta = read.value;
  if (!meta) return { mode: 'fresh' };
  // A start that supplies a DIFFERENT projectPath than the one this statePath's
  // run belongs to must never silently continue the prior run — the plan/progress
  // on disk describe another tree. Refusal (thrown, surfaced as a 400) beats both
  // guessing and a mismatched resume; the caller picks a new statePath or passes
  // fork:true to descend from the prior run explicitly.
  if (
    opts.projectPath &&
    path.resolve(opts.projectPath) !== path.resolve(meta.projectPath) &&
    !opts.forceFork
  ) {
    throw new Error(
      `statePath ${statePath} belongs to project ${meta.projectPath}, not ${opts.projectPath} — ` +
      `use a different statePath, or pass fork:true to descend from run ${meta.runId} explicitly`,
    );
  }
  // A fork works on the same folder, so it is refused with the rest.
  assertNotHeldElsewhere(meta.runId, statePath);
  if (opts.forceFork) return { mode: 'fork', parentRunId: meta.runId };
  const prior = getRun(meta.runId);
  // A run-meta whose DB row vanished but whose plan is still on disk is treated
  // as resumable (adopt the id) rather than silently minting a new one.
  if (!prior || isResumableStatus(prior.status)) return { mode: 'resume', resumeRunId: meta.runId };
  return { mode: 'fork', parentRunId: meta.runId };
}

/** Persist the checkpoint ledger for auditability (best-effort, never throws). */
function saveCheckpoints(sp: string, state: CheckpointState): void {
  try { writeJsonFile(checkpointsPath(sp), state); } catch { /* */ }
}

/** Public read accessor for the checkpoint ledger (API + UI). */
export function readCheckpoints(statePath: string): CheckpointState | null {
  return readJsonFile<CheckpointState | null>(checkpointsPath(statePath), null);
}

// ── Unit normalization ──────────────────────────────────────────────────────

/**
 * Normalize a pass-rate expressed as EITHER a 0–1 fraction OR a 0–100 percent
 * into the canonical 0–100 percent the orchestrator compares against.
 *
 * The control surfaces historically disagreed on units: the MCP tool documented
 * `targetPassRate` as "0–1" while the orchestrator (and CLI/API) compared a
 * 0–100 `passRate` against it — so an MCP caller passing `0.9` terminated at
 * ~1% pass. We accept both at every boundary: a value in `(0,1]` is treated as
 * a fraction and scaled ×100; any value `>1` is already a percent. `1` therefore
 * means 100%. Clamped to `[0,100]`; non-finite / ≤0 → 0.
 */
export function normalizePassRatePercent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const pct = value <= 1 ? value * 100 : value;
  return Math.min(100, pct);
}

// ── Budget resolution ───────────────────────────────────────────────────────

/**
 * Default cost ceiling (USD) applied to any run that does not explicitly opt out
 * via `unlimited: true`. Without it an un-budgeted run had NO ceiling at all —
 * `maxIterations` (default 100) × ~30-min sessions could spend unbounded money.
 */
export const DEFAULT_BUDGET_USD = 25;

/**
 * Resolve the effective spend cap. Opting out of any ceiling requires an
 * explicit `unlimited: true`; otherwise a positive `budgetUsd` wins and a
 * missing / non-positive budget falls back to `DEFAULT_BUDGET_USD`. Returns the
 * cap in USD, or `null` for a genuinely uncapped (unlimited) run.
 */
export function resolveBudgetUsd(
  budgetUsd: number | null | undefined,
  unlimited: boolean | undefined,
): number | null {
  if (unlimited === true) return null;
  if (typeof budgetUsd === 'number' && budgetUsd > 0) return budgetUsd;
  return DEFAULT_BUDGET_USD;
}

// ── Cost governor ───────────────────────────────────────────────────────────

export function emptyCost(budgetUsd: number | null): HarnessCostTotals {
  return {
    spentUsd: 0, byArea: {}, sessions: 0, budgetUsd, paused: false,
    healUsd: 0, healSessions: 0, healUnmeasuredSessions: 0,
  };
}

function loadCost(sp: string, budgetUsd: number | null): HarnessCostTotals {
  const totals = readJsonFile<HarnessCostTotals>(costPath(sp), emptyCost(budgetUsd));
  return { ...totals, budgetUsd }; // refresh cap from current config
}

function saveCost(sp: string, totals: HarnessCostTotals): void {
  try { writeJsonFile(costPath(sp), totals); } catch { /* */ }
}

/** Returns the projected spend if we run one more session of `nextEstimateUsd`. */
export function projectedSpend(totals: HarnessCostTotals, nextEstimateUsd: number): number {
  return totals.spentUsd + nextEstimateUsd;
}

/** Average per-session cost so far, used as the projected-spend estimate. */
export function avgSessionCost(totals: HarnessCostTotals): number {
  if (totals.sessions === 0) return 0;
  return totals.spentUsd / totals.sessions;
}

/** Decision the budget governor would make if asked to fire one more session. */
export function budgetWouldOverflow(totals: HarnessCostTotals, budgetUsd: number | null): boolean {
  if (budgetUsd == null) return false;
  if (totals.spentUsd >= budgetUsd) return true;
  return projectedSpend(totals, avgSessionCost(totals)) > budgetUsd;
}

/**
 * Per-session spend estimate used for in-flight reservation at launch time.
 * Prefers the running average once any session has settled, falling back to the
 * fixed estimate so the first launches still reserve a non-zero amount.
 */
export function sessionCostEstimate(totals: HarnessCostTotals, fallbackUsd: number): number {
  const avg = avgSessionCost(totals);
  return avg > 0 ? avg : fallbackUsd;
}

/**
 * Budget admission check that also counts spend already reserved by in-flight
 * sessions. Committed spend (`totals.spentUsd`) plus the outstanding reservation
 * (`reservedUsd`) plus the next session's estimate must stay within the cap.
 * This is what closes the (maxConcurrent − 1) overshoot: without `reservedUsd`,
 * the governor reads only settled spend and green-lights every concurrent
 * launch before a single dollar is booked.
 */
export function budgetWouldOverflowReserved(
  totals: HarnessCostTotals,
  reservedUsd: number,
  nextEstimateUsd: number,
  budgetUsd: number | null,
): boolean {
  if (budgetUsd == null) return false;
  const committedPlusInFlight = totals.spentUsd + reservedUsd;
  if (committedPlusInFlight >= budgetUsd) return true;
  return committedPlusInFlight + nextEstimateUsd > budgetUsd;
}

/** Public read accessor for the API + UI. */
export function readHarnessCost(statePath: string): HarnessCostTotals | null {
  return readJsonFile<HarnessCostTotals | null>(costPath(statePath), null);
}

/** Public read accessor for the API + UI: the durable plan, or null when none is on disk. */
export function readHarnessPlan(statePath: string): GamePlan | null {
  return readJsonFile<GamePlan | null>(planPath(statePath), null);
}

function loadPlan(sp: string): GamePlan | null {
  return readJsonFile<GamePlan | null>(planPath(sp), null);
}
function savePlan(sp: string, plan: GamePlan) {
  writeJsonFile(planPath(sp), plan);
}
function loadProgress(sp: string): ProgressEntry[] {
  return readJsonFile<ProgressEntry[]>(progressPath(sp), []);
}
function saveProgress(sp: string, entries: ProgressEntry[]) {
  writeJsonFile(progressPath(sp), entries);
}
function appendProgressEntry(sp: string, entry: ProgressEntry) {
  const entries = loadProgress(sp);
  entries.push(entry);
  saveProgress(sp, entries);
}

// ── Dev Server Lifecycle ────────────────────────────────────────────────────

/**
 * Per-orchestrator handle for the auto-started `next dev` process. Previously a
 * single module-global `devServerProc` — two orchestrators in one process would
 * clobber each other's handle (one's killDevServer could null out or SIGKILL the
 * other's server). Each orchestrator now owns its own handle in its closure.
 */
interface DevServerHandle {
  proc: ChildProcess | null;
}

async function ensureDevServer(projectPath: string, handle: DevServerHandle): Promise<void> {
  // Check if port 3000 is already responding
  const alive = await checkPort(3000);
  if (alive) return;

  if (handle.proc) {
    try { handle.proc.kill(); } catch { /* ignore */ }
  }

  return new Promise((resolve) => {
    const proc = spawn('npx', ['next', 'dev', '--port', '3000'], {
      cwd: projectPath,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
      // On POSIX, detach so the child (and its `next dev` descendants) form a
      // process group we can tree-kill via `process.kill(-pid)` in
      // killDevServer; otherwise a SIGKILL to the shell would orphan node.
      // On Windows we keep the default and tree-kill with `taskkill /T`.
      detached: process.platform !== 'win32',
    });
    handle.proc = proc;

    let resolved = false;
    const timeout = setTimeout(() => {
      if (!resolved) { resolved = true; resolve(); }
    }, 30_000);

    proc.stdout?.on('data', (data: Buffer) => {
      if (!resolved && data.toString().includes('Ready')) {
        resolved = true;
        clearTimeout(timeout);
        resolve();
      }
    });

    proc.on('error', () => {
      if (!resolved) { resolved = true; clearTimeout(timeout); resolve(); }
    });
  });
}

function checkPort(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}`, () => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

export function killDevServer(handle: DevServerHandle): Promise<TreeKillOutcome | null> {
  if (!handle.proc) return Promise.resolve(null);
  const proc = handle.proc;
  handle.proc = null;
  // The dev server is spawned with `shell: true`, so on Windows `proc.pid` is the
  // wrapping `cmd.exe` and `proc.kill()` would orphan the real `next dev` node
  // process holding port 3000. Kill the whole process tree so the port is
  // actually released — through the SAME helper the session timeout uses
  // (`killProcessTree`), so the two kill paths cannot drift apart again. SIGKILL
  // on POSIX because the port must be free immediately; the session keeps the
  // gentler SIGTERM.
  return killProcessTree(proc, { posixSignal: 'SIGKILL' })
    .catch(() => null); // teardown is best-effort — never throw out of a `finally`
}

// ── Self-Healing Fix Session ────────────────────────────────────────────────

/**
 * Pick the verification command for the self-heal pass. We deliberately route
 * through the failing gate's own command so the post-fix check is meaningful
 * for the project type at hand (e.g. on a UE5 C++ tree the hardcoded
 * `npx tsc --noEmit` is a category error — tsc doesn't exist there). Falls
 * back to a `typecheck` / `build` gate if no failing gate carries a command,
 * and ultimately returns `null` so the caller can resolve as healed (we'd
 * rather optimistically advance than silently fail a successful repair).
 */
export function pickHealVerifyCommand(
  failingGates: HealGate[],
  allGates: HealGate[],
): string | null {
  return pickHealVerifyGate(failingGates, allGates)?.command ?? null;
}

type HealGate = { name?: string; type?: string; command?: string; required?: boolean };

/**
 * The gate whose command confirms a repair. A failing REQUIRED gate comes first: judged by an
 * advisory one that was red anyway, a repair that landed was thrown away with its session.
 */
export function pickHealVerifyGate<T extends HealGate>(failingGates: T[], allGates: T[]): T | null {
  return failingGates.find((g) => g.command && g.required)
    ?? failingGates.find((g) => g.command)
    ?? allGates.find((g) => g.type === 'typecheck' && g.command)
    ?? allGates.find((g) => g.type === 'build' && g.command)
    ?? null;
}

/**
 * When verification fails with typecheck/lint errors, spawn a quick fix session.
 * Returns true if the fix succeeded (verification command passes after fix).
 * `verifyCommand` is derived from the failing gate so this works on UE5 trees
 * (no tsc), TypeScript trees (tsc), or any custom gate configured by the user.
 */
/**
 * stdout+stderr budget for the self-heal's post-fix re-run. Mirrors the
 * verifier's own `runCommand` (10 MB) so the confirmation of a repair is never
 * stricter than the gate that demanded it.
 */
export const HEAL_VERIFY_MAX_BUFFER_BYTES = GATE_MAX_BUFFER_BYTES;

export interface SelfHealResult {
  healed: boolean;
  reason?: string;
  /**
   * Whether a `claude -p` fix session was actually spawned. `false` only for the
   * early bail-out below (no verify command) — the ONE path where healing is
   * genuinely free. Anything else spent money, measured or not.
   */
  sessionSpawned: boolean;
  /**
   * Cost the fix session reported, in USD. `undefined` means UNMEASURED, not
   * free: when `sessionSpawned` is true the caller must book an estimate rather
   * than $0, or the budget governor under-counts every heal the CLI stays quiet
   * about.
   */
  costUsd?: number;
}

export async function attemptSelfHeal(
  projectPath: string,
  errors: string[],
  verifyCommand: string | null,
  config: {
    sessionTimeoutMs: number;
    skipPermissions: boolean;
    /** How long the confirming re-run may take: the limit of the gate it re-runs. */
    verifyTimeoutMs?: number;
  },
): Promise<SelfHealResult> {
  if (!verifyCommand) {
    // No reliable command to re-run means no way to CONFIRM a repair. We refuse
    // to optimistically claim `healed` (this used to return true and silently
    // advance) — the area's normal retry will re-attempt under full verification.
    return {
      healed: false,
      sessionSpawned: false,
      reason: 'no verify command available to confirm the fix — not self-certifying',
    };
  }

  const errorSummary = errors.slice(0, 20).join('\n');
  const fixPrompt = `You are a code fixer. The following errors occurred after a code generation session.
Fix ALL errors. Do not add features, do not refactor — ONLY fix the errors.
Read each file mentioned in the errors, understand the issue, and apply minimal fixes.

ERRORS:
${errorSummary}

After fixing, verify by running: ${verifyCommand}
If there are remaining errors, fix those too. Do NOT give up — keep fixing until clean.

When done, output exactly:
${wrapHarnessResult('{"areaId":"self-heal","completed":true,"features":[],"filesCreated":[],"filesModified":[],"learnings":[],"summary":"Fixed errors"}')}`;

  // This is a FULL second `claude -p` session: its cost is real money and must
  // travel back to the caller, which folds it into the same totals the budget
  // governor reads (see `recordHealCost`). Dropping it here was how a run with a
  // $25 ceiling could quietly spend past $25, one gate failure at a time.
  const session = await spawnClaudeSession(fixPrompt, {
    cwd: projectPath,
    allowedTools: ['Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep'],
    skipPermissions: config.skipPermissions,
    enableMcp: true,
    timeoutMs: Math.min(config.sessionTimeoutMs, 300_000), // Max 5 min for fix
  });
  const costUsd = typeof session.costUsd === 'number' ? session.costUsd : undefined;

  // The same runner, output budget and time limit as the gate that asked for the repair: a stricter
  // re-run (Node's 1 MB default once, 60 s later) reports a repair that landed as "still failing"
  // and burns the area's next retry, another full session, on a measurement artefact.
  const run = await runGateCommand(verifyCommand, projectPath, config.verifyTimeoutMs ?? gateTimeoutMs(undefined));
  return {
    healed: run.exitCode === 0,
    sessionSpawned: true,
    ...(run.exitCode === 0 ? {} : {
      reason: run.timedOut ? 'verify command timed out after the fix session' : 'verify command still failing after the fix session',
    }),
    ...(costUsd != null ? { costUsd } : {}),
  };
}

/**
 * The run summary's self-heal line. Healing spawns a second full session per
 * failing gate, so an operator reading only the executor total is reading the
 * wrong number — this states heal spend on its own, and states outright when
 * some of it was booked at the estimate because the CLI reported no cost.
 */
export function formatHealSpendLine(totals: HarnessCostTotals): string {
  const healSessions = totals.healSessions ?? 0;
  if (healSessions === 0) return 'Self-heal spend: $0.00 — no self-heal sessions ran.';
  const healUsd = totals.healUsd ?? 0;
  const unmeasured = totals.healUnmeasuredSessions ?? 0;
  const share = totals.spentUsd > 0 ? ` (${Math.round((healUsd / totals.spentUsd) * 100)}% of total spend)` : '';
  const caveat = unmeasured > 0
    ? ` — ${unmeasured} session${unmeasured === 1 ? '' : 's'} reported no cost and ${unmeasured === 1 ? 'was' : 'were'} booked at the per-session estimate (unmeasured, NOT free)`
    : '';
  return `Self-heal spend: $${healUsd.toFixed(2)} across ${healSessions} heal session${healSessions === 1 ? '' : 's'}${share}${caveat}.`;
}

// ── Gate verdict coverage (the reviewer's agenda) ─────────────────────────────

/** How many times a gate returned each verdict over the run. */
export interface GateVerdictTally { pass: number; fail: number; unverifiable: number }

/** Fold one verification report into the per-gate tally (mutates and returns it). */
export function tallyGateVerdicts(
  tally: Record<string, GateVerdictTally>,
  report: Pick<VerificationReport, 'gates'>,
): Record<string, GateVerdictTally> {
  for (const r of report.gates) {
    const t = tally[r.gate] ?? (tally[r.gate] = { pass: 0, fail: 0, unverifiable: 0 });
    if (r.unverifiable) t.unverifiable += 1;
    else if (r.passed) t.pass += 1;
    else t.fail += 1;
  }
  return tally;
}

/**
 * One line per configured gate: how many verdicts it actually returned over the
 * run. A gate with ZERO real verdicts (never ran, or only ever `unverifiable`) is
 * named LOUDLY — every feature it was meant to judge inherited its "verified"
 * status from the gates that did run, so those features are the reviewer's
 * agenda, not the run's success. The static preflight (`checkSuccessReachable`)
 * deliberately excludes runtime-determined gates (`visual`, `ue-visual`), so the
 * run end is the only place their absence can surface. Making such a gate
 * `required` is NOT the fix — that is how success becomes unreachable.
 */
export function formatGateCoverageLines(
  tally: Record<string, GateVerdictTally>,
  gates: ReadonlyArray<Pick<VerificationGate, 'name' | 'required'>>,
): string[] {
  return gates.map((g) => {
    const t = tally[g.name] ?? { pass: 0, fail: 0, unverifiable: 0 };
    const judged = t.pass + t.fail;
    const kind = g.required ? 'required' : 'advisory';
    if (judged === 0) {
      const why = t.unverifiable > 0
        ? `${t.unverifiable} unverifiable, 0 real verdicts`
        : 'never ran';
      return `Gate coverage: ${g.name} (${kind}) returned NO verdict this run (${why}) — `
        + 'nothing it was meant to judge has been judged; review those features by hand rather than reading them as verified';
    }
    return `Gate coverage: ${g.name} (${kind}) — ${t.pass} pass / ${t.fail} fail`
      + (t.unverifiable > 0 ? ` / ${t.unverifiable} unverifiable` : '');
  });
}

// ── Fan-out review request (review-at-the-fan-out-point) ─────────────────────

const PERCEPTUAL_GATE_TYPES: ReadonlySet<string> = new Set(['visual', 'ue-visual']);

/**
 * An area two or more areas depend on directly is a FAN-OUT POINT: whatever it
 * looks like, every dependent is built on. When one completes and no perceptual
 * gate PASSED in the report that decided it, its dependents are about to inherit
 * an unjudged look, and the run-end coverage agenda would surface that only
 * after all of them were built on top. So the request is due now. Returns the
 * request, or null when the area has <2 dependents, when no perceptual gate is
 * configured (nothing in the plan claims a look), or when one passed. A null
 * report (promoted-with-gaps) counts as no verdict. Pure. It raises the request
 * only; dependents are NOT held, because a hold on a gate that cannot run is a
 * required gate by another name.
 */
export function fanOutReviewRequest(
  plan: Pick<GamePlan, 'areas'>,
  areaId: string,
  report: Pick<VerificationReport, 'gates'> | null,
  gates: ReadonlyArray<Pick<VerificationGate, 'name' | 'type'>>,
): { areaId: string; dependents: string[]; reason: string } | null {
  const dependents = plan.areas.filter(a => a.dependsOn.includes(areaId)).map(a => a.id);
  if (dependents.length < 2) return null;
  const perceptual = gates.filter(g => PERCEPTUAL_GATE_TYPES.has(g.type)).map(g => g.name);
  if (perceptual.length === 0) return null;
  const results = (report?.gates ?? []).filter(r => perceptual.includes(r.gate));
  if (results.some(r => r.passed && !r.unverifiable)) return null;
  const judgedFail = results.some(r => !r.passed && !r.unverifiable);
  const reason = judgedFail
    ? `${perceptual.join('/')} judged it FAIL`
    : `${perceptual.join('/')} returned no verdict`;
  return { areaId, dependents, reason };
}

/** Run-end agenda lines, roots first: one per fan-out point that raised a request. */
export function formatFanOutAgendaLines(
  requests: ReadonlyArray<{ areaId: string; dependents: string[]; reason: string }>,
): string[] {
  return requests.map(r =>
    `Review first: ${r.areaId} (${r.reason}) - ${r.dependents.length} dependent area(s) were built on it: `
    + `${r.dependents.join(', ')}. One fix here reaches all of them; their own items stay on the agenda.`);
}

/**
 * The cap-hit pause reason. The governor stops LAUNCHES and DRAINS what is in
 * flight rather than killing it (a killed session is spent and unmeasured), so
 * settled spend can legitimately end above the cap — say by how much, instead
 * of implying the ceiling held.
 */
export function formatCapReason(totals: HarnessCostTotals, budgetUsd: number | null): string {
  const base = `Cost cap reached: spent $${totals.spentUsd.toFixed(2)} of $${budgetUsd?.toFixed(2)} cap (${totals.sessions} sessions)`;
  if (budgetUsd == null || totals.spentUsd <= budgetUsd) return base;
  return `${base} — overshoot $${(totals.spentUsd - budgetUsd).toFixed(2)} (in-flight sessions were drained to completion, not killed)`;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Heal areas stranded mid-flight by a crash or a previous abandoning build:
 * `pickNextAreas` only ever picks `pending`, so a persisted `in-progress` area
 * would never run again and the target pass rate becomes unreachable. Flips every
 * `in-progress` area back to `pending`. Returns the number healed. Runs on every
 * (re)entry into the loop — the resume/rehydrate path relies on it. Pure.
 */
export function healStrandedAreas(plan: GamePlan): number {
  let healed = 0;
  for (const area of plan.areas) {
    if (area.status === 'in-progress') { area.status = 'pending'; healed += 1; }
  }
  return healed;
}

/** Soft dep resolution: both 'completed' and 'failed' (after max retries) count as resolved. */
function isDependencyResolved(plan: GamePlan, progress: ProgressEntry[], depId: string, maxRetries: number): boolean {
  const dep = plan.areas.find(a => a.id === depId);
  if (!dep) return true; // Unknown dep — don't block
  // A promoted-with-gaps area unblocks dependents just like a clean completion
  // (that's the whole point of the soft-dep promotion) — but it's excluded from
  // the pass-rate numerator so it can't inflate progress.
  if (dep.status === 'completed' || dep.status === 'completed-with-gaps') return true;
  // Failed areas that exhausted retries are treated as resolved (soft deps)
  if (dep.status === 'failed') {
    const retries = progress.filter(p => p.areaId === depId && p.outcome !== 'success').length;
    return retries >= maxRetries;
  }
  return false;
}

/** Pick up to N dependency-resolved areas for the streaming pool. */
function pickNextAreas(plan: GamePlan, maxN: number, progress: ProgressEntry[], maxRetries: number): ModuleArea[] {
  const areas: ModuleArea[] = [];
  for (const area of plan.areas) {
    if (areas.length >= maxN) break;
    if (area.status !== 'pending') continue;
    const depsOk = area.dependsOn.every(depId => isDependencyResolved(plan, progress, depId, maxRetries));
    if (!depsOk) continue;
    areas.push(area);
  }
  return areas;
}

function getRetryCount(progress: ProgressEntry[], areaId: string): number {
  return progress.filter(p => p.areaId === areaId && p.outcome !== 'success').length;
}

/**
 * Feature pass-rate for an area as a 0–1 ratio. A ZERO-feature area is vacuously
 * satisfied (ratio 1): there is nothing to fail, so it must complete on green
 * required gates instead of being trapped below threshold and burning retries
 * forever into completed-with-gaps. (Previously it returned 0 → could never pass
 * even with every required gate green.)
 */
export function computeFeaturePassRate(passingCount: number, totalCount: number): number {
  return totalCount > 0 ? passingCount / totalCount : 1;
}

// ── Orchestrator ────────────────────────────────────────────────────────────

export type HarnessEventListener = (event: HarnessEvent) => void;

export interface HarnessOrchestrator {
  start(): Promise<GameBuildGuide>;
  pause(): void;
  resume(): Promise<GameBuildGuide>;
  getPlan(): GamePlan | null;
  getGuide(): GameBuildGuide | null;
  /** Snapshot of accumulated executor spend + cap. */
  getCost(): HarnessCostTotals;
  /** Stable id of the currently-active run row in `harness_runs`, set on start(). */
  getRunId(): string | null;
  /** Green-checkpoint ledger when git checkpointing is enabled, else null. */
  getCheckpoints(): CheckpointState | null;
  on(listener: HarnessEventListener): () => void;
}

/** Run id generator. Time-prefixed so DB ordering by id roughly matches startedAt. */
export function newRunId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `run_${ts}_${rand}`;
}

/**
 * Options controlling a run's DURABLE IDENTITY.
 * - `resumeRunId`: adopt an existing runId (a rehydrate/resume) — runLoop
 *   reopens the row instead of inserting a new one, so history is one continuous
 *   run across a pause / process restart.
 * - `parentRunId`: provenance for a FORK — a fresh runId is minted, but run-meta
 *   records the parent so a fork is auditable, never a silent fragment.
 */
export interface OrchestratorOptions {
  resumeRunId?: string;
  parentRunId?: string;
}

export function createHarnessOrchestrator(
  config: HarnessConfig,
  opts: OrchestratorOptions = {},
): HarnessOrchestrator {
  const listeners = new Set<HarnessEventListener>();
  let paused = false;
  // Adopt an existing runId on a resume/rehydrate; otherwise runLoop mints one.
  let runId: string | null = opts.resumeRunId ?? null;
  const parentRunId = opts.parentRunId ?? null;
  // This orchestrator's own dev-server handle (see DevServerHandle) — never
  // shared across orchestrators, so one run's teardown can't kill another's.
  const devServer: DevServerHandle = { proc: null };

  /** Persist the current run state as a terminal snapshot in `harness_runs`. */
  function persistTerminal(status: HarnessRunStatus, errorMessage?: string | null): void {
    if (!runId) return;
    try {
      const plan = loadPlan(config.statePath);
      const guide = loadGuide(config.statePath);
      const progress = loadProgress(config.statePath);
      finalizeRun({
        runId,
        status,
        endedAt: new Date().toISOString(),
        plan,
        progress,
        guide,
        cost: { ...cost, byArea: { ...cost.byArea } },
        errorMessage: errorMessage ?? null,
      });
    } catch {
      // Persistence failure must never break the loop — history is best-effort.
    }
  }

  const emit = (event: HarnessEvent) => {
    for (const l of listeners) { try { l(event); } catch { /* */ } }
  };

  const ctx: ProjectContext = {
    projectName: config.projectName,
    projectPath: config.projectPath,
    ueVersion: config.ueVersion,
  };

  // Checkpoint rollback runs `git reset --hard` on the shared working tree; with concurrency
  // >1 that would wipe sibling areas' in-flight edits. Checkpointing assumes sequential
  // execution, so force a single worker whenever it is enabled.
  const maxConcurrent = config.checkpoint === true ? 1 : (config.executor.maxConcurrent ?? 1);
  // Normalize both thresholds so a fraction (0–1) or percent (0–100) is accepted
  // at every boundary; the canonical form is a 0–1 ratio for the feature check.
  const targetPassRatePct = normalizePassRatePercent(config.targetPassRate);
  const areaPassThreshold =
    normalizePassRatePercent(config.executor.areaPassThreshold ?? targetPassRatePct) / 100;
  // Which numerator the stop condition uses. Default 'verified' — a feature's
  // pass must be backed by a passing required gate to count toward the target.
  const passRateBasis = config.passRateBasis ?? 'verified';
  const maxRetries = config.executor.maxRetriesPerArea;
  const budgetUsd = resolveBudgetUsd(config.budgetUsd, config.unlimited);

  if (!fs.existsSync(config.statePath)) {
    fs.mkdirSync(config.statePath, { recursive: true });
  }
  // Snapshot the config so a post-restart rehydrate can rebuild this orchestrator
  // (the in-memory singleton is gone after a restart; disk is the source of truth).
  saveConfigSnapshot(config.statePath, config);

  // Persist + reload running totals so budget enforcement is restart-safe.
  let cost = loadCost(config.statePath, budgetUsd);
  cost.budgetUsd = budgetUsd;

  // In-flight budget reservation: the optimistic estimated spend of sessions
  // that have launched but not yet returned. Lives in memory only (it is never
  // restart-safe — a crash drops all in-flight sessions anyway) and is always
  // reconciled to $0 as each session books its actual cost in recordSessionCost.
  // Maps areaId → reserved estimate so each session releases exactly what it booked.
  const reserved = new Map<string, number>();
  const reservedTotal = () => {
    let sum = 0;
    for (const v of reserved.values()) sum += v;
    return sum;
  };

  // Git checkpointing (opt-in). The checkpointer is created lazily in runLoop
  // once a runId exists, since the branch name is derived from it.
  const checkpointEnabled = config.checkpoint === true;
  let checkpointer: Checkpointer | null = null;

  // Per-gate verdict tally for THIS process's segment of the run (memory only,
  // like the in-flight reservation): the run-end coverage agenda reads it.
  const gateTally: Record<string, GateVerdictTally> = {};

  // Fan-out points that completed without a perceptual PASS, in the order they
  // raised their request: the run-end agenda lists them before the gate lines.
  const fanOutRequests: Array<{ areaId: string; dependents: string[]; reason: string }> = [];

  function raiseFanOutReview(
    plan: GamePlan,
    areaId: string,
    report: Pick<VerificationReport, 'gates'> | null,
    gates: ReadonlyArray<Pick<VerificationGate, 'name' | 'type'>>,
  ): void {
    const req = fanOutReviewRequest(plan, areaId, report, gates);
    if (!req) return;
    fanOutRequests.push(req);
    emit({ type: 'harness:review-request', areaId, iteration: plan.iteration, dependents: req.dependents, reason: req.reason });
  }

  /** Fallback per-session spend (USD) used when the CLI reports no cost, so the budget
   *  governor keeps advancing toward the cap instead of being silently disabled when the
   *  cost signal is absent. Also the seed estimate for the in-flight reservation before
   *  any session has settled an average. */
  const SESSION_COST_ESTIMATE_USD = 0.5;

  /** Returns true when launching one more session would push committed + in-flight
   *  (reserved) spend past the cap. Factoring in `reservedTotal()` is what stops fillPool
   *  from overshooting by up to (maxConcurrent − 1) sessions: settled spend alone is
   *  unchanged until a session returns, so without the reservation every concurrent
   *  launch would be green-lit before a single dollar is booked. */
  function wouldOverflowNow(): boolean {
    const estimate = sessionCostEstimate(cost, SESSION_COST_ESTIMATE_USD);
    return budgetWouldOverflowReserved(cost, reservedTotal(), estimate, budgetUsd);
  }

  /** Optimistically book a session's estimated cost at LAUNCH time so concurrent launches
   *  in fillPool see each other's projected spend. Reconciled to the real cost in
   *  recordSessionCost when the session returns. */
  function reserveSessionCost(areaId: string): void {
    reserved.set(areaId, sessionCostEstimate(cost, SESSION_COST_ESTIMATE_USD));
  }

  /** Record a session's actual cost into the running totals + persist, and RECONCILE by
   *  releasing the launch-time reservation for this area (so the final accounting is exact,
   *  not the optimistic estimate). Always counts the session (so avgSessionCost has a
   *  non-zero denominator and the governor can fire); a missing or non-positive cost falls
   *  back to an estimate rather than dropping the session to $0. */
  function recordSessionCost(areaId: string, costUsd: number | undefined): void {
    // A session that reports no cost (a killed one never does) is booked at what was reserved for it,
    // the running average, and counted: a flat $0.50 pulled the average down and let more start.
    const estimate = reserved.get(areaId) ?? sessionCostEstimate(cost, SESSION_COST_ESTIMATE_USD);
    reserved.delete(areaId); // release the optimistic reservation — actual spend booked below
    const measured = typeof costUsd === 'number' && costUsd > 0;
    const amount = measured ? costUsd : estimate;
    if (!measured) cost.unmeasuredSessions = (cost.unmeasuredSessions ?? 0) + 1;
    cost.sessions += 1;
    cost.spentUsd += amount;
    cost.byArea[areaId] = (cost.byArea[areaId] ?? 0) + amount;
    saveCost(config.statePath, cost);
  }

  /** Reservation key for an in-flight self-heal session — distinct from the area's own
   *  executor reservation so the two can never overwrite each other's entry. */
  const healReservationKey = (areaId: string) => `self-heal:${areaId}`;

  /** Book a self-heal fix session's spend into the SAME totals the governor reads.
   *  `attemptSelfHeal` spawns a full second `claude -p` session; before this the cost was
   *  discarded at the boundary, so a `budgetUsd: 25` run could exceed $25 by one heal per
   *  gate failure — precisely when a run is already going badly and heals repeatedly.
   *  Heal spend lands in `spentUsd` + `byArea` (it is that area's spend) and additionally
   *  in `healUsd` so the run summary can report it on its own line. It is deliberately NOT
   *  counted in `sessions`: that denominator estimates the next EXECUTOR session, and a
   *  5-min heal would drag the average — and therefore the in-flight reservation — down.
   *  A session that reported no cost is booked at the estimate and counted as unmeasured;
   *  an unmeasured spawn must never read as free. */
  function recordHealCost(areaId: string, costUsd: number | undefined): void {
    const estimate = reserved.get(healReservationKey(areaId)) ?? sessionCostEstimate(cost, SESSION_COST_ESTIMATE_USD);
    reserved.delete(healReservationKey(areaId)); // release the optimistic reservation
    const measured = typeof costUsd === 'number' && costUsd > 0;
    const amount = measured ? costUsd : estimate;
    cost.spentUsd += amount;
    cost.byArea[areaId] = (cost.byArea[areaId] ?? 0) + amount;
    cost.healUsd = (cost.healUsd ?? 0) + amount;
    cost.healSessions = (cost.healSessions ?? 0) + 1;
    if (!measured) cost.healUnmeasuredSessions = (cost.healUnmeasuredSessions ?? 0) + 1;
    saveCost(config.statePath, cost);
  }

  /**
   * Roll the working tree back to the last green checkpoint before an area is
   * promoted-with-gaps. No-op when checkpointing is disabled or nothing has been
   * checkpointed yet. Emits `harness:rollback` on success.
   */
  async function rollbackBeforePromote(areaId: string, iteration: number): Promise<void> {
    if (!checkpointer) return;
    const sha = await checkpointer.rollbackToLastGreen();
    if (sha) {
      emit({ type: 'harness:rollback', areaId, iteration, toSha: sha });
      emit({
        type: 'harness:learning',
        learning: `Rolled ${areaId} back to last green checkpoint ${sha.slice(0, 8)} before promoting-with-gaps`,
      });
    }
  }

  // ── Process one area: execute → verify → (self-heal?) → record ──────────

  async function processArea(
    area: ModuleArea,
    plan: GamePlan,
    progress: ProgressEntry[],
    gates: ReturnType<typeof detectGates>,
    guide: GameBuildGuide,
  ): Promise<'completed' | 'partial' | 'failed'> {
    area.status = 'in-progress';
    emit({ type: 'harness:executing', iteration: plan.iteration, areaId: area.id });

    const agentsMd = config.updateAgentsMd ? readAgentsMd(config.statePath) : '';

    const execResult = await executeArea(
      area, plan, progress, ctx, config.executor, agentsMd,
      () => {},
      config.themeDirective,
    );
    recordSessionCost(area.id, execResult.costUsd);

    const parsed = parseAreaResult(execResult.assistantOutput);

    if (!execResult.completed || !parsed) {
      const entry: ProgressEntry = {
        iteration: plan.iteration,
        timestamp: new Date().toISOString(),
        areaId: area.id,
        moduleId: area.moduleId,
        action: 'execute',
        outcome: 'failure',
        summary: `Execution ${execResult.completed ? 'completed but no result markers' : 'failed'}. ${execResult.errors?.join('; ') ?? ''}`,
        durationMs: execResult.durationMs,
        featuresChanged: [],
        errors: execResult.errors,
      };
      appendProgressEntry(config.statePath, entry);
      progress.push(entry);
      return 'failed';
    }

    // ── VERIFY ──────────────────────────────────────────────────────────────

    emit({ type: 'harness:verifying', iteration: plan.iteration, areaId: area.id });

    let verification = await verify(area, plan.iteration, config.projectPath, gates, config.statePath);

    // ── SELF-HEAL: If required gates failed, try to fix inline ──────────────

    if (verification.requiredFailures > 0) {
      // Only CODE failures are self-healable. An UNVERIFIABLE gate (e.g. no UE
      // env for the compile gate) has no code error to fix — exclude it so we
      // never burn a heal session trying to "fix" a missing environment.
      const isRequired = (name: string) => gates.some(g => g.name === name && g.required);
      // Required gates first: the heal prompt carries the first 20 errors, and only these block the area.
      const healableFailures = verification.gates
        .filter(g => !g.passed && !g.unverifiable)
        .sort((a, b) => Number(isRequired(b.gate)) - Number(isRequired(a.gate)));
      // A gate can fail without a line the error parser recognises: its list is then empty, not absent.
      const gateErrors = healableFailures.flatMap(g => (g.errors?.length
        ? g.errors.map(e => e.message)
        : [g.output.trim().slice(0, 500) || `gate "${g.gate}" failed and printed nothing`]));

      // Map failing VerificationResults back to their gate configs (with .command/.type).
      const failingGateConfigs = healableFailures
        .map(r => gates.find(g => g.name === r.gate))
        .filter((g): g is NonNullable<typeof g> => !!g);
      const verifyGate = pickHealVerifyGate(failingGateConfigs, gates);
      const verifyCommand = verifyGate?.command ?? null;

      if (gateErrors.length > 0 && paused) {
        // A pause stops NEW sessions, and a heal is one. The area is retried after a resume.
        emit({
          type: 'harness:learning',
          learning: `Skipping self-heal for ${area.id}: a pause was requested. The area is tried again after a resume.`,
        });
      } else if (gateErrors.length > 0 && wouldOverflowNow()) {
        // A heal is a full second session. Counting its spend is necessary but not
        // sufficient: without this admission check the ceiling could still be
        // crossed by an unbounded number of heals, since heals fire from inside
        // processArea and never pass through fillPool's governor.
        emit({
          type: 'harness:learning',
          learning: `Skipping self-heal for ${area.id} — budget cap reached `
            + `($${cost.spentUsd.toFixed(2)} of $${budgetUsd?.toFixed(2)}); a heal is a full session and would spend past the ceiling`,
        });
      } else if (gateErrors.length > 0) {
        emit({
          type: 'harness:learning',
          learning: `Self-healing: attempting to fix ${gateErrors.length} gate errors for ${area.id}`
            + (verifyCommand ? ` (verify: ${verifyCommand})` : ' (no verify command — cannot confirm)'),
        });

        // Reserve the heal's estimated spend for its duration so concurrent areas
        // see it in flight, exactly like an executor launch.
        reserved.set(healReservationKey(area.id), sessionCostEstimate(cost, SESSION_COST_ESTIMATE_USD));
        let heal: SelfHealResult;
        try {
          heal = await attemptSelfHeal(config.projectPath, gateErrors, verifyCommand, {
            sessionTimeoutMs: config.executor.sessionTimeoutMs,
            skipPermissions: config.executor.skipPermissions,
            verifyTimeoutMs: gateTimeoutMs(verifyGate?.type),
          });
        } catch (err) {
          // A throw after the session spawned still spent money — book the estimate
          // rather than letting a crashed heal read as free, then release.
          recordHealCost(area.id, undefined);
          throw err;
        }
        // Book the heal's spend into the governor's totals BEFORE acting on the
        // outcome, so the cap is honoured even when the heal succeeded.
        if (heal.sessionSpawned) recordHealCost(area.id, heal.costUsd);
        else reserved.delete(healReservationKey(area.id));

        if (heal.healed) {
          // Re-run verification after fix
          verification = await verify(area, plan.iteration, config.projectPath, gates, config.statePath);
          emit({
            type: 'harness:learning',
            learning: `Self-heal ${verification.requiredFailures === 0 ? 'SUCCEEDED' : 'partially helped'} for ${area.id}`,
          });
        } else {
          emit({
            type: 'harness:learning',
            learning: `Self-heal did not hold for ${area.id}: ${heal.reason ?? 'unknown'}`,
          });
        }
      } else if (verification.gates.some(g => g.unverifiable)) {
        emit({
          type: 'harness:learning',
          learning: `Skipping self-heal for ${area.id} — only unverifiable gate(s) failed (no code error to fix; configure the UE env to verify)`,
        });
      }
    }

    // The verdicts this area session finally settled on (post-heal when one ran)
    // feed the run-end coverage agenda: which gates ever judged anything.
    tallyGateVerdicts(gateTally, verification);

    const verifySummary = formatVerificationSummary(verification);

    // ── Update features ────────────────────────────────────────────────────

    // Reconcile reported features against the plan by EXACT normalized match
    // (name or `moduleId::name` id). No fuzzy substring, no force-pass — an
    // unmatched report leaves the plan feature untouched (→ unverified below).
    let matchedFeatures = 0;
    if (parsed.features && parsed.features.length > 0) {
      const { matched } = reconcileReportedFeatures(area.features, parsed.features, plan.iteration);
      matchedFeatures = matched;

      // The model claimed results but NONE resolved to a planned feature. This
      // used to force-pass every feature at quality 4 — the exact "garbage is
      // green" bug. Now we log the mismatch loudly and leave the features
      // unverified (handled below).
      if (matchedFeatures === 0) {
        const reported = parsed.features.map(f => f.name).slice(0, 8).join(', ');
        logger.warn(
          `[harness] Area ${area.id}: executor reported ${parsed.features.length} feature(s) but NONE matched the plan by normalized name/id — leaving them unverified. Reported: ${reported}`,
        );
        emit({
          type: 'harness:learning',
          learning: `No reported features matched the plan for ${area.id} — kept unverified (reported: ${reported})`,
        });
      }
    }

    // ── Outcome ────────────────────────────────────────────────────────────

    const passingCount = area.features.filter(f => f.status === 'pass').length;
    const totalCount = area.features.length;
    const featurePassRate = computeFeaturePassRate(passingCount, totalCount);
    const requiredGatesPassed = verification.requiredFailures === 0;
    // The agent's own "I did not finish" counts: green gates only say that what is there compiles.
    const areaSuccess = requiredGatesPassed && parsed.completed !== false && featurePassRate >= areaPassThreshold;

    // ── Verified-truth bookkeeping ───────────────────────────────────────────
    // A feature's `pass` is VERIFIED only when the area's required gates passed
    // (the real UBT compile / abslog test — an unverifiable gate makes
    // `requiredFailures > 0`, so `requiredGatesPassed` is already false without a
    // UE env). Non-pass features are never verified. This is honest bookkeeping
    // over the gate evidence the loop already produced — no new mechanism.
    // With no required gate configured "none failed" is true of nothing, and proves nothing.
    // Nor is an area its agent left unfinished: counted, it could meet the target and end the run before its retry.
    const hasEvidence = requiredGatesPassed && parsed.completed !== false && gates.some(g => g.required);
    for (const f of area.features) {
      f.verified = f.status === 'pass' ? hasEvidence : false;
    }

    // Verification outcome for the run history: a required gate that could not be
    // evaluated (e.g. no UE env → compile gate) records 'unverifiable' so the
    // area is never silently self-certified.
    const requiredUnverifiable = verification.gates.some(
      g => g.unverifiable && gates.find(x => x.name === g.gate)?.required,
    );
    const verificationOutcome: 'pass' | 'fail' | 'unverifiable' =
      requiredUnverifiable ? 'unverifiable' : requiredGatesPassed ? 'pass' : 'fail';

    area.status = areaSuccess ? 'completed' : 'failed';
    if (areaSuccess) {
      area.completedAt = plan.iteration;
    }

    // Honesty pass: a session ran over this area, so any feature it never
    // reported on is UNVERIFIED — never a silent pass. (Previously areaSuccess
    // force-passed every remaining 'pending' feature at quality 3.)
    markUnreportedUnverified(area.features);

    const entry: ProgressEntry = {
      iteration: plan.iteration,
      timestamp: new Date().toISOString(),
      areaId: area.id,
      moduleId: area.moduleId,
      action: 'execute',
      outcome: areaSuccess ? 'success' : 'partial',
      summary: `${parsed.summary}\n${verifySummary}\nFeatures: ${passingCount}/${totalCount} (${Math.round(featurePassRate * 100)}%)`,
      durationMs: execResult.durationMs,
      featuresChanged: parsed.features?.map(f => f.name) ?? [],
      errors: verification.gates.filter(g => !g.passed).map(g => g.output.slice(0, 200)),
      learnings: parsed.learnings,
      verification: verificationOutcome,
    };
    appendProgressEntry(config.statePath, entry);
    progress.push(entry);

    if (config.updateAgentsMd && parsed.learnings?.length) {
      appendAgentsMd(config.statePath, parsed.learnings);
      emit({ type: 'harness:learning', learning: parsed.learnings.join('; ') });
    }

    if (config.generateGuide && areaSuccess) {
      const step = appendGuideStep(guide, area, parsed, verification, entry);
      guide.cost = { ...cost, byArea: { ...cost.byArea } };
      saveGuide(config.statePath, guide);
      emit({ type: 'harness:guide-updated', step });
    }

    if (areaSuccess) {
      // Snapshot the passing tree as a green checkpoint we can roll back to.
      if (checkpointer) {
        const cp = await checkpointer.commitArea(area.id, plan.iteration);
        if (cp) {
          saveCheckpoints(config.statePath, checkpointer.getState());
          emit({ type: 'harness:checkpoint', areaId: area.id, iteration: plan.iteration, sha: cp.sha });
        } else {
          emit({
            type: 'harness:learning',
            learning: `Checkpoint commit failed for ${area.id} — continuing without a snapshot`,
          });
        }
      }
      emit({ type: 'harness:area-completed', areaId: area.id, iteration: plan.iteration });
      raiseFanOutReview(plan, area.id, verification, gates);
      return 'completed';
    } else {
      emit({
        type: 'harness:area-failed',
        areaId: area.id,
        iteration: plan.iteration,
        reason: `Features: ${passingCount}/${totalCount} (need ${Math.round(areaPassThreshold * 100)}%). Gates: ${verification.requiredFailures} required failures`
          + (parsed.completed === false ? '. The agent reported the area as not finished' : ''),
      });
      return 'partial';
    }
  }

  /**
   * An area that THREW is a failed attempt like any other. Without an entry the retry count never
   * grew, so the area went back to `pending` and was launched again without end - a new paid session
   * each time - and the reason was lost.
   */
  function recordThrownArea(area: ModuleArea, plan: GamePlan, progress: ProgressEntry[], err: unknown): void {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error(`[harness] Area ${area.id} threw: ${err instanceof Error ? err.stack ?? reason : reason}`);
    const entry: ProgressEntry = {
      iteration: plan.iteration,
      timestamp: new Date().toISOString(),
      areaId: area.id,
      moduleId: area.moduleId,
      action: 'execute',
      outcome: 'failure',
      summary: `The attempt stopped on an internal error: ${reason}`,
      durationMs: 0,
      featuresChanged: [],
      errors: [reason],
    };
    progress.push(entry);
    try {
      appendProgressEntry(config.statePath, entry);
    } catch (saveErr) {
      logger.error(`[harness] could not record the failed attempt of ${area.id}: ${saveErr instanceof Error ? saveErr.message : String(saveErr)}`);
    }
    emit({ type: 'harness:area-failed', areaId: area.id, iteration: plan.iteration, reason: entry.summary });
  }

  // ── Streaming Pool Executor ─────────────────────────────────────────────

  /**
   * Process areas using a streaming pool pattern.
   * Starts up to maxConcurrent areas. As each completes, immediately:
   * 1. Record its result
   * 2. Promote failed areas if retries exhausted (soft deps)
   * 3. Pick the next available area and start it
   * This prevents slow areas from blocking fast ones.
   */
  async function runStreamingPool(
    plan: GamePlan,
    progress: ProgressEntry[],
    gates: ReturnType<typeof detectGates>,
    guide: GameBuildGuide,
  ): Promise<void> {
    const active = new Map<string, Promise<{ area: ModuleArea; result: 'completed' | 'partial' | 'failed' }>>();

    function fillPool() {
      while (active.size < maxConcurrent) {
        // A pause (user or budget) must stop NEW launches immediately — the
        // loop body calls fillPool() after each completion, and without this
        // check a pause mid-race still launched replacement 30-minute
        // sessions before the loop top ever saw `paused`.
        if (paused) return;
        // Cost governor: bail before launching anything new if the budget cap
        // has been hit (or projected next-session spend would cross it).
        if (wouldOverflowNow()) {
          if (!cost.paused) {
            cost.paused = true;
            saveCost(config.statePath, cost);
            paused = true;
            // Not `harness:paused` yet: sessions may still be running, and a caller told "paused"
            // may resume at once, which would put a second loop on the same tree. The loop reports
            // the pause when the pool has drained.
            emit({ type: 'harness:learning', learning: `${formatCapReason(cost, budgetUsd)}. No new session will start.` });
          }
          return;
        }
        const candidates = pickNextAreas(plan, maxConcurrent - active.size, progress, maxRetries);
        // Don't pick areas already in the active pool
        const next = candidates.find(a => !active.has(a.id));
        if (!next) break;

        emit({ type: 'harness:iteration', iteration: plan.iteration, areaId: next.id });
        // Reserve this session's estimated cost NOW so the next loop iteration's
        // wouldOverflowNow() sees it and stops launching once projected spend
        // (committed + in-flight reservations) would cross the cap. processArea
        // reconciles to the actual cost via recordSessionCost when it returns.
        reserveSessionCost(next.id);
        const promise = processArea(next, plan, progress, gates, guide)
          .then(result => ({ area: next, result }))
          .catch((err: unknown) => {
            // executeArea threw before recordSessionCost could reconcile —
            // release the reservation so it can't permanently inflate the
            // in-flight total and falsely trip the governor on later launches.
            reserved.delete(next.id);
            recordThrownArea(next, plan, progress, err);
            return { area: next, result: 'failed' as const };
          });
        active.set(next.id, promise);
      }
    }

    try {
      // Seed the pool
      fillPool();

      while (active.size > 0) {
        if (paused) break;

        // Wait for ANY area to complete (streaming, not batched)
        const result = await Promise.race(active.values());
        active.delete(result.area.id);

        // Handle result
        if (result.result !== 'completed') {
          const retries = getRetryCount(progress, result.area.id);
          if (retries < maxRetries) {
            result.area.status = 'pending'; // Retry later
          } else {
            // Exhausted retries — roll the bad session's changes back to the last
            // green checkpoint BEFORE promoting, so this area's broken work can't
            // corrupt earlier passing areas. Then promote-WITH-GAPS to unblock
            // deps: the area is marked 'completed-with-gaps' (NOT 'completed') so
            // it never counts toward the pass-rate numerator.
            await rollbackBeforePromote(result.area.id, plan.iteration);
            result.area.status = 'completed-with-gaps';
            result.area.completedAt = plan.iteration;
            emit({
              type: 'harness:area-completed',
              areaId: result.area.id,
              iteration: plan.iteration,
            });
            emit({
              type: 'harness:learning',
              learning: `Area ${result.area.id} promoted-with-gaps after ${retries} retries — dependents unblocked, but excluded from the pass-rate numerator (unverified)`,
            });
            raiseFanOutReview(plan, result.area.id, null, gates);
          }
        }

        // Save state after each area completes
        updatePlanStats(plan);
        savePlan(config.statePath, plan);
        emit({ type: 'harness:progress', plan });

        // Check pass rate (verified by default; see passRateBasis)
        const passRate = planRatePct(plan, passRateBasis);
        if (passRate >= targetPassRatePct) break;

        // Fill pool with newly unblocked areas
        fillPool();
      }
    } catch (err) {
      // The run ends here, but the sessions beside the failed step are still editing the tree.
      paused = true;
      await Promise.allSettled(active.values());
      throw err;
    }

    // Never abandon in-flight sessions: a pause/target break used to return
    // with up to maxConcurrent live `claude -p` sessions still running — they
    // kept editing the working tree and writing progress/cost/guide files
    // AFTER the run was snapshotted, and their in-memory status flips were
    // never persisted, stranding areas as in-progress on disk. Drain them,
    // then persist the plan they actually produced.
    if (active.size > 0) {
      emit({
        type: 'harness:learning',
        learning: `Draining ${active.size} in-flight session(s) before stopping — no new sessions will launch`,
      });
      await Promise.allSettled(active.values());
      updatePlanStats(plan);
      savePlan(config.statePath, plan);
      emit({ type: 'harness:progress', plan });
    }
  }

  // ── Core Loop ───────────────────────────────────────────────────────────

  /**
   * Read a durable run-state sidecar, REFUSING to continue when it is corrupt.
   *
   * `readJsonFile`'s fallback is correct for a MISSING file (first run) and a lie
   * for a truncated one — and the loop's `loadPlan(...) ?? buildGamePlan(config)`
   * turns that lie into silent data loss: a run that crashed mid-write comes back
   * and rebuilds the plan from scratch, discarding every completed area without
   * an error anywhere. Corruption stops the run loudly instead; the file is left
   * on disk so an operator can inspect it rather than having it quietly replaced.
   */
  function requireRunState<T>(filePath: string, what: string): T | null {
    const read = readJsonFileState<T | null>(filePath, null);
    if (read.state !== 'corrupt') return read.value;
    const detail = `Harness ${what} state file is CORRUPT: ${filePath} — ${read.error}. `
      + 'Refusing to continue — falling back to a default here would silently discard the previous '
      + 'run\'s state. Inspect the file (typically a truncated write from a crashed run); delete it to start over.';
    logger.error(`[harness] ${detail}`);
    emit({ type: 'harness:error', error: detail, fatal: true });
    throw new StateFileCorruptError(filePath, read.error ?? 'unparseable');
  }

  async function runLoop(): Promise<GameBuildGuide> {
    // A MISSING plan means "first run — build one". A CORRUPT plan means the
    // previous run's work is UNREADABLE, and `?? buildGamePlan(config)` would
    // silently restart from scratch: every completed area discarded, no error.
    // Stop and say so instead — the file is left in place for inspection.
    const plan = requireRunState<GamePlan | null>(planPath(config.statePath), 'plan')
      ?? buildGamePlan(config);
    // Same rule for the spend ledger: read as $0 it would silently un-cap the
    // run, since committed spend is the budget governor's only durable input.
    // And for the log and the guide: read as empty, the next save replaced them, and with the log
    // went the retry counts.
    requireRunState<ProgressEntry[] | null>(progressPath(config.statePath), 'progress log');
    requireRunState<GameBuildGuide | null>(path.join(config.statePath, 'guide.json'), 'guide');
    // Only a ledger that passed the check is written back: saving the in-memory totals first put
    // $0 over a damaged file and restarted the cap.
    requireRunState<HarnessCostTotals | null>(costPath(config.statePath), 'cost ledger');
    saveCost(config.statePath, cost);
    // Heal areas stranded mid-flight by a crash or an old abandoning build (also
    // the resume/rehydrate path: a run interrupted mid-area resumes cleanly).
    healStrandedAreas(plan);
    savePlan(config.statePath, plan);
    const guide = loadGuide(config.statePath) ?? createEmptyGuide(plan);
    saveGuide(config.statePath, guide);
    const progress = loadProgress(config.statePath);
    const gates = config.gates.length > 0 ? config.gates : detectGates(config.projectPath);

    // Start dev server for visual gate
    const hasVisualGate = gates.some(g => g.type === 'visual');
    if (hasVisualGate) {
      emit({ type: 'harness:learning', learning: 'Starting dev server for visual gate...' });
      await ensureDevServer(config.projectPath, devServer);
    }

    emit({ type: 'harness:started', config, plan });

    // Launch preflight: warn LOUDLY (never block) when the stop condition can
    // never be satisfied — a required gate that cannot verify under the default
    // 'verified' basis pins the verified rate at 0, so the loop would otherwise
    // grind all maxIterations sessions to the budget cap in silence.
    const reachability = checkSuccessReachable(gates, passRateBasis);
    if (!reachability.reachable && reachability.reason) {
      const detail = `${reachability.reason} (maxIterations ${config.maxIterations}, cap ${budgetUsd != null ? `$${budgetUsd.toFixed(2)}` : 'unlimited'})`;
      logger.warn(`[harness] ${detail}`);
      // `fatal: false` — the API's wiring only flips status on a fatal error,
      // so this surfaces in the event feed without killing the run.
      emit({ type: 'harness:error', error: detail, fatal: false });
    }

    // Change-routing preflight (advisory, same channel as the warning above). Where
    // `checkSuccessReachable` covers REQUIRED gates that cannot verify at all, this names
    // the gates and areas it skips: advisory and runtime-determined gates, and a change
    // class no configured gate reads. It changes no scheduling, `required` flag or
    // pass-rate basis, and a probe failure can never block the run.
    try {
      const routingEnv: RouterEnv = { hasUeEnv: resolveUeEnv() !== null, hasStatePath: Boolean(config.statePath) };
      if (hasVisualGate) {
        routingEnv.devServer = await checkPort(3000);
        let playwrightConfig: string | null = null;
        try { playwrightConfig = fs.readFileSync(path.join(config.projectPath, 'playwright.config.ts'), 'utf-8'); } catch { /* absent: no claim */ }
        routingEnv.visualSpecDiscoverable = visualSpecDiscoverable(playwrightConfig, config.projectPath, config.statePath);
      }
      for (const line of formatChangeRoutingLines(plan.areas, gates, routingEnv, { exclude: reachability.blockingGates })) {
        logger.warn(`[harness] ${line}`);
        emit({ type: 'harness:error', error: line, fatal: false });
      }
    } catch (err) {
      logger.warn(`[harness] change-routing preflight skipped: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Establish the run's durable identity.
    // - Adopted runId (resume/rehydrate): REOPEN the existing row (status→running,
    //   re-register live) so a paused/interrupted/stranded run continues as ONE
    //   run — no new id, no fragmented history. This is the hand-off from the
    //   stranded-run reaper: a reaped 'interrupted' row is resumable here.
    // - No runId (fresh or fork): mint one, INSERT a new row, and bind it to this
    //   statePath in run-meta (recording parentRunId for a fork's provenance).
    const startedAt = new Date().toISOString();
    if (runId) {
      let reopened = false;
      try { reopened = reopenRun(runId); } catch { /* history is best-effort */ }
      if (!reopened) {
        // The adopted row vanished — insert a fresh row under the SAME id so the
        // resume still records history rather than silently losing it.
        try {
          startRun({
            runId,
            projectName: config.projectName,
            projectPath: config.projectPath,
            startedAt,
            themeDirective: config.themeDirective ?? null,
            plan,
            cost: { ...cost, byArea: { ...cost.byArea } },
          });
        } catch { /* best-effort */ }
      }
      // The same run goes on: its start time and the run it was forked from stay what they were.
      const known = readRunMeta(config.statePath);
      const parent = parentRunId ?? (known?.runId === runId ? known.parentRunId : undefined);
      saveRunMeta(config.statePath, {
        runId, projectPath: config.projectPath, statePath: config.statePath,
        startedAt: known?.runId === runId ? known.startedAt : startedAt,
        ...(parent ? { parentRunId: parent } : {}),
      });
    } else {
      runId = newRunId();
      try {
        startRun({
          runId,
          projectName: config.projectName,
          projectPath: config.projectPath,
          startedAt,
          themeDirective: config.themeDirective ?? null,
          plan,
          cost: { ...cost, byArea: { ...cost.byArea } },
        });
      } catch {
        // History is best-effort.
      }
      saveRunMeta(config.statePath, {
        runId, projectPath: config.projectPath, statePath: config.statePath, startedAt,
        ...(parentRunId ? { parentRunId } : {}),
      });
    }

    // Set up git checkpointing once, on the run's own `harness/<runId>` branch.
    if (checkpointEnabled && !checkpointer && runId) {
      // REHYDRATE the ledger from disk. `start()`/`resume()` null the in-memory
      // checkpointer, and a post-restart rehydrate has none at all — without
      // this the checkpointer began empty, re-baselined at the resume-time tree
      // and `rollbackToLastGreen` reset to the WRONG commit while the UI kept
      // rendering the stale on-disk ledger. Only adopt a ledger belonging to
      // THIS run's branch (a fork owns a different one).
      const persisted = readCheckpoints(config.statePath);
      const prior = persisted && persisted.branch === checkpointBranch(runId) ? persisted : null;
      const cp = createCheckpointer(runId, config.projectPath, undefined, prior, config.statePath);
      const ok = await cp.init();
      if (ok) {
        checkpointer = cp;
        saveCheckpoints(config.statePath, cp.getState());
        emit({
          type: 'harness:learning',
          learning: cp.isResumed()
            ? `Git checkpointing RESUMED on branch ${checkpointBranch(runId)} — rehydrated ${cp.getState().checkpoints.length} checkpoint(s); rollback targets the real last green ${cp.lastGreen()?.slice(0, 8)}`
            : `Git checkpointing enabled on branch ${checkpointBranch(runId)} — areas snapshot on pass, roll back to last green on promote-with-gaps`,
        });
      } else {
        emit({
          type: 'harness:learning',
          learning: 'Git checkpointing requested but disabled — project is not a git repo or has no commits',
        });
      }
    }

    // Set when the loop exits because the run was PAUSED (user request OR budget
    // cap) rather than finishing. Without it the paused branch fell THROUGH to
    // the unconditional completion tail below: the run row flipped
    // paused → completed (terminal), `resolveRunIdentity` then FORKED instead of
    // resuming, and the API's event wiring set the in-memory status to
    // 'completed' so `action:'resume'` 409'd with "Harness is not paused".
    let stoppedForPause = false;
    // The last pass of the pool was cut short by a pause, so it has not used up its iteration.
    let passInterrupted = false;
    // Why the loop ended. Announced once, by the tail below, after the summary lines are written.
    let endReason: RunEndReason = 'iterations';

    for (;;) {
      if (paused) {
        if (passInterrupted) {
          plan.iteration -= 1;
          savePlan(config.statePath, plan);
        }
        // `cost.paused` is set only by the budget governor in fillPool, so it
        // distinguishes a cap-hit from a user pause — the reason must not lie.
        emit({
          type: 'harness:paused',
          reason: cost.paused
            ? formatCapReason(cost, budgetUsd)
            : 'User requested pause',
        });
        persistTerminal('paused');
        stoppedForPause = true;
        break;
      }

      const passRate = planRatePct(plan, passRateBasis);
      if (passRate >= targetPassRatePct) {
        endReason = 'target';
        break;
      }

      // Checked after the pause: as the loop condition it let a pause in the last iteration fall
      // through to the completion tail, and a run that was only paused could not be resumed.
      if (plan.iteration >= config.maxIterations) {
        if (plan.areas.every(a => a.status === 'completed' || a.status === 'completed-with-gaps')) endReason = 'areas-done';
        break;
      }
      plan.iteration++;
      emit({ type: 'harness:planning', iteration: plan.iteration });

      // Check if any areas can run
      const candidates = pickNextAreas(plan, maxConcurrent, progress, maxRetries);
      if (candidates.length === 0) {
        // Try promoting failed areas that exhausted retries
        let promoted = false;
        for (const area of plan.areas) {
          if (area.status === 'failed') {
            const retries = getRetryCount(progress, area.id);
            if (retries >= maxRetries) {
              // Discard this area's broken work back to the last green checkpoint
              // before promoting-WITH-GAPS (see runStreamingPool for rationale):
              // 'completed-with-gaps' unblocks dependents but is excluded from
              // the pass-rate numerator.
              await rollbackBeforePromote(area.id, plan.iteration);
              area.status = 'completed-with-gaps';
              area.completedAt = plan.iteration;
              emit({ type: 'harness:area-completed', areaId: area.id, iteration: plan.iteration });
              emit({ type: 'harness:learning', learning: `Promoted-with-gaps ${area.id} to unblock dependents (excluded from pass-rate)` });
              promoted = true;
            } else {
              area.status = 'pending';
              promoted = true;
            }
          }
        }
        if (promoted) {
          updatePlanStats(plan);
          savePlan(config.statePath, plan);
          continue;
        }

        // Check if everything is done (a gapped area is terminal too)
        const allDone = plan.areas.every(
          a => a.status === 'completed' || a.status === 'completed-with-gaps',
        );
        if (allDone || plan.areas.filter(a => a.status === 'pending').length === 0) {
          endReason = 'areas-done';
          break;
        }

        // Safety: nothing can advance
        emit({ type: 'harness:error', error: 'No areas can advance — halting', fatal: true });
        persistTerminal('error', 'No areas can advance — halting');
        runId = null;
        break;
      }

      // Run streaming pool for this iteration
      savePlan(config.statePath, plan);
      await runStreamingPool(plan, progress, gates, guide);
      passInterrupted = paused;

      updatePlanStats(plan);
      savePlan(config.statePath, plan);
    }

    // Run summary: self-heal spend gets its OWN line. It is a second full
    // `claude -p` session per failing gate, so an operator reading the executor
    // totals alone would be looking at the wrong number — and a heal that
    // reported no cost says so instead of reading as free.
    const healLine = formatHealSpendLine(cost);
    guide.cost = { ...cost, byArea: { ...cost.byArea } };
    if (!guide.learnings.includes(healLine)) guide.learnings.push(healLine);
    emit({ type: 'harness:learning', learning: healLine });
    const unreported = cost.unmeasuredSessions ?? 0;
    if (unreported > 0) {
      const line = `Estimated spend: ${unreported} of ${cost.sessions} session(s) reported no cost and were booked at the average of the others. The total is an estimate by that much.`;
      if (!guide.learnings.includes(line)) guide.learnings.push(line);
      emit({ type: 'harness:learning', learning: line });
    }

    // Gate coverage agenda: per gate, how many verdicts it actually returned.
    // A gate with none is named here because nowhere else can — the static
    // preflight skips runtime-determined gates on purpose. Emitted only when a
    // session ran this segment, so a resume that did nothing adds no lines.
    if (Object.keys(gateTally).length > 0) {
      for (const line of [...formatFanOutAgendaLines(fanOutRequests), ...formatGateCoverageLines(gateTally, gates)]) {
        if (!guide.learnings.includes(line)) guide.learnings.push(line);
        emit({ type: 'harness:learning', learning: line });
      }
    }

    // Cleanup (dev server teardown happens in runLoopWithErrorCapture's
    // `finally` so it also covers every error/crash/early-return path).
    savePlan(config.statePath, plan);
    saveGuide(config.statePath, guide);

    // A PAUSED run is not a finished run. Leave the `harness_runs` row on
    // 'paused' and keep `runId` intact so resume continues the SAME run —
    // in-process (the API's status stays 'paused', so `action:'resume'` is
    // accepted) and across a server restart (`resolveRunIdentity` sees a
    // resumable status and resumes instead of forking a new id).
    if (stoppedForPause) return guide;

    // An error already ended the run: it has been reported and its row is closed.
    if (!runId) return guide;
    emit({ type: 'harness:completed', plan, guide, reason: endReason });
    // Falling out of the loop (maxIterations or all areas resolved) — also a
    // terminal completion.
    persistTerminal('completed');
    runId = null;
    return guide;
  }

  async function runLoopWithErrorCapture(): Promise<GameBuildGuide> {
    try {
      return await runLoop();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (runId) {
        persistTerminal('error', msg);
        runId = null;
      }
      throw err;
    } finally {
      // Tear down the dev server on EVERY exit path — normal completion,
      // pause/early-return breaks, and thrown/crashed errors — so we never
      // leak a `next dev` process bound to port 3000 across runs. Awaited so the
      // tree-kill's outcome is known before the run's promise settles.
      await killDevServer(devServer);
    }
  }

  return {
    async start() { paused = false; cost = loadCost(config.statePath, budgetUsd); cost.paused = false; checkpointer = null; return runLoopWithErrorCapture(); },
    pause() { paused = true; },
    async resume() {
      if (runId) assertNotHeldElsewhere(runId, config.statePath);
      paused = false;
      cost.paused = false;
      return runLoopWithErrorCapture();
    },
    getPlan() { return loadPlan(config.statePath); },
    getGuide() { return loadGuide(config.statePath); },
    getCost() { return { ...cost, byArea: { ...cost.byArea } }; },
    getRunId() { return runId; },
    getCheckpoints() { return checkpointer?.getState() ?? readCheckpoints(config.statePath); },
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

// ── Rehydration (resume after a process restart) ─────────────────────────────

export interface RehydratedRun {
  orchestrator: HarnessOrchestrator;
  runId: string;
  config: HarnessConfig;
}

/**
 * Rebuild an orchestrator for a run whose in-memory singleton was lost to a
 * process restart. Reads the durable `run-meta.json` (statePath ⇄ runId) and the
 * `harness-config.json` snapshot from disk and reconstructs the orchestrator
 * ADOPTING the same runId — so `resume()` continues the SAME run (its plan,
 * progress, cost, and history are all on disk). Returns null when no resumable
 * run is bound to this statePath, and throws when another live process works on it.
 *
 * The stranded-run reaper marks a crashed run 'interrupted'; this is the path
 * that makes such a run resumable again (via `reopenRun` inside runLoop).
 */
export function rehydrateHarnessOrchestrator(statePath: string): RehydratedRun | null {
  const meta = readRunMeta(statePath);
  if (!meta) return null;
  const config = readConfigSnapshot(statePath);
  if (!config) return null;
  assertNotHeldElsewhere(meta.runId, statePath);
  const orchestrator = createHarnessOrchestrator(config, { resumeRunId: meta.runId });
  return { orchestrator, runId: meta.runId, config };
}

// ── Default Config Factory ──────────────────────────────────────────────────

export function createDefaultConfig(overrides: Partial<HarnessConfig> & {
  projectPath: string;
  projectName: string;
  ueVersion: string;
  /** Opt-in the UE automation-test gate (advisory, behind the compile gate). */
  ueTests?: boolean;
  /** Automation test filter for the ue-test gate (default "Project"). */
  ueTestFilter?: string;
  /** Opt-in the advisory `ue-visual` game-runs gate (boots the game, judges a frame). */
  ueVisual?: boolean;
}): HarnessConfig {
  return {
    projectPath: overrides.projectPath,
    projectName: overrides.projectName,
    ueVersion: overrides.ueVersion,
    statePath: overrides.statePath ?? path.join(overrides.projectPath, '.harness'),
    executor: overrides.executor ?? {
      sessionTimeoutMs: 30 * 60 * 1000,
      maxRetriesPerArea: 3,
      allowedTools: ['Bash', 'Read', 'Edit', 'Write', 'Glob', 'Grep'],
      skipPermissions: true,
      bareMode: false,
    },
    gates: overrides.gates ?? detectGates(overrides.projectPath, {
      ...(overrides.ueTests != null ? { ueTests: overrides.ueTests } : {}),
      ...(overrides.ueTestFilter != null ? { ueTestFilter: overrides.ueTestFilter } : {}),
      ...(overrides.ueVisual != null ? { ueVisual: overrides.ueVisual } : {}),
    }),
    maxIterations: overrides.maxIterations ?? 100,
    generateGuide: overrides.generateGuide ?? true,
    updateAgentsMd: overrides.updateAgentsMd ?? true,
    // Canonicalize to 0–100 percent so a caller passing a 0–1 fraction (e.g. the
    // MCP tool's documented 0.9) doesn't terminate the loop at ~1% pass.
    targetPassRate: normalizePassRatePercent(overrides.targetPassRate ?? 90),
    // Stop condition uses the VERIFIED (gate-backed) numerator by default; a
    // caller can opt into legacy self-reported counting explicitly.
    passRateBasis: overrides.passRateBasis ?? 'verified',
    areas: overrides.areas,
    ...(overrides.budgetUsd != null ? { budgetUsd: overrides.budgetUsd } : {}),
    ...(overrides.unlimited != null ? { unlimited: overrides.unlimited } : {}),
    ...(overrides.themeDirective != null ? { themeDirective: overrides.themeDirective } : {}),
    ...(overrides.checkpoint != null ? { checkpoint: overrides.checkpoint } : {}),
  };
}
