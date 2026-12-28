/**
 * CLI cost & token spend persistence.
 *
 * Every Claude Code CLI run emits a token/cost result event. This module records
 * one row per run and serves the rollups (per task type, per day) and the daily/monthly
 * budget guard. Single SQLite instance via {@link getDb}; tables
 * are created lazily on first use (matching the other *-db.ts modules).
 */

import type Database from 'better-sqlite3';
import { getDb } from './db';
import { addMissingColumns } from './db-utils';
import type { SpendRecord, SpendGroupStat, DailySpend, BudgetConfig, BudgetStatus, SpendDashboard } from '@/types/cli-spend';
import { dayKey, monthKey } from '@/lib/analytics/report-window';
import { budgetPeriods, ENFORCED_BUDGET_ZONE } from '@/lib/cli-spend/budgetPreview';

// ── Schema bootstrap ─────────────────────────────────────────────────────────

let cliSpendEnsuredDb: Database.Database | null = null;

export function ensureCliSpendTables(): void {
  const db = getDb();
  if (cliSpendEnsuredDb === db) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS cli_spend (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module_id TEXT NOT NULL DEFAULT 'unknown',
      task_type TEXT NOT NULL DEFAULT 'interactive',
      task_label TEXT,
      session_key TEXT,
      cost_usd REAL NOT NULL DEFAULT 0,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      success INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'completed',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  // Additive column (idempotent ALTER-if-missing) — the run's terminal outcome,
  // recorded server-side for EVERY spawn. Legacy rows default to 'completed'
  // (they were recorded only from clean client results). 'failed' / 'aborted'
  // rows may carry 0 cost and are excluded from the pre-flight estimate.
  // `session_id` and `session_total_usd`: the Claude session of the run and the total it saved ({@link SpendSession}).
  addMissingColumns(db, 'cli_spend', { status: `TEXT NOT NULL DEFAULT 'completed'`, session_id: 'TEXT', session_total_usd: 'REAL' });
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cli_spend_module ON cli_spend(module_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cli_spend_task_type ON cli_spend(task_type)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cli_spend_recorded ON cli_spend(recorded_at)`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS cli_spend_budget (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      daily_limit_usd REAL,
      monthly_limit_usd REAL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  cliSpendEnsuredDb = db;
}

// ── Row mapping ──────────────────────────────────────────────────────────────

function rowToRecord(row: Record<string, unknown>): SpendRecord {
  return {
    id: row.id as number,
    moduleId: row.module_id as string,
    taskType: row.task_type as string,
    taskLabel: (row.task_label as string | null) ?? null,
    sessionKey: (row.session_key as string | null) ?? null,
    costUsd: row.cost_usd as number,
    tokensIn: row.tokens_in as number,
    tokensOut: row.tokens_out as number,
    cacheReadTokens: row.cache_read_tokens as number,
    cacheCreationTokens: row.cache_creation_tokens as number,
    durationMs: row.duration_ms as number,
    success: (row.success as number) === 1,
    status: ((row.status as string | null) ?? 'completed') as SpendRecord['status'],
    recordedAt: row.recorded_at as string,
  };
}

// ── Record ───────────────────────────────────────────────────────────────────

/**
 * The Claude session a run belongs to. Claude Code (2.1.277 and later) reports the cost of the whole session for a run
 * that resumes one: what it had saved when the last run closed, and this run's own.
 */
export interface SpendSession {
  id: string;
  resumed: boolean;
  /** The run closed by itself, so the session kept its total. A run that was stopped leaves the total before it. */
  saved: boolean;
}

export interface RecordSpendInput {
  moduleId?: string;
  taskType?: string;
  taskLabel?: string | null;
  sessionKey?: string | null;
  /** As the CLI reported it; with a resumed `session`, only what this run adds to it is stored as its cost. */
  costUsd: number;
  session?: SpendSession;
  tokensIn: number;
  tokensOut: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  durationMs?: number;
  success?: boolean;
  /** Terminal outcome of the run. Defaults from `success` when omitted. */
  status?: 'completed' | 'failed' | 'aborted';
  /** ISO timestamp; defaults to now. */
  recordedAt?: string;
}

/** A figure the budget guard sums: finite and non-negative, else 0 (never subtracts from the total). */
function spendFigure(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The guard reads `recorded_at` as a UTC ISO prefix (`substr(recorded_at, 1, 10)`), so the
 * write must store exactly that shape: an offset or non-ISO stamp is re-expressed as the UTC
 * instant it names, and one that names no instant falls back to now - recorded, and counted.
 */
function utcRecordedAt(raw: string | undefined): string {
  const ms = raw === undefined ? Number.NaN : Date.parse(raw);
  return new Date(Number.isNaN(ms) ? Date.now() : ms).toISOString();
}

/** What the run itself cost. A total below the saved one started over: it is the run's own. */
function ownCost(db: Database.Database, total: number, session: SpendSession | undefined): number {
  if (!session?.resumed) return total;
  const row = db.prepare(
    'SELECT session_total_usd AS usd FROM cli_spend WHERE session_id = ? AND session_total_usd IS NOT NULL ORDER BY id DESC LIMIT 1',
  ).get(session.id) as { usd: number } | undefined;
  const saved = row?.usd ?? 0;
  return total >= saved ? total - saved : total;
}

export function recordSpend(input: RecordSpendInput): SpendRecord {
  ensureCliSpendTables();
  const db = getDb();
  const recordedAt = utcRecordedAt(input.recordedAt);
  // Derive status from success when the caller doesn't specify one (keeps the
  // legacy client shape working) — a failed run defaults to 'failed'.
  const status = input.status ?? (input.success === false ? 'failed' : 'completed');
  const total = spendFigure(input.costUsd);
  const info = db
    .prepare(
      `INSERT INTO cli_spend
        (module_id, task_type, task_label, session_key, cost_usd, tokens_in, tokens_out,
         cache_read_tokens, cache_creation_tokens, duration_ms, success, status, recorded_at, session_id, session_total_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.moduleId ?? 'unknown',
      input.taskType ?? 'interactive',
      input.taskLabel ?? null,
      input.sessionKey ?? null,
      ownCost(db, total, input.session),
      Math.round(spendFigure(input.tokensIn)),
      Math.round(spendFigure(input.tokensOut)),
      Math.round(spendFigure(input.cacheReadTokens)),
      Math.round(spendFigure(input.cacheCreationTokens)),
      Math.round(spendFigure(input.durationMs)),
      input.success === false ? 0 : 1,
      status,
      recordedAt,
      input.session?.id ?? null,
      input.session?.saved && total > 0 ? total : null,
    );
  const row = db.prepare('SELECT * FROM cli_spend WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  return rowToRecord(row);
}

// ── Budget config ──────────────────────────────────────────────────────────────

export function getBudgetConfig(): BudgetConfig {
  ensureCliSpendTables();
  const row = getDb().prepare('SELECT * FROM cli_spend_budget WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  return {
    dailyLimitUsd: (row?.daily_limit_usd as number | null) ?? null,
    monthlyLimitUsd: (row?.monthly_limit_usd as number | null) ?? null,
  };
}

// ── Aggregation helpers ──────────────────────────────────────────────────────

/**
 * Sum of cost where recorded_at starts with `prefix` (a UTC day or month key).
 *
 * Expressed as the half-open range `[prefix, successor(prefix))` rather than
 * `substr(recorded_at, 1, n) = prefix`: under binary collation the two select exactly
 * the same rows, but only the range can use `idx_cli_spend_recorded`. The substr form
 * was a full scan of an append-only table on every CLI pre-flight.
 */
function sumCostForPrefix(prefix: string): number {
  const upper = prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(cost_usd), 0) AS c FROM cli_spend WHERE recorded_at >= ? AND recorded_at < ?`,
    )
    .get(prefix, upper) as { c: number };
  return row.c;
}

export function getBudgetStatus(): BudgetStatus {
  ensureCliSpendTables();
  const config = getBudgetConfig();
  // One clock read; the summed prefixes and the echoed windows come from the same
  // report-window keys in the enforced zone, so the UI's period IS the enforced one.
  const now = new Date();
  const today = dayKey(now, ENFORCED_BUDGET_ZONE); // YYYY-MM-DD
  const month = monthKey(now, ENFORCED_BUDGET_ZONE); // YYYY-MM

  const todaySpendUsd = sumCostForPrefix(today);
  const monthSpendUsd = sumCostForPrefix(month);

  const dailyRemainingUsd = config.dailyLimitUsd != null ? config.dailyLimitUsd - todaySpendUsd : null;
  const monthlyRemainingUsd = config.monthlyLimitUsd != null ? config.monthlyLimitUsd - monthSpendUsd : null;
  const dailyPct =
    config.dailyLimitUsd != null && config.dailyLimitUsd > 0 ? (todaySpendUsd / config.dailyLimitUsd) * 100 : null;
  const monthlyPct =
    config.monthlyLimitUsd != null && config.monthlyLimitUsd > 0
      ? (monthSpendUsd / config.monthlyLimitUsd) * 100
      : null;

  return {
    config,
    todaySpendUsd,
    monthSpendUsd,
    dailyRemainingUsd,
    monthlyRemainingUsd,
    dailyPct,
    monthlyPct,
    dailyExceeded: dailyRemainingUsd != null && dailyRemainingUsd < 0,
    monthlyExceeded: monthlyRemainingUsd != null && monthlyRemainingUsd < 0,
    periods: budgetPeriods(now, ENFORCED_BUDGET_ZONE),
  };
}

interface RawGroupRow {
  key: string;
  runs: number;
  cost: number;
  ti: number;
  to_: number;
  succ: number;
}

function rowToGroup(r: RawGroupRow): SpendGroupStat {
  return {
    key: r.key,
    runs: r.runs,
    costUsd: r.cost,
    tokensIn: r.ti,
    tokensOut: r.to_,
    successCount: r.succ,
    avgCostUsd: r.runs > 0 ? r.cost / r.runs : 0,
  };
}

function groupBy(column: 'module_id' | 'task_type'): SpendGroupStat[] {
  const rows = getDb()
    .prepare(
      `SELECT ${column} AS key, COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS cost,
              COALESCE(SUM(tokens_in),0) AS ti, COALESCE(SUM(tokens_out),0) AS to_,
              COALESCE(SUM(success),0) AS succ
       FROM cli_spend GROUP BY ${column} ORDER BY cost DESC`,
    )
    .all() as RawGroupRow[];
  return rows.map(rowToGroup);
}

export function getRecentSpend(limit = 20): SpendRecord[] {
  ensureCliSpendTables();
  const rows = getDb()
    .prepare('SELECT * FROM cli_spend ORDER BY id DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map(rowToRecord);
}

/**
 * One entry per calendar day of the budget zone, from the first day with a run inside the last `days`
 * days until today. Idle days are listed at 0: without them "the latest 10" could span months.
 */
function getDailySpend(days = 30, now = new Date()): DailySpend[] {
  const dayAgo = (n: number) => dayKey(new Date(now.getTime() - n * 86_400_000), ENFORCED_BUDGET_ZONE);
  const rows = getDb()
    .prepare(
      `SELECT substr(recorded_at,1,10) AS day, COALESCE(SUM(cost_usd),0) AS cost,
              COALESCE(SUM(tokens_in),0) AS ti, COALESCE(SUM(tokens_out),0) AS to_, COUNT(*) AS runs
       FROM cli_spend WHERE recorded_at >= ? GROUP BY day`,
    )
    .all(dayAgo(days - 1)) as { day: string; cost: number; ti: number; to_: number; runs: number }[];
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const list = Array.from({ length: days }, (_, i) => dayAgo(days - 1 - i)).map((day): DailySpend => {
    const r = byDay.get(day);
    return { day, costUsd: r?.cost ?? 0, tokensIn: r?.ti ?? 0, tokensOut: r?.to_ ?? 0, runs: r?.runs ?? 0 };
  });
  const first = list.findIndex((d) => d.runs > 0);
  return first === -1 ? [] : list.slice(first);
}

// ── Full dashboard ─────────────────────────────────────────────────────────────

export function getSpendDashboard(): SpendDashboard {
  ensureCliSpendTables();
  const totals = getDb()
    .prepare(
      `SELECT COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS cost,
              COALESCE(SUM(tokens_in),0) AS ti, COALESCE(SUM(tokens_out),0) AS to_
       FROM cli_spend`,
    )
    .get() as { runs: number; cost: number; ti: number; to_: number };

  return {
    totalRuns: totals.runs,
    totalCostUsd: totals.cost,
    totalTokensIn: totals.ti,
    totalTokensOut: totals.to_,
    byModule: groupBy('module_id'),
    byTaskType: groupBy('task_type'),
    daily: getDailySpend(30),
    recent: getRecentSpend(20),
    budget: getBudgetStatus(),
  };
}
