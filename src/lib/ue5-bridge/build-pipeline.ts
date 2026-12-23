/**
 * Headless UE5 Build Pipeline
 *
 * Executes UnrealBuildTool as a child process, captures output, parses
 * diagnostics, fingerprints errors into the error memory DB, and persists
 * build results to SQLite for history/trending.
 */

import { spawn } from 'child_process';
import { existsSync, readdirSync } from 'fs';
import { StringDecoder } from 'string_decoder';
import { killProcessTree } from '@/lib/process-tree-kill';
import { getEnginePath } from '@/lib/prompt-context';
import { parseBuildOutput } from '@/components/cli/UE5BuildParser';
import { fingerprintErrors } from '@/lib/error-fingerprint';
import { recordError } from '@/lib/error-memory-db';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/logger';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { BuildRequest, BuildResult, BuildOptions, BuildStatus } from '@/types/ue5-bridge';
import type { SubModuleId } from '@/types/modules';
import { TERMINAL_BUILD_STATUSES, type BuildStatusRow } from '@/lib/ue5-bridge/build-status';

// ── DB Schema ────────────────────────────────────────────────────────────────

/**
 * Single source of truth for the `headless_builds` schema. Idempotent — safe to
 * call before any read/write.
 *
 * Legacy migration: an earlier duplicate definition (in `db.ts`) created this
 * table with an `id` primary key and an `output_log` column but no `build_id`,
 * which silently broke persistence — the INSERT below targets
 * `build_id`/`output`/`diagnostics_json`, columns that table lacked. Nothing
 * ever wrote the legacy shape, so it is provably empty and safe to drop.
 */
export function ensureHeadlessBuildsTable(): void {
  const db = getDb();

  const exists = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='headless_builds'")
    .get();
  if (exists) {
    const cols = db.prepare('PRAGMA table_info(headless_builds)').all() as { name: string }[];
    if (!cols.some((c) => c.name === 'build_id')) {
      db.exec('DROP TABLE headless_builds');
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS headless_builds (
      build_id TEXT PRIMARY KEY,
      project_path TEXT NOT NULL,
      target_name TEXT NOT NULL,
      ue_version TEXT NOT NULL,
      platform TEXT NOT NULL,
      configuration TEXT NOT NULL,
      target_type TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_ms INTEGER,
      exit_code INTEGER,
      error_count INTEGER NOT NULL DEFAULT 0,
      warning_count INTEGER NOT NULL DEFAULT 0,
      output TEXT NOT NULL DEFAULT '',
      diagnostics_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      additional_args_json TEXT
    )
  `);

  // Tables created before `additional_args_json` existed gain it in place.
  const have = db.prepare('PRAGMA table_info(headless_builds)').all() as { name: string }[];
  if (!have.some((c) => c.name === 'additional_args_json')) {
    db.exec('ALTER TABLE headless_builds ADD COLUMN additional_args_json TEXT');
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_headless_builds_project
    ON headless_builds(project_path, created_at DESC)
  `);
}

// ── Build ID ─────────────────────────────────────────────────────────────────

/**
 * Mint a unique build id. Format: `build-<epochMs>-<rand>`.
 *
 * Single source of truth for the id format. The build queue generates the id
 * once and threads it into `executeBuild` via `BuildOptions.buildId`, so the
 * id emitted on `build.*` events matches the one persisted to `headless_builds`.
 */
export function generateBuildId(): string {
  return `build-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── UBT Progress Pattern ─────────────────────────────────────────────────────

/** Matches UBT compile progress lines like "[3/42] Compile MyFile.cpp" */
const UBT_PROGRESS_RE = /\[(\d+)\/(\d+)\]/;

/**
 * Cap for the RETAINED build log. A full editor target build emits tens of
 * thousands of compile lines; without a bound the whole log sits in the Node
 * heap for the build's lifetime, is written verbatim into the
 * `headless_builds.output` TEXT column, and is re-read in full by
 * `getBuildHistory` for up to 20 rows. We keep only a rolling tail so a
 * runaway/noisy build can't grow memory or the DB row without limit.
 *
 * The tail is what matters for diagnosis: the build summary and the final
 * errors/linker output land at the end of the log. (Matches the tail-buffer
 * cap pattern in packaging/cook-executor.ts and claude-terminal/cli-service.)
 */
const MAX_RETAINED_OUTPUT_BYTES = 256 * 1024; // ~256 KB

// ── UnrealBuildTool launcher resolution ──────────────────────────────────────

/**
 * Resolve how to launch UnrealBuildTool for this engine.
 *
 * UE 5.8's `UnrealBuildTool.exe` is a *framework-dependent* .NET 10 app: launching
 * it directly fails ("You must install or update .NET ... 10.0.0") unless that exact
 * runtime is installed system-wide. The engine ships its own matching runtime under
 * `Engine/Binaries/ThirdParty/DotNet/<ver>/win-x64/dotnet.exe` — this is what Epic's
 * own `Build.bat` uses. So prefer running `UnrealBuildTool.dll` through the bundled
 * `dotnet.exe` (version-proof across 5.x: each engine ships the runtime it needs),
 * matching Build.bat's `DOTNET_ROOT` + `DOTNET_MULTILEVEL_LOOKUP=0` so the system
 * runtime can't shadow the bundled one. Fall back to the bare `.exe` only when no
 * bundled runtime is found (older layouts / non-Windows hosts).
 */
export function resolveUbtInvocation(
  enginePath: string,
): { command: string; prefixArgs: string[]; env: Record<string, string> } {
  const ubtExe = `${enginePath}\\Engine\\Binaries\\DotNET\\UnrealBuildTool\\UnrealBuildTool.exe`;
  const ubtDll = `${enginePath}\\Engine\\Binaries\\DotNET\\UnrealBuildTool\\UnrealBuildTool.dll`;
  const dotnetRoot = `${enginePath}\\Engine\\Binaries\\ThirdParty\\DotNet`;

  if (existsSync(ubtDll) && existsSync(dotnetRoot)) {
    let versions: string[] = [];
    try {
      // Numeric-aware, highest-first (so "10.0" beats "8.0"); skip non-version entries.
      versions = readdirSync(dotnetRoot)
        .filter((v) => /^\d/.test(v))
        .sort((a, b) => parseFloat(b) - parseFloat(a));
    } catch {
      versions = [];
    }
    for (const ver of versions) {
      const runtimeDir = `${dotnetRoot}\\${ver}\\win-x64`;
      const dotnetExe = `${runtimeDir}\\dotnet.exe`;
      if (existsSync(dotnetExe)) {
        return {
          command: dotnetExe,
          prefixArgs: [ubtDll],
          env: { DOTNET_ROOT: runtimeDir, DOTNET_MULTILEVEL_LOOKUP: '0' },
        };
      }
    }
  }

  return { command: ubtExe, prefixArgs: [], env: {} };
}

/**
 * Resolve the `.uproject` file path for a build.
 *
 * The `.uproject` base name is the PROJECT name, which is independent of the build
 * TARGET name: the targets `PoF`, `PoFEditor`, and `PoFServer` all share `PoF.uproject`.
 * So building the editor target `PoFEditor` must NOT look for `PoFEditor.uproject`.
 * Prefer an exact targetName match (back-compat), then the single `.uproject` in the
 * directory, then a suffix-stripped (Editor/Server/Client/Game) base-name match.
 */
export function resolveUprojectPath(projectPath: string, targetName: string): string {
  const exact = `${projectPath}\\${targetName}.uproject`;
  if (existsSync(exact)) return exact;
  try {
    const uprojects = readdirSync(projectPath).filter((f) => f.toLowerCase().endsWith('.uproject'));
    if (uprojects.length === 1) return `${projectPath}\\${uprojects[0]}`;
    const base = targetName.replace(/(Editor|Server|Client|Game)$/i, '').toLowerCase();
    const match = uprojects.find((f) => f.toLowerCase() === `${base}.uproject`);
    if (match) return `${projectPath}\\${match}`;
  } catch {
    /* fall through to best-effort exact path */
  }
  return exact;
}

// ── Core Build Executor ──────────────────────────────────────────────────────

/**
 * Execute a headless UE5 build via UnrealBuildTool.
 *
 * Spawns UBT as a child process, streams output, detects progress from
 * `[N/M]` patterns, supports abort via AbortSignal, parses diagnostics,
 * fingerprints errors into error memory, and persists the result to DB.
 */
export async function executeBuild(
  request: BuildRequest,
  options?: BuildOptions,
): Promise<BuildResult> {
  const buildId = options?.buildId ?? generateBuildId();
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const enginePath = getEnginePath(request.ueVersion);
  const { command: ubtCommand, prefixArgs: ubtPrefixArgs, env: ubtEnv } = resolveUbtInvocation(enginePath);
  // Avoid double-suffixing the UBT target. A caller may pass either the base project
  // name ("PoF") — to which targetType ("Editor"/"Server"/…) is appended to form the
  // *.Target.cs rules name ("PoFEditor") — or the already-suffixed target ("PoFEditor").
  // Without this guard, "PoFEditor" + "Editor" = "PoFEditorEditor" (RulesError).
  const target =
    request.targetType && request.targetName.endsWith(request.targetType)
      ? request.targetName
      : `${request.targetName}${request.targetType ?? ''}`;
  // No embedded quotes: with shell:false each argv element is passed literally, so a path
  // with spaces is already safe and surrounding quotes would be taken as part of the filename.
  const projectArg = `-Project=${resolveUprojectPath(request.projectPath, request.targetName)}`;

  const args = [
    ...ubtPrefixArgs,
    target,
    request.platform,
    request.configuration,
    projectArg,
    '-WaitMutex',
    ...(request.additionalArgs ?? []),
  ];

  logger.info(`[build-pipeline] Starting build ${buildId}: ${ubtCommand} ${args.join(' ')}`);

  return new Promise<BuildResult>((resolve) => {
    // `fullOutput` feeds the diagnostics parser (it needs the whole log to
    // extract every error/warning) and is transient — it is dropped when this
    // promise resolves. `retainedTail` is the bounded copy we persist and
    // return: only the last MAX_RETAINED_OUTPUT_BYTES are kept, so a runaway
    // build can't grow the DB row or the history re-read without limit.
    let fullOutput = '';
    let retainedTail = '';
    let aborted = false;
    let timedOut = false;
    // Node emits 'close' after 'error' when the spawn itself failed: one build has one result.
    let spawnFailed = false;

    // shell:false + a literal argv array: no cmd.exe parsing, so shell metacharacters in the
    // project path / target / additionalArgs cannot inject a command. (Was shell:true, which
    // re-joined every arg into one command line interpreted by the shell — a `projectPath`
    // like `C:\proj" & calc & "x` would have executed arbitrary commands on the host.)
    const proc = spawn(ubtCommand, args, {
      shell: false,
      cwd: request.projectPath,
      env: { ...process.env, ...ubtEnv },
    });

    // UBT spawns MSBuild/cl.exe/link.exe grandchildren that a plain kill()
    // leaves running on Windows — they hold .obj/PDB locks and wedge the
    // sequential queue's next build for the same target.
    // ── Timeout watchdog ──
    const timeout = setTimeout(() => {
      timedOut = true;
      logger.warn(`[build-pipeline] Build ${buildId} timed out after ${UI_TIMEOUTS.buildProcessTimeout}ms`);
      killProcessTree(proc, 'SIGTERM');
    }, UI_TIMEOUTS.buildProcessTimeout);

    // ── Abort signal handling ──
    const onAbort = () => {
      aborted = true;
      logger.info(`[build-pipeline] Build ${buildId} aborted by signal`);
      killProcessTree(proc, 'SIGTERM');
    };

    if (options?.abortSignal) {
      if (options.abortSignal.aborted) {
        // Already aborted before we started
        clearTimeout(timeout);
        aborted = true;
        killProcessTree(proc, 'SIGTERM');
      } else {
        options.abortSignal.addEventListener('abort', onAbort, { once: true });
      }
    }

    // ── Stream output ──
    const keepText = (text: string) => {
      fullOutput += text;
      // Keep only the rolling tail of the raw log for persistence. slice(-N) on
      // the concatenation gives a byte-bounded ring buffer (same pattern as
      // packaging/cook-executor.ts stderrTail).
      retainedTail = (retainedTail + text).slice(-MAX_RETAINED_OUTPUT_BYTES);

      // Detect progress from [N/M] patterns
      for (const line of text.split('\n')) {
        const match = line.match(UBT_PROGRESS_RE);
        if (match) {
          const current = parseInt(match[1], 10);
          const total = parseInt(match[2], 10);
          const percent = total > 0 ? Math.round((current / total) * 100) : undefined;
          const message = line.trim();
          options?.onProgress?.(message, percent);
        }
      }
    };

    // A chunk can end inside a character or a line. Each stream keeps its own rest and hands over
    // whole lines, so an error line is never cut in two or mixed with the other stream's.
    const lineReader = () => {
      const decoder = new StringDecoder('utf8');
      let rest = '';
      return {
        push: (data: Buffer) => {
          rest += decoder.write(data);
          const end = rest.lastIndexOf('\n') + 1;
          if (end === 0) return;
          keepText(rest.slice(0, end));
          rest = rest.slice(end);
        },
        flush: () => {
          rest += decoder.end();
          if (rest) keepText(rest);
          rest = '';
        },
      };
    };
    const stdout = lineReader();
    const stderr = lineReader();
    proc.stdout?.on('data', stdout.push);
    proc.stderr?.on('data', stderr.push);

    // ── Process exit ──
    proc.on('close', (exitCode) => {
      if (spawnFailed) return;
      stdout.flush();
      stderr.flush();
      // The log just ends here, and with no error line the build reads as failed for no reason.
      if (timedOut && !aborted) {
        const minutes = Math.round(UI_TIMEOUTS.buildProcessTimeout / 60_000);
        const lineBreak = fullOutput === '' || fullOutput.endsWith('\n') ? '' : '\n';
        keepText(`${lineBreak}Build stopped by the app: it was still running after ${minutes} minutes, the limit for one build.\n`);
      }
      clearTimeout(timeout);
      options?.abortSignal?.removeEventListener('abort', onAbort);

      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startMs;

      // Determine status
      let status: BuildStatus;
      if (aborted) {
        status = 'aborted';
      } else if (timedOut) {
        status = 'failed';
      } else if (exitCode === 0) {
        status = 'success';
      } else {
        status = 'failed';
      }

      // Parse build output for diagnostics from the full log so no diagnostic
      // from early in a long build is lost. `fullOutput` is released once this
      // callback returns; only the bounded `retainedTail` is kept past here.
      const parsed = parseBuildOutput(fullOutput);
      const diagnostics = parsed.diagnostics;
      const errorCount = parsed.summary?.errorCount ?? diagnostics.filter((d) => d.severity === 'error').length;
      const warningCount = parsed.summary?.warningCount ?? diagnostics.filter((d) => d.severity === 'warning').length;

      // Fingerprint errors and record to error memory if moduleId provided
      if (options?.moduleId && errorCount > 0) {
        try {
          const errors = diagnostics
            .filter((d) => d.severity === 'error')
            .map((d) => ({ message: d.message, code: d.code, file: d.file }));

          const fingerprinted = fingerprintErrors(errors);
          for (const fp of fingerprinted) {
            recordError({
              moduleId: options.moduleId as SubModuleId,
              fingerprint: fp.fingerprint,
              category: fp.category,
              errorCode: fp.errorCode,
              pattern: fp.pattern,
              message: fp.message,
              file: fp.file,
              fixDescription: fp.fixDescription,
            });
          }
        } catch (err) {
          logger.warn('[build-pipeline] Failed to record errors to memory:', err);
        }
      }

      // Persisted/returned log is the bounded tail. Prefix a marker when the
      // head was dropped so a reader knows the log is truncated, not partial.
      const retainedOutput =
        fullOutput.length > retainedTail.length
          ? `[…${fullOutput.length - retainedTail.length} bytes truncated; showing last ${Math.round(MAX_RETAINED_OUTPUT_BYTES / 1024)} KB…]\n${retainedTail}`
          : retainedTail;

      const result: BuildResult = {
        buildId,
        status,
        startedAt,
        completedAt,
        durationMs,
        exitCode: exitCode ?? null,
        errorCount,
        warningCount,
        diagnostics,
        output: retainedOutput,
      };

      // Persist to DB
      try {
        saveBuildToDb(result, request);
      } catch (err) {
        logger.warn('[build-pipeline] Failed to save build to DB:', err);
      }

      logger.info(
        `[build-pipeline] Build ${buildId} finished: status=${status} errors=${errorCount} warnings=${warningCount} duration=${durationMs}ms`,
      );

      resolve(result);
    });

    // ── Process spawn error ──
    proc.on('error', (err) => {
      // An 'error' on a process that did start (a kill that failed) is not its result: 'close' is.
      if (proc.pid !== undefined) {
        logger.warn(`[build-pipeline] Build ${buildId} process error:`, err.message);
        return;
      }
      spawnFailed = true;
      clearTimeout(timeout);
      options?.abortSignal?.removeEventListener('abort', onAbort);

      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startMs;

      const result: BuildResult = {
        buildId,
        status: 'failed',
        startedAt,
        completedAt,
        durationMs,
        exitCode: null,
        errorCount: 1,
        warningCount: 0,
        diagnostics: [],
        output: `Failed to spawn UBT process: ${err.message}\n\nUBT command: ${ubtCommand}\nArgs: ${args.join(' ')}\n\nEnsure UE ${request.ueVersion} is installed at: ${enginePath}`,
      };

      try {
        saveBuildToDb(result, request);
      } catch (dbErr) {
        logger.warn('[build-pipeline] Failed to save build error to DB:', dbErr);
      }

      resolve(result);
    });
  });
}

// ── DB Persistence ───────────────────────────────────────────────────────────

/**
 * Save a build result to the headless_builds table. A build recorded at enqueue keeps what only that
 * record holds (additional_args_json, which a rebuild re-reads): the result updates its row, never replaces it.
 */
export function saveBuildToDb(result: BuildResult, request: BuildRequest): void {
  ensureHeadlessBuildsTable();
  const db = getDb();

  db.prepare(`
    INSERT INTO headless_builds
      (build_id, project_path, target_name, ue_version, platform,
       configuration, target_type, status, started_at, completed_at,
       duration_ms, exit_code, error_count, warning_count, output, diagnostics_json, additional_args_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(build_id) DO UPDATE SET
      status = excluded.status, started_at = excluded.started_at, completed_at = excluded.completed_at,
      duration_ms = excluded.duration_ms, exit_code = excluded.exit_code, error_count = excluded.error_count,
      warning_count = excluded.warning_count, output = excluded.output,
      diagnostics_json = excluded.diagnostics_json, created_at = excluded.created_at
  `).run(
    result.buildId,
    request.projectPath,
    request.targetName,
    request.ueVersion,
    request.platform,
    request.configuration,
    request.targetType,
    result.status,
    result.startedAt,
    result.completedAt,
    result.durationMs,
    result.exitCode,
    result.errorCount,
    result.warningCount,
    result.output,
    JSON.stringify(result.diagnostics),
    request.additionalArgs?.length ? JSON.stringify(request.additionalArgs) : null,
  );
}

// ── Build ledger: the row precedes the spawn ─────────────────────────────────

/**
 * SQL predicate for a settled build. History and health read only these, so a
 * row recorded at enqueue ('queued') or at spawn ('running') never counts as a
 * result.
 */
export const TERMINAL_BUILD_SQL = `status IN (${TERMINAL_BUILD_STATUSES.map((s) => `'${s}'`).join(', ')})`;

/**
 * Record a build at enqueue, before anything spawns. Throws when the row cannot
 * be written: the queue then refuses the build rather than run it unaccounted.
 * `started_at` holds the enqueue time until the build starts.
 */
export function recordQueuedBuild(buildId: string, request: BuildRequest, queuedAt: string): void {
  ensureHeadlessBuildsTable();
  getDb().prepare(`
    INSERT INTO headless_builds
      (build_id, project_path, target_name, ue_version, platform, configuration, target_type, status, started_at, additional_args_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
  `).run(
    buildId, request.projectPath, request.targetName, request.ueVersion,
    request.platform, request.configuration, request.targetType, queuedAt,
    request.additionalArgs?.length ? JSON.stringify(request.additionalArgs) : null,
  );
}

/** Flip a recorded build to 'running' just before its spawn. */
export function markBuildRunning(buildId: string, startedAt: string): void {
  ensureHeadlessBuildsTable();
  getDb().prepare(
    "UPDATE headless_builds SET status = 'running', started_at = ? WHERE build_id = ?",
  ).run(startedAt, buildId);
}

/**
 * Settle a build's row from its result summary when nothing terminal was written
 * yet (executeBuild's own save failed, or it threw). A row that already holds a
 * result is left alone. `duration_ms` stays null for a build that never ran, which
 * keeps a queued abort out of the health rates.
 */
export function settleBuildRow(
  buildId: string,
  summary: { status: BuildStatus; completedAt: string; durationMs: number | null; exitCode: number | null; errorCount: number; warningCount: number },
): void {
  ensureHeadlessBuildsTable();
  getDb().prepare(`
    UPDATE headless_builds
       SET status = ?, completed_at = ?, duration_ms = ?, exit_code = ?, error_count = ?, warning_count = ?
     WHERE build_id = ? AND status IN ('queued', 'running')
  `).run(
    summary.status, summary.completedAt, summary.durationMs, summary.exitCode,
    summary.errorCount, summary.warningCount, buildId,
  );
}

/** The status columns of one build: bounded, never the log or diagnostics. Null when unrecorded. */
export function getBuildStatusRow(buildId: string): BuildStatusRow | null {
  ensureHeadlessBuildsTable();
  const row = getDb().prepare(`
    SELECT build_id, status, started_at, completed_at, duration_ms, exit_code, error_count, warning_count
      FROM headless_builds WHERE build_id = ?
  `).get(buildId) as BuildStatusRow | undefined;
  return row ?? null;
}

// ── Build History Query ──────────────────────────────────────────────────────

interface HeadlessBuildRow {
  build_id: string;
  project_path: string;
  target_name: string;
  ue_version: string;
  platform: string;
  configuration: string;
  target_type: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  exit_code: number | null;
  error_count: number;
  warning_count: number;
  output: string;
  diagnostics_json: string;
}

/**
 * Retrieve past (settled) build results for a project, most recent first.
 * Rows still queued or running are the ledger, not history, and are skipped.
 */
export function getBuildHistory(projectPath: string, limit = 20): BuildResult[] {
  ensureHeadlessBuildsTable();
  const db = getDb();

  const rows = db.prepare(
    `SELECT * FROM headless_builds WHERE project_path = ? AND ${TERMINAL_BUILD_SQL} ORDER BY created_at DESC LIMIT ?`,
  ).all(projectPath, limit) as HeadlessBuildRow[];

  return rows.map((row) => ({
    buildId: row.build_id,
    status: row.status as BuildStatus,
    startedAt: row.started_at,
    completedAt: row.completed_at ?? '',
    durationMs: row.duration_ms ?? 0,
    exitCode: row.exit_code,
    errorCount: row.error_count,
    warningCount: row.warning_count,
    diagnostics: safeParseDiagnostics(row.diagnostics_json),
    output: row.output,
  }));
}

/**
 * The request that produced a recorded build — what `rebuild` re-enqueues so the
 * identical lane (target, type, configuration, platform, engine) runs again.
 * `additionalArgs` ride along (`additional_args_json`), so a rebuild repeats the build
 * exactly. Null when no build was recorded under that id.
 */
export function getBuildRequestById(buildId: string): BuildRequest | null {
  ensureHeadlessBuildsTable();
  const row = getDb().prepare(
    `SELECT project_path, target_name, ue_version, platform, configuration, target_type, additional_args_json
     FROM headless_builds WHERE build_id = ?`,
  ).get(buildId) as (Pick<
    HeadlessBuildRow,
    'project_path' | 'target_name' | 'ue_version' | 'platform' | 'configuration' | 'target_type'
  > & { additional_args_json: string | null }) | undefined;
  if (!row) return null;
  let additionalArgs: string[] | undefined;
  if (row.additional_args_json) {
    try {
      const parsed: unknown = JSON.parse(row.additional_args_json);
      if (Array.isArray(parsed) && parsed.every((a) => typeof a === 'string')) additionalArgs = parsed;
    } catch { /* unreadable args: rebuild without them rather than fail */ }
  }
  return {
    projectPath: row.project_path,
    targetName: row.target_name,
    targetType: row.target_type as BuildRequest['targetType'],
    configuration: row.configuration as BuildRequest['configuration'],
    platform: row.platform as BuildRequest['platform'],
    ueVersion: row.ue_version,
    ...(additionalArgs ? { additionalArgs } : {}),
  };
}

function safeParseDiagnostics(json: string): BuildResult['diagnostics'] {
  try {
    return JSON.parse(json);
  } catch {
    return [];
  }
}
