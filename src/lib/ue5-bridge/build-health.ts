/**
 * Build Health & Trend Analytics
 *
 * Turns the raw `headless_builds` history (durations, error/warning counts,
 * status, target) into actionable insight: success rate, duration trend,
 * slowest targets, recurring error fingerprints (derived from the same builds'
 * stored diagnostics, per lane — see build-error-recurrence.ts), and — most
 * importantly — regression alerts that flag when build duration
 * or error count spikes versus a rolling baseline, so a slow-creep build
 * problem is caught early.
 *
 * The aggregation + regression logic lives as pure functions over plain build
 * records (unit-tested without a DB); the DB query layer fetches rows and feeds
 * them in.
 */

import { getDb } from '@/lib/db';
import { ensureHeadlessBuildsTable, TERMINAL_BUILD_SQL } from '@/lib/ue5-bridge/build-pipeline';
import { deriveRecurringErrors, laneKey, laneLabel, type RecurringError } from '@/lib/ue5-bridge/build-error-recurrence';
import type { BuildStatus } from '@/types/ue5-bridge';

export type { RecurringError } from '@/lib/ue5-bridge/build-error-recurrence';

// ── Types ────────────────────────────────────────────────────────────────────

/** Normalized build record for analytics — the columns trending cares about. */
export interface HealthBuild {
  buildId: string;
  targetName: string;
  configuration: string;
  platform: string;
  status: BuildStatus;
  durationMs: number | null;
  errorCount: number;
  warningCount: number;
  createdAt: string; // ISO timestamp
  /** 'Editor' | 'Game' | … — half of the lane recurring errors are judged in. */
  targetType?: string;
  /** Raw diagnostics_json, only for builds that counted errors (null otherwise). */
  diagnosticsJson?: string | null;
}

export interface BuildHealthSummary {
  totalBuilds: number;
  successCount: number;
  failedCount: number;
  abortedCount: number;
  /** Percentage 0–100 of builds that succeeded. */
  successRate: number;
  /** Mean duration over successful builds (failed/aborted excluded — unreliable). */
  avgDurationMs: number | null;
  medianDurationMs: number | null;
  totalErrors: number;
  totalWarnings: number;
  avgErrorsPerBuild: number;
}

export interface DurationTrendPoint {
  buildId: string;
  createdAt: string;
  durationMs: number;
  status: BuildStatus;
  errorCount: number;
  warningCount: number;
}

export interface TargetHealth {
  targetName: string;
  builds: number;
  /** Percentage 0–100. */
  successRate: number;
  /** Over successful builds only, like the summary: a build that failed early is not a fast one. */
  avgDurationMs: number | null;
  maxDurationMs: number | null;
  /** Status of the most recent build for this target. */
  lastStatus: BuildStatus;
}

export interface RegressionAlert {
  kind: 'duration' | 'errors';
  buildId: string;
  createdAt: string;
  /** Current (latest) value — ms for duration, count for errors. */
  current: number;
  /** Rolling-baseline value derived from the preceding builds. */
  baseline: number;
  /** Percentage change vs baseline (rounded). */
  deltaPct: number;
  severity: 'warning' | 'critical';
  message: string;
}

export interface BuildHealthReport {
  summary: BuildHealthSummary;
  durationTrend: DurationTrendPoint[];
  slowestTargets: TargetHealth[];
  recurringErrors: RecurringError[];
  regressions: RegressionAlert[];
  generatedAt: string;
}

/** Tuning knobs for {@link detectRegressions}. */
export interface RegressionConfig {
  /** Number of prior builds that form the rolling baseline. */
  baselineWindow: number;
  /** Minimum prior samples required before a judgment is made. */
  minBaselineSamples: number;
  /** current/baseline duration ratio that triggers a warning (1.3 = 30% slower). */
  durationSpikeFactor: number;
  /** current/baseline duration ratio that escalates to critical. */
  durationCriticalFactor: number;
  /** current − baseline error count that triggers a warning. */
  errorSpikeDelta: number;
  /** current − baseline error count that escalates to critical. */
  errorCriticalDelta: number;
}

export const DEFAULT_REGRESSION_CONFIG: RegressionConfig = {
  baselineWindow: 5,
  minBaselineSamples: 3,
  durationSpikeFactor: 1.3,
  durationCriticalFactor: 1.75,
  errorSpikeDelta: 2,
  errorCriticalDelta: 5,
};

// ── Pure helpers ───────────────────────────────────────────────────────────

function sortChronological(builds: HealthBuild[]): HealthBuild[] {
  return [...builds].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

// ── summarizeBuilds ──────────────────────────────────────────────────────────

export function summarizeBuilds(builds: HealthBuild[]): BuildHealthSummary {
  const total = builds.length;
  const successBuilds = builds.filter((b) => b.status === 'success');
  const successCount = successBuilds.length;
  const failedCount = builds.filter((b) => b.status === 'failed').length;
  const abortedCount = builds.filter((b) => b.status === 'aborted').length;

  const successDurations = successBuilds
    .map((b) => b.durationMs)
    .filter((d): d is number => d != null);

  const totalErrors = builds.reduce((sum, b) => sum + b.errorCount, 0);
  const totalWarnings = builds.reduce((sum, b) => sum + b.warningCount, 0);

  return {
    totalBuilds: total,
    successCount,
    failedCount,
    abortedCount,
    successRate: total > 0 ? Math.round((successCount / total) * 100) : 0,
    avgDurationMs: successDurations.length > 0 ? Math.round(mean(successDurations)) : null,
    medianDurationMs: median(successDurations),
    totalErrors,
    totalWarnings,
    avgErrorsPerBuild: total > 0 ? totalErrors / total : 0,
  };
}

// ── buildDurationTrend ───────────────────────────────────────────────────────

export function buildDurationTrend(builds: HealthBuild[]): DurationTrendPoint[] {
  return sortChronological(builds)
    .filter((b): b is HealthBuild & { durationMs: number } => b.durationMs != null)
    .map((b) => ({
      buildId: b.buildId,
      createdAt: b.createdAt,
      durationMs: b.durationMs,
      status: b.status,
      errorCount: b.errorCount,
      warningCount: b.warningCount,
    }));
}

// ── rankTargetsByDuration ────────────────────────────────────────────────────

export function rankTargetsByDuration(builds: HealthBuild[]): TargetHealth[] {
  const byTarget = new Map<string, HealthBuild[]>();
  for (const b of builds) {
    const list = byTarget.get(b.targetName);
    if (list) list.push(b);
    else byTarget.set(b.targetName, [b]);
  }

  const targets: TargetHealth[] = [];
  for (const [targetName, group] of byTarget) {
    const chronological = sortChronological(group);
    const durations = group.filter((b) => b.status === 'success').map((b) => b.durationMs).filter((d): d is number => d != null);
    const successCount = group.filter((b) => b.status === 'success').length;
    targets.push({
      targetName,
      builds: group.length,
      successRate: group.length > 0 ? Math.round((successCount / group.length) * 100) : 0,
      avgDurationMs: durations.length > 0 ? Math.round(mean(durations)) : null,
      maxDurationMs: durations.length > 0 ? Math.max(...durations) : null,
      lastStatus: chronological[chronological.length - 1].status,
    });
  }

  // Slowest average first; targets with no duration data sort last.
  return targets.sort((a, b) => (b.avgDurationMs ?? -1) - (a.avgDurationMs ?? -1));
}

// ── detectRegressions ────────────────────────────────────────────────────────

/**
 * Flag the latest build when its duration or error count spikes versus a
 * rolling baseline of the preceding builds of the SAME lane (target, type, configuration,
 * platform): a Shipping build is not a slow Editor build. Returns at most one alert per kind
 * (duration / errors). An improvement (latest faster / fewer errors than
 * baseline) never produces an alert.
 */
export function detectRegressions(
  builds: HealthBuild[],
  config: Partial<RegressionConfig> = {},
): RegressionAlert[] {
  const cfg = { ...DEFAULT_REGRESSION_CONFIG, ...config };
  const alerts: RegressionAlert[] = [];

  const chronological = sortChronological(builds);
  if (chronological.length === 0) return alerts;

  const latest = chronological[chronological.length - 1];
  const lane = laneKey(latest);
  const label = laneLabel(latest);
  const priors = chronological.slice(0, -1).filter((b) => laneKey(b) === lane);

  // ── Duration regression (successful builds with a recorded duration) ──
  if (latest.status === 'success' && latest.durationMs != null) {
    const priorDurations = priors
      .filter((b) => b.status === 'success' && b.durationMs != null)
      .slice(-cfg.baselineWindow)
      .map((b) => b.durationMs as number);

    if (priorDurations.length >= cfg.minBaselineSamples) {
      const baseline = mean(priorDurations);
      const current = latest.durationMs;
      if (baseline > 0 && current > baseline * cfg.durationSpikeFactor) {
        const deltaPct = Math.round(((current - baseline) / baseline) * 100);
        const severity = current > baseline * cfg.durationCriticalFactor ? 'critical' : 'warning';
        alerts.push({
          kind: 'duration',
          buildId: latest.buildId,
          createdAt: latest.createdAt,
          current: Math.round(current),
          baseline: Math.round(baseline),
          deltaPct,
          severity,
          message: `${label}: build duration spiked ${deltaPct}% above the rolling baseline (${Math.round(current / 1000)}s vs ${Math.round(baseline / 1000)}s).`,
        });
      }
    }
  }

  // ── Error-count regression (across all builds — failures count) ──
  {
    const priorErrors = priors.slice(-cfg.baselineWindow).map((b) => b.errorCount);
    if (priorErrors.length >= cfg.minBaselineSamples) {
      const baseline = mean(priorErrors);
      const current = latest.errorCount;
      if (current >= baseline + cfg.errorSpikeDelta) {
        const deltaPct = baseline > 0 ? Math.round(((current - baseline) / baseline) * 100) : 100;
        const severity = current >= baseline + cfg.errorCriticalDelta ? 'critical' : 'warning';
        alerts.push({
          kind: 'errors',
          buildId: latest.buildId,
          createdAt: latest.createdAt,
          current,
          baseline: Math.round(baseline * 10) / 10,
          deltaPct,
          severity,
          message: `${label}: error count spiked to ${current} (rolling baseline ${Math.round(baseline * 10) / 10}).`,
        });
      }
    }
  }

  return alerts;
}

// ── DB query layer ───────────────────────────────────────────────────────────

interface HealthBuildRow {
  build_id: string;
  target_name: string;
  configuration: string;
  platform: string;
  status: string;
  duration_ms: number | null;
  error_count: number;
  warning_count: number;
  created_at: string;
  target_type: string;
  diagnostics_json: string | null;
}

/** SQLite's `datetime('now')` is UTC without saying so; `new Date` would read it as local time. */
function utcIso(stamp: string): string {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp) ? `${stamp.replace(' ', 'T')}Z` : stamp;
}

/**
 * Fetch recent headless builds for a project as normalized {@link HealthBuild}
 * records, most-recent first (the analytics functions re-sort as needed).
 * Only builds that ran and settled count: rows still queued/running (the build
 * ledger writes them before the spawn) and a build aborted while queued
 * (aborted with no duration) are not results.
 */
export function getHealthBuilds(projectPath: string, limit = 200): HealthBuild[] {
  ensureHeadlessBuildsTable();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT build_id, target_name, configuration, platform, status,
              duration_ms, error_count, warning_count, created_at, target_type,
              CASE WHEN error_count > 0 THEN diagnostics_json END AS diagnostics_json
         FROM headless_builds
        WHERE project_path = ?
          AND ${TERMINAL_BUILD_SQL}
          AND NOT (status = 'aborted' AND duration_ms IS NULL)
        ORDER BY created_at DESC
        LIMIT ?`,
    )
    .all(projectPath, limit) as HealthBuildRow[];

  return rows.map((r) => ({
    buildId: r.build_id,
    targetName: r.target_name,
    configuration: r.configuration,
    platform: r.platform,
    status: r.status as BuildStatus,
    durationMs: r.duration_ms,
    errorCount: r.error_count ?? 0,
    warningCount: r.warning_count ?? 0,
    createdAt: utcIso(r.created_at),
    targetType: r.target_type,
    diagnosticsJson: r.diagnostics_json,
  }));
}

/**
 * Build the full health report for a project: summary + duration trend +
 * slowest targets + recurring errors + regression alerts.
 */
export function getBuildHealthReport(
  projectPath: string,
  opts: { limit?: number; regression?: Partial<RegressionConfig> } = {},
): BuildHealthReport {
  const builds = getHealthBuilds(projectPath, opts.limit ?? 200);
  return {
    summary: summarizeBuilds(builds),
    durationTrend: buildDurationTrend(builds),
    slowestTargets: rankTargetsByDuration(builds),
    recurringErrors: deriveRecurringErrors(builds),
    regressions: detectRegressions(builds, opts.regression),
    generatedAt: new Date().toISOString(),
  };
}
