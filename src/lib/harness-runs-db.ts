/**
 * Harness run history — persistent per-run snapshots so the user can compare
 * builder runs over time (pass-rate, cost, duration, area regressions).
 *
 * Rows live in `harness_runs` alongside the rest of `~/.pof/pof.db`. Each row
 * is one orchestrator run identified by a `runId` (the orchestrator picks one
 * at start). `status` advances `running` → `completed | paused | error`.
 */

import { getDb } from '@/lib/db';
import { pidAlive } from '@/lib/council/slots';
import { addMissingColumns } from '@/lib/db-utils';
import { logger } from '@/lib/logger';
import type {
  GameBuildGuide,
  GamePlan,
  HarnessCostTotals,
  ProgressEntry,
} from '@/lib/harness/types';

export type HarnessRunStatus = 'running' | 'completed' | 'paused' | 'error' | 'interrupted';

export interface HarnessRunRow {
  runId: string;
  projectName: string;
  projectPath: string;
  status: HarnessRunStatus;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  iteration: number;
  totalFeatures: number;
  passingFeatures: number;
  passRate: number; // 0-100
  totalAreas: number;
  completedAreas: number;
  failedAreas: number;
  gappedAreas: number;
  spentUsd: number;
  budgetUsd: number | null;
  sessions: number;
  themeDirective: string | null;
  errorMessage: string | null;
  /** JSON-encoded full GamePlan snapshot (final) */
  planJson: string;
  /** JSON-encoded full ProgressEntry[] snapshot (final) */
  progressJson: string;
  /** JSON-encoded GameBuildGuide snapshot (may be null if never generated) */
  guideJson: string | null;
  /** JSON-encoded HarnessCostTotals snapshot */
  costJson: string;
}

export interface HarnessRunSummary {
  runId: string;
  projectName: string;
  projectPath: string;
  status: HarnessRunStatus;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  iteration: number;
  totalFeatures: number;
  passingFeatures: number;
  passRate: number;
  totalAreas: number;
  completedAreas: number;
  failedAreas: number;
  gappedAreas: number;
  spentUsd: number;
  budgetUsd: number | null;
  sessions: number;
  themeDirective: string | null;
  errorMessage: string | null;
}

export interface HarnessRunDetail extends HarnessRunSummary {
  /** The process that last worked on the run; null when the row predates the record. */
  ownerPid?: number | null;
  plan: GamePlan | null;
  progress: ProgressEntry[];
  guide: GameBuildGuide | null;
  cost: HarnessCostTotals | null;
}

function ensureTable(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS harness_runs (
      run_id TEXT PRIMARY KEY,
      project_name TEXT NOT NULL,
      project_path TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','completed','paused','error','interrupted')),
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_ms INTEGER,
      iteration INTEGER NOT NULL DEFAULT 0,
      total_features INTEGER NOT NULL DEFAULT 0,
      passing_features INTEGER NOT NULL DEFAULT 0,
      pass_rate REAL NOT NULL DEFAULT 0,
      total_areas INTEGER NOT NULL DEFAULT 0,
      completed_areas INTEGER NOT NULL DEFAULT 0,
      failed_areas INTEGER NOT NULL DEFAULT 0,
      gapped_areas INTEGER NOT NULL DEFAULT 0,
      spent_usd REAL NOT NULL DEFAULT 0,
      budget_usd REAL,
      sessions INTEGER NOT NULL DEFAULT 0,
      theme_directive TEXT,
      error_message TEXT,
      plan_json TEXT NOT NULL DEFAULT '{}',
      progress_json TEXT NOT NULL DEFAULT '[]',
      guide_json TEXT,
      cost_json TEXT NOT NULL DEFAULT '{}'
    )
  `);
  migrateInterruptedStatus();
  addLaterColumns();
  getDb().exec(`
    CREATE INDEX IF NOT EXISTS idx_harness_runs_started
    ON harness_runs(started_at DESC)
  `);
  getDb().exec(`
    CREATE INDEX IF NOT EXISTS idx_harness_runs_project
    ON harness_runs(project_path, started_at DESC)
  `);
}

/**
 * A pre-existing `harness_runs` table baked its CHECK constraint WITHOUT
 * 'interrupted', which would reject the reaper's terminal write. SQLite can't
 * ALTER a CHECK in place, so rebuild the table (preserving rows) only when the
 * stored schema is the old one. Idempotent + cheap: it inspects `sqlite_master`
 * and no-ops once the constraint already allows 'interrupted'.
 */
function migrateInterruptedStatus(): void {
  const row = getDb()
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'harness_runs'`)
    .get() as { sql?: string } | undefined;
  const sql = row?.sql ?? '';
  if (!sql || sql.includes("'interrupted'")) return; // already migrated (or fresh)

  const db = getDb();
  db.exec('BEGIN');
  try {
    db.exec('ALTER TABLE harness_runs RENAME TO harness_runs_old');
    db.exec(`
      CREATE TABLE harness_runs (
        run_id TEXT PRIMARY KEY,
        project_name TEXT NOT NULL,
        project_path TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('running','completed','paused','error','interrupted')),
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_ms INTEGER,
        iteration INTEGER NOT NULL DEFAULT 0,
        total_features INTEGER NOT NULL DEFAULT 0,
        passing_features INTEGER NOT NULL DEFAULT 0,
        pass_rate REAL NOT NULL DEFAULT 0,
        total_areas INTEGER NOT NULL DEFAULT 0,
        completed_areas INTEGER NOT NULL DEFAULT 0,
        failed_areas INTEGER NOT NULL DEFAULT 0,
        gapped_areas INTEGER NOT NULL DEFAULT 0,
        spent_usd REAL NOT NULL DEFAULT 0,
        budget_usd REAL,
        sessions INTEGER NOT NULL DEFAULT 0,
        theme_directive TEXT,
        error_message TEXT,
        plan_json TEXT NOT NULL DEFAULT '{}',
        progress_json TEXT NOT NULL DEFAULT '[]',
        guide_json TEXT,
        cost_json TEXT NOT NULL DEFAULT '{}'
      )
    `);
    // Explicit column list (NOT SELECT *) — the old table predates gapped_areas,
    // so a positional copy would mismatch. gapped_areas takes its DEFAULT 0.
    db.exec(`
      INSERT INTO harness_runs (
        run_id, project_name, project_path, status, started_at, ended_at, duration_ms,
        iteration, total_features, passing_features, pass_rate,
        total_areas, completed_areas, failed_areas,
        spent_usd, budget_usd, sessions, theme_directive, error_message,
        plan_json, progress_json, guide_json, cost_json
      )
      SELECT
        run_id, project_name, project_path, status, started_at, ended_at, duration_ms,
        iteration, total_features, passing_features, pass_rate,
        total_areas, completed_areas, failed_areas,
        spent_usd, budget_usd, sessions, theme_directive, error_message,
        plan_json, progress_json, guide_json, cost_json
      FROM harness_runs_old
    `);
    db.exec('DROP TABLE harness_runs_old');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Columns that came after the table: a table may have the current CHECK and still predate them. */
function addLaterColumns(): void {
  addMissingColumns(getDb(), 'harness_runs', {
    gapped_areas: 'INTEGER NOT NULL DEFAULT 0',
    // The process working on the run (NULL = recorded before this column existed).
    owner_pid: 'INTEGER',
  });
}

// ── Stranded-run reaper ───────────────────────────────────────────────────────
//
// The orchestrator's live state is purely in-memory: a crash (or a process
// restart) strands its `harness_runs` row in 'running' forever, since only the
// in-process `finalizeRun` ever advances it. `liveRuns` tracks the runIds that
// ARE currently owned by an orchestrator in THIS process — `startRun` registers,
// `finalizeRun` releases — so the reaper can mark every OTHER 'running' row as
// 'interrupted' without touching a genuinely-active run. A run can also belong to
// another process on this database (the command line, `run-harness.ts`): its row
// carries that process's id, and it is left alone while the process is alive.

const liveRuns = new Set<string>();
let reapedOnce = false;

/**
 * Mark rows stuck in 'running' that no live orchestrator owns as 'interrupted'
 * (a terminal status) with a reason. Excludes `liveRuns` so an active run in
 * this process is never falsely reaped, and runs whose owner is another process
 * that is still alive. Returns the number of rows reaped.
 */
export function reapStrandedRuns(): number {
  ensureTable();
  const rows = getDb()
    .prepare(`SELECT run_id, owner_pid FROM harness_runs WHERE status = 'running'`)
    .all() as Array<{ run_id: string; owner_pid: number | null }>;
  const heldElsewhere = (pid: number | null) => pid !== null && pid !== process.pid && pidAlive(pid);
  const stranded = rows.filter((r) => !liveRuns.has(r.run_id) && !heldElsewhere(r.owner_pid)).map((r) => r.run_id);
  if (stranded.length === 0) return 0;

  const now = new Date().toISOString();
  const stmt = getDb().prepare(`
    UPDATE harness_runs SET
      status = 'interrupted',
      ended_at = COALESCE(ended_at, @ended_at),
      error_message = COALESCE(error_message, @reason)
    WHERE run_id = @run_id AND status = 'running'
  `);
  const reason = 'Run interrupted — process ended without a terminal status (reaped)';
  const tx = getDb().transaction((ids: string[]) => {
    for (const id of ids) stmt.run({ run_id: id, ended_at: now, reason });
  });
  tx(stranded);
  return stranded.length;
}

/**
 * Re-adopt an existing run for a resume after a process restart (or a reaped
 * stranded run). Flips the row back to 'running', clears its terminal
 * `ended_at`/`error_message`, and RE-REGISTERS it as live in this process so a
 * concurrent reaper cannot interrupt the freshly-resumed run out from under the
 * orchestrator. Returns false when no such row exists (the caller should mint a
 * fresh run instead). Idempotent.
 *
 * This is the hand-off target for the reaper: a run marked 'interrupted' is not
 * dead — `reopenRun` makes it resumable again.
 */
export function reopenRun(runId: string): boolean {
  ensureTable();
  const row = getDb()
    .prepare('SELECT run_id FROM harness_runs WHERE run_id = ?')
    .get(runId) as { run_id?: string } | undefined;
  if (!row?.run_id) return false;
  // Register live BEFORE flipping status so a racing reaper never sees it as an
  // unowned 'running' row.
  liveRuns.add(runId);
  getDb().prepare(`
    UPDATE harness_runs SET status = 'running', ended_at = NULL, error_message = NULL, owner_pid = @owner_pid
    WHERE run_id = @run_id
  `).run({ run_id: runId, owner_pid: process.pid });
  return true;
}

/** Run the reaper once per process, on the first read/status access where it succeeds. */
function maybeReapOnce(): void {
  if (reapedOnce) return;
  try {
    reapStrandedRuns();
    reapedOnce = true;
  } catch (e) {
    // The history can still be read; the next look tries again.
    logger.warn(`[harness-runs] runs left by a dead process are not marked yet: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function deriveStats(plan: GamePlan | null, cost: HarnessCostTotals | null) {
  const totalFeatures = plan?.totalFeatures ?? 0;
  const passingFeatures = plan?.passingFeatures ?? 0;
  const passRate = totalFeatures > 0 ? (passingFeatures / totalFeatures) * 100 : 0;
  const totalAreas = plan?.areas.length ?? 0;
  const completedAreas = plan?.areas.filter((a) => a.status === 'completed').length ?? 0;
  const failedAreas = plan?.areas.filter((a) => a.status === 'failed').length ?? 0;
  const gappedAreas = plan?.areas.filter((a) => a.status === 'completed-with-gaps').length ?? 0;
  return {
    iteration: plan?.iteration ?? 0,
    totalFeatures,
    passingFeatures,
    passRate,
    totalAreas,
    completedAreas,
    failedAreas,
    gappedAreas,
    spentUsd: cost?.spentUsd ?? 0,
    budgetUsd: cost?.budgetUsd ?? null,
    sessions: cost?.sessions ?? 0,
  };
}

export interface RunStartInput {
  runId: string;
  projectName: string;
  projectPath: string;
  startedAt: string;
  themeDirective?: string | null;
  plan: GamePlan | null;
  cost: HarnessCostTotals | null;
}

/** Insert a fresh row in `running` state at orchestrator start. */
export function startRun(input: RunStartInput): void {
  ensureTable();
  // Register as live BEFORE the row exists so a concurrent reaper never sees it
  // as an unowned 'running' row and interrupts it out from under the orchestrator.
  liveRuns.add(input.runId);
  const s = deriveStats(input.plan, input.cost);
  getDb().prepare(`
    INSERT INTO harness_runs (
      run_id, project_name, project_path, status, started_at,
      iteration, total_features, passing_features, pass_rate,
      total_areas, completed_areas, failed_areas, gapped_areas,
      spent_usd, budget_usd, sessions,
      theme_directive, owner_pid,
      plan_json, progress_json, guide_json, cost_json
    ) VALUES (
      @run_id, @project_name, @project_path, 'running', @started_at,
      @iteration, @total_features, @passing_features, @pass_rate,
      @total_areas, @completed_areas, @failed_areas, @gapped_areas,
      @spent_usd, @budget_usd, @sessions,
      @theme_directive, @owner_pid,
      @plan_json, '[]', NULL, @cost_json
    )
  `).run({
    run_id: input.runId,
    project_name: input.projectName,
    project_path: input.projectPath,
    started_at: input.startedAt,
    iteration: s.iteration,
    total_features: s.totalFeatures,
    passing_features: s.passingFeatures,
    pass_rate: s.passRate,
    total_areas: s.totalAreas,
    completed_areas: s.completedAreas,
    failed_areas: s.failedAreas,
    gapped_areas: s.gappedAreas,
    spent_usd: s.spentUsd,
    budget_usd: s.budgetUsd,
    sessions: s.sessions,
    theme_directive: input.themeDirective ?? null,
    owner_pid: process.pid,
    plan_json: JSON.stringify(input.plan ?? {}),
    cost_json: JSON.stringify(input.cost ?? {}),
  });
}

export interface RunFinalizeInput {
  runId: string;
  status: HarnessRunStatus;
  endedAt: string;
  plan: GamePlan | null;
  progress: ProgressEntry[];
  guide: GameBuildGuide | null;
  cost: HarnessCostTotals | null;
  errorMessage?: string | null;
}

/**
 * Snapshot final plan/progress/guide/cost and mark the run terminal. Idempotent
 * for the same `runId` — the latest call wins so a paused→resume that then
 * completes overwrites the paused snapshot. The caller inserts the row at the start on a
 * best-effort basis, so a run without one is said here: its result is not stored anywhere else.
 */
export function finalizeRun(input: RunFinalizeInput): void {
  ensureTable();
  // The run reached a terminal status in-process — it is no longer live, so the
  // reaper may consider its row settled.
  liveRuns.delete(input.runId);
  const s = deriveStats(input.plan, input.cost);
  const row = getDb()
    .prepare('SELECT started_at FROM harness_runs WHERE run_id = ?')
    .get(input.runId) as { started_at?: string } | undefined;
  const startedAt = row?.started_at ? Date.parse(row.started_at) : NaN;
  const endedAtMs = Date.parse(input.endedAt);
  const durationMs = Number.isFinite(startedAt) && Number.isFinite(endedAtMs)
    ? Math.max(0, endedAtMs - startedAt)
    : null;

  const { changes } = getDb().prepare(`
    UPDATE harness_runs SET
      status = @status,
      ended_at = @ended_at,
      duration_ms = @duration_ms,
      iteration = @iteration,
      total_features = @total_features,
      passing_features = @passing_features,
      pass_rate = @pass_rate,
      total_areas = @total_areas,
      completed_areas = @completed_areas,
      failed_areas = @failed_areas,
      gapped_areas = @gapped_areas,
      spent_usd = @spent_usd,
      budget_usd = @budget_usd,
      sessions = @sessions,
      error_message = @error_message,
      plan_json = @plan_json,
      progress_json = @progress_json,
      guide_json = @guide_json,
      cost_json = @cost_json
    WHERE run_id = @run_id
  `).run({
    run_id: input.runId,
    status: input.status,
    ended_at: input.endedAt,
    duration_ms: durationMs,
    iteration: s.iteration,
    total_features: s.totalFeatures,
    passing_features: s.passingFeatures,
    pass_rate: s.passRate,
    total_areas: s.totalAreas,
    completed_areas: s.completedAreas,
    failed_areas: s.failedAreas,
    gapped_areas: s.gappedAreas,
    spent_usd: s.spentUsd,
    budget_usd: s.budgetUsd,
    sessions: s.sessions,
    error_message: input.errorMessage ?? null,
    plan_json: JSON.stringify(input.plan ?? {}),
    progress_json: JSON.stringify(input.progress),
    guide_json: input.guide ? JSON.stringify(input.guide) : null,
    cost_json: JSON.stringify(input.cost ?? {}),
  });
  if (changes === 0) {
    logger.error(`[harness-runs] the result of run ${input.runId} (${input.status}) is not stored: the run was never recorded`);
  }
}

function rowToSummary(row: Record<string, unknown>): HarnessRunSummary {
  return {
    runId: row.run_id as string,
    projectName: row.project_name as string,
    projectPath: row.project_path as string,
    status: row.status as HarnessRunStatus,
    startedAt: row.started_at as string,
    endedAt: (row.ended_at as string | null) ?? null,
    durationMs: (row.duration_ms as number | null) ?? null,
    iteration: (row.iteration as number) ?? 0,
    totalFeatures: (row.total_features as number) ?? 0,
    passingFeatures: (row.passing_features as number) ?? 0,
    passRate: (row.pass_rate as number) ?? 0,
    totalAreas: (row.total_areas as number) ?? 0,
    completedAreas: (row.completed_areas as number) ?? 0,
    failedAreas: (row.failed_areas as number) ?? 0,
    gappedAreas: (row.gapped_areas as number) ?? 0,
    spentUsd: (row.spent_usd as number) ?? 0,
    budgetUsd: (row.budget_usd as number | null) ?? null,
    sessions: (row.sessions as number) ?? 0,
    themeDirective: (row.theme_directive as string | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
  };
}

function safeParse<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

function rowToDetail(row: Record<string, unknown>): HarnessRunDetail {
  const summary = rowToSummary(row);
  return {
    ...summary,
    ownerPid: (row.owner_pid as number | null) ?? null,
    plan: safeParse<GamePlan | null>(row.plan_json as string, null),
    progress: safeParse<ProgressEntry[]>(row.progress_json as string, []),
    guide: safeParse<GameBuildGuide | null>(row.guide_json as string | null, null),
    cost: safeParse<HarnessCostTotals | null>(row.cost_json as string, null),
  };
}

export function listRuns(opts: { limit?: number; projectPath?: string } = {}): HarnessRunSummary[] {
  ensureTable();
  maybeReapOnce();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 500);
  const sql = opts.projectPath
    ? `SELECT run_id, project_name, project_path, status, started_at, ended_at, duration_ms,
              iteration, total_features, passing_features, pass_rate,
              total_areas, completed_areas, failed_areas, gapped_areas,
              spent_usd, budget_usd, sessions, theme_directive, error_message
       FROM harness_runs WHERE project_path = ? ORDER BY started_at DESC LIMIT ?`
    : `SELECT run_id, project_name, project_path, status, started_at, ended_at, duration_ms,
              iteration, total_features, passing_features, pass_rate,
              total_areas, completed_areas, failed_areas, gapped_areas,
              spent_usd, budget_usd, sessions, theme_directive, error_message
       FROM harness_runs ORDER BY started_at DESC LIMIT ?`;
  const args = opts.projectPath ? [opts.projectPath, limit] : [limit];
  const rows = getDb().prepare(sql).all(...args) as Record<string, unknown>[];
  return rows.map(rowToSummary);
}

export function getRun(runId: string): HarnessRunDetail | null {
  ensureTable();
  maybeReapOnce();
  const row = getDb()
    .prepare('SELECT * FROM harness_runs WHERE run_id = ?')
    .get(runId) as Record<string, unknown> | undefined;
  return row ? rowToDetail(row) : null;
}

export function deleteRun(runId: string): boolean {
  ensureTable();
  const info = getDb().prepare('DELETE FROM harness_runs WHERE run_id = ?').run(runId);
  return info.changes > 0;
}
