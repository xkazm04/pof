/**
 * CLI-based Claude Terminal Service
 * Copied from vibeman - spawns Claude Code CLI process and parses stream-json output.
 */

import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import { UI_TIMEOUTS, getAppOrigin } from '@/lib/constants';
import { settleExecution } from '@/lib/claude-terminal/run-settle';
import { settleRunCallbacks, type RunCallbackSettlement } from '@/lib/claude-terminal/run-callbacks';
import type { TaskCallback, CallbackStatus } from '@/lib/claude-terminal/callbacks';
import { extractResultMetrics, type NormalizedUsage } from '@/lib/claude-terminal/result-metrics';
import { killProcessTree } from '@/lib/process-tree-kill';
import { resolveAutonomousMcpArgs } from '@/lib/claude-terminal/mcp-config';
import { recordSpend } from '@/lib/cli-spend-db';
import { logger } from '@/lib/logger';

/**
 * Best-known attribution for a spawn's spend row. Threaded from the query route
 * (interactive/queued dispatches) or the autonomous one-shot / batch-review
 * routes; falls back to 'unknown'/'interactive' when a caller supplies none.
 */
export interface SpawnAttribution {
  moduleId?: string;
  taskType?: string;
  taskLabel?: string | null;
  sessionKey?: string | null;
}

export interface CLISystemMessage {
  type: 'system';
  subtype: 'init';
  session_id: string;
  tools: string[];
  model?: string;
  cwd?: string;
  claude_code_version?: string;
}

export interface CLIAssistantMessage {
  type: 'assistant';
  message: {
    id: string;
    type: 'message';
    role: 'assistant';
    content: Array<{
      type: 'text' | 'tool_use';
      text?: string;
      id?: string;
      name?: string;
      input?: Record<string, unknown>;
    }>;
    model: string;
    stop_reason: string;
    usage?: {
      input_tokens: number;
      output_tokens: number;
    };
  };
}

export interface CLIUserMessage {
  type: 'user';
  message: {
    role: 'user';
    content: Array<{
      type: 'tool_result';
      tool_use_id: string;
      content: string;
    }>;
  };
}

export interface CLIResultMessage {
  type: 'result';
  subtype?: string;
  result?: {
    usage?: {
      input_tokens: number;
      output_tokens: number;
    };
    session_id?: string;
  };
  duration_ms?: number;
  cost_usd?: number;
  is_error?: boolean;
}

export type CLIMessage = CLISystemMessage | CLIAssistantMessage | CLIUserMessage | CLIResultMessage;

export interface CLIExecutionEvent {
  /** `callbacks` carries the run's server-side callback settlement ({@link RunCallbackSettlement}). */
  type: 'init' | 'text' | 'tool_use' | 'tool_result' | 'result' | 'error' | 'stdout' | 'callbacks';
  data: Record<string, unknown>;
  timestamp: number;
}

export type CLIEventListener = (event: CLIExecutionEvent) => void;

export interface CLIExecution {
  id: string;
  projectPath: string;
  prompt: string;
  process: ChildProcess | null;
  sessionId?: string;
  status: 'running' | 'completed' | 'error' | 'aborted';
  startTime: number;
  endTime?: number;
  events: CLIExecutionEvent[];
  logFilePath?: string;
  /** Listeners notified immediately when new events arrive */
  listeners: Set<CLIEventListener>;
  /** Best-known spend attribution for this spawn (see {@link SpawnAttribution}). */
  attribution?: SpawnAttribution;
  /** Set once the terminal spend row has been persisted — guards single-record. */
  spendRecorded?: boolean;
  /** Set by {@link abortExecution} so the spend row is stamped 'aborted'. */
  aborted?: boolean;
  /** The run's declared `@@CALLBACK` descriptors — settled here when the run ends. */
  callbacks?: TaskCallback[];
  /** The app origin callbacks resolve against (their `/api/` path only; never another host). */
  appOrigin?: string;
  /** Latched once settlement starts, so a run's callbacks are POSTed at most once. */
  callbacksSettling?: boolean;
  /** The settlement verdict; unset until it lands (and for runs that declared none). */
  callbackStatus?: CallbackStatus | null;
  /** The declared markers whose POST did not land (re-POSTable by the host's Resubmit). */
  callbacksFailed?: RunCallbackSettlement['failed'];
}

const globalForExecutions = globalThis as unknown as {
  cliActiveExecutions: Map<string, CLIExecution> | undefined;
};

const activeExecutions = globalForExecutions.cliActiveExecutions ?? new Map<string, CLIExecution>();

if (!globalForExecutions.cliActiveExecutions) {
  globalForExecutions.cliActiveExecutions = activeExecutions;
}

function getLogsDirectory(projectPath: string): string {
  return path.join(projectPath, '.claude', 'logs');
}

function ensureLogsDirectory(projectPath: string): void {
  const logsDir = getLogsDirectory(projectPath);
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
}

function getLogFilePath(projectPath: string, executionId: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const sanitized = executionId.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 50);
  return path.join(getLogsDirectory(projectPath), `terminal_${sanitized}_${timestamp}.log`);
}

export function parseStreamJsonLine(line: string): CLIMessage | null {
  try {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('[')) return null;
    return JSON.parse(trimmed) as CLIMessage;
  } catch {
    return null;
  }
}

/** A message's content blocks. The CLI may send `content` as one plain string, or no message at all. */
function blocksOf<T>(msg: { message?: { content?: T[] | string } }): T[] {
  const content = msg.message?.content;
  return Array.isArray(content) ? content : [];
}

export function extractTextContent(msg: CLIAssistantMessage): string {
  const content: unknown = msg.message?.content;
  if (typeof content === 'string') return content;
  return blocksOf(msg).filter(c => c.type === 'text').map(c => c.text || '').join('\n');
}

export function extractToolUses(msg: CLIAssistantMessage): Array<{ id: string; name: string; input: Record<string, unknown> }> {
  return blocksOf(msg).filter(c => c.type === 'tool_use').map(c => ({ id: c.id || '', name: c.name || '', input: c.input || {} }));
}

/**
 * Persist one execution's spend from its terminal event. Records for EVERY spawn
 * — completed, failed, aborted, or synthetic — with best-known attribution and
 * status. Failed/aborted rows carry whatever cost is known (usually 0) and are
 * excluded from pre-flight estimates. Never throws (spend recording must not break
 * a run's completion path).
 */
function recordExecutionSpend(execution: CLIExecution, event: CLIExecutionEvent): void {
  try {
    const attr = execution.attribution ?? {};
    const isResult = event.type === 'result';
    const isError = isResult ? event.data.isError === true : true;
    const status: 'completed' | 'failed' | 'aborted' =
      execution.aborted ? 'aborted' : isResult && !isError ? 'completed' : 'failed';

    const usage = (isResult ? (event.data.usage as NormalizedUsage | undefined) : undefined);
    const costUsd = isResult && typeof event.data.costUsd === 'number' ? event.data.costUsd : 0;
    const evDuration = isResult && typeof event.data.durationMs === 'number' ? event.data.durationMs : 0;
    const durationMs = evDuration > 0 ? evDuration : Date.now() - execution.startTime;

    recordSpend({
      moduleId: attr.moduleId,
      taskType: attr.taskType,
      taskLabel: attr.taskLabel ?? null,
      sessionKey: attr.sessionKey ?? null,
      costUsd,
      tokensIn: usage?.inputTokens ?? 0,
      tokensOut: usage?.outputTokens ?? 0,
      cacheReadTokens: usage?.cacheReadTokens ?? 0,
      cacheCreationTokens: usage?.cacheCreationTokens ?? 0,
      durationMs,
      success: status === 'completed',
      status,
    });
  } catch (e) {
    logger.warn('Failed to record CLI spend (server-side):', e);
  }
}

export interface StartExecutionOptions {
  /**
   * AUTONOMOUS spawns (one-shot orchestrator, batch-review) opt in to load MCP
   * servers via `--mcp-config` (itself gated by the POF_CLI_MCP_CONFIG env var —
   * default off). The interactive terminal leaves this unset, so it never loads
   * MCP servers. See `resolveAutonomousMcpArgs`.
   */
  enableMcp?: boolean;
  /** Model-policy override (Quality Program WS0): pin the model + effort for this spawn. */
  model?: string;
  effort?: string;
  /** Best-known spend attribution — recorded with the run's terminal outcome. */
  attribution?: SpawnAttribution;
  /**
   * The run's declared `@@CALLBACK` descriptors (terminal runs). When present the
   * execution settles them itself when the run ends — see run-callbacks.ts.
   */
  callbacks?: TaskCallback[];
  /** App origin the callbacks resolve against; defaults to the server's own origin. */
  appOrigin?: string;
  /**
   * An explicit MCP config file for this spawn (Studio threads): appends
   * `--mcp-config <path> --strict-mcp-config`, so the session loads ONLY that file's
   * servers. Wins over `enableMcp` (the env-gated autonomous config is then ignored).
   */
  mcpConfigPath?: string;
  /**
   * Write the terminal log under this folder instead of `<projectPath>/.claude/logs`
   * (Studio: a game worktree must not collect PoF's logs). When set, a missing
   * `projectPath` is an ERROR event and is never auto-created.
   */
  logDir?: string;
}

/**
 * Builds the `claude` CLI arg list. Pure + exported so it can be unit-tested
 * without spawning a process. With no opts it returns exactly the long-standing
 * base args (off-state is byte-for-byte unchanged); `--mcp-config` is appended
 * only when an autonomous caller opts in AND POF_CLI_MCP_CONFIG resolves, or when
 * a caller names its own `mcpConfigPath` (which wins over `enableMcp`).
 */
export function buildCliArgs(
  opts: { resumeSessionId?: string; enableMcp?: boolean; model?: string; effort?: string; mcpConfigPath?: string } = {},
): string[] {
  const args = ['-p', '-', '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'];
  if (opts.resumeSessionId) args.push('--resume', opts.resumeSessionId);
  // Model-policy wiring (Quality Program WS0): a caller can pin which Claude model +
  // thinking effort powers this spawn. Off-state (neither provided) stays byte-identical.
  if (opts.model) args.push('--model', opts.model);
  if (opts.effort) args.push('--effort', opts.effort);
  if (opts.mcpConfigPath) args.push('--mcp-config', opts.mcpConfigPath, '--strict-mcp-config');
  else if (opts.enableMcp) args.push(...resolveAutonomousMcpArgs());
  return args;
}

/** Characters cmd.exe acts on even inside double quotes (or that would end the quoting): refused, never escaped. */
const CMD_UNSAFE = /["%!^&|<>\r\n\0]/;
/** Characters that split or alter an argument on the cmd.exe line unless the argument is double-quoted. */
const CMD_NEEDS_QUOTES = /[\s;,=()]/;

/**
 * Windows spawns go through `claude.cmd` with `shell: true`, which joins the args into one
 * cmd.exe line UNQUOTED: a session id or a path with a space would split, and a `&` would
 * run a second command. Each arg is returned as-is when it is plain (so the default args stay
 * byte-identical), double-quoted when it holds a space or a cmd separator, and REFUSED when it
 * holds a character cmd.exe acts on even inside quotes (`"` `%` `!` `^` `&` `|` `<` `>`, newlines).
 */
export function quoteArgsForCmd(args: readonly string[]): { ok: true; args: string[] } | { ok: false; reason: string } {
  const out: string[] = [];
  for (const a of args) {
    if (CMD_UNSAFE.test(a)) return { ok: false, reason: `refused to pass an argument holding a cmd.exe metacharacter: ${JSON.stringify(a)}` };
    // Trailing backslashes are doubled inside quotes, or the C runtime would read `\"` as a literal quote.
    out.push(a === '' || CMD_NEEDS_QUOTES.test(a) ? `"${a.replace(/(\\+)$/, '$1$1')}"` : a);
  }
  return { ok: true, args: out };
}

export function startExecution(
  projectPath: string,
  prompt: string,
  resumeSessionId?: string,
  onEvent?: (event: CLIExecutionEvent) => void,
  options?: StartExecutionOptions
): string {
  const executionId = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // Prune finished/old executions before adding a new one so the module-global
  // `activeExecutions` map stays bounded over a long-running dev server. Only
  // non-running entries past maxAgeMs are removed; active runs survive.
  cleanupExecutions();

  const logDir = options?.logDir;
  // With an explicit logDir the cwd is the caller's claim (a Studio worktree): a missing one is
  // an error event below, never silently created.
  const missingCwd = logDir !== undefined && !fs.existsSync(projectPath);

  // Ensure project directory exists (for fresh projects the dir may not exist yet)
  if (logDir === undefined && !fs.existsSync(projectPath)) {
    fs.mkdirSync(projectPath, { recursive: true });
  }

  let logFilePath: string;
  if (logDir === undefined) {
    ensureLogsDirectory(projectPath);
    logFilePath = getLogFilePath(projectPath, executionId);
  } else {
    fs.mkdirSync(logDir, { recursive: true });
    logFilePath = path.join(logDir, path.basename(getLogFilePath(projectPath, executionId)));
  }

  const execution: CLIExecution = {
    id: executionId,
    projectPath,
    prompt,
    process: null,
    status: 'running',
    startTime: Date.now(),
    events: [],
    logFilePath,
    listeners: new Set(),
    attribution: options?.attribution,
    callbacks: options?.callbacks?.length ? options.callbacks : undefined,
    appOrigin: options?.appOrigin,
  };

  activeExecutions.set(executionId, execution);

  const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });
  // A full disk or a removed folder must cost the log, not the server: an unhandled stream error ends the process.
  logStream.on('error', (e: Error) => { streamClosed = true; logger.warn(`[cli] log file unavailable: ${e.message}`); });
  let streamClosed = false;

  const logMessage = (msg: string) => {
    const timestamp = new Date().toISOString();
    if (!streamClosed) {
      try { logStream.write(`[${timestamp}] ${msg}\n`); } catch { /* ignore */ }
    }
  };

  const closeLogStream = () => {
    if (!streamClosed) { streamClosed = true; logStream.end(); }
  };

  /** The caller's callback runs inside a stream handler, where a throw would end the whole server. */
  const notifyCaller = (event: CLIExecutionEvent) => {
    try { onEvent?.(event); } catch (e) { logger.warn('[cli] the run\'s event callback failed:', e); }
  };

  const emitEvent = (event: CLIExecutionEvent) => {
    execution.events.push(event);
    notifyCaller(event);
    for (const listener of execution.listeners) {
      try { listener(event); } catch { /* ignore listener errors */ }
    }
    // Persist the run's spend the moment it terminates — result OR error — so the
    // ledger counts EVERY spawn (interactive, autonomous, failed, aborted, synthetic),
    // not just clean client results. Guarded to record exactly once per execution.
    if (!execution.spendRecorded && (event.type === 'result' || event.type === 'error')) {
      execution.spendRecorded = true;
      recordExecutionSpend(execution, event);
    }
  };

  /**
   * Settle the run's declared callbacks once, from the text it produced — the run's
   * owner does this, not whichever tab happens to be watching. Emits a `callbacks`
   * event and records `callbackStatus`. A run that declared none is untouched.
   */
  const settleDeclaredCallbacks = () => {
    const declared = execution.callbacks;
    if (!declared || execution.callbacksSettling) return;
    execution.callbacksSettling = true;
    const text = execution.events
      .filter((e) => e.type === 'text')
      .map((e) => String(e.data.content ?? ''))
      .join('\n');
    void settleRunCallbacks({ text, callbacks: declared, appOrigin: execution.appOrigin ?? getAppOrigin() })
      .catch((e): RunCallbackSettlement => ({
        status: 'failed',
        failed: [{ callbackId: '*', payload: '', error: e instanceof Error ? e.message : 'settlement failed' }],
      }))
      .then((settled) => {
        execution.callbackStatus = settled.status;
        execution.callbacksFailed = settled.failed;
        logMessage(`Callbacks settled: ${settled.status} (${settled.failed.length} failed)`);
        emitEvent({ type: 'callbacks', data: { status: settled.status, failed: settled.failed }, timestamp: Date.now() });
      });
  };

  logMessage('=== Claude Terminal Execution Started ===');
  logMessage(`Execution ID: ${executionId}`);
  logMessage(`Project Path: ${projectPath}`);

  const isWindows = process.platform === 'win32';
  // A bare `claude` on win32: with shell:true cmd.exe resolves it through PATHEXT, so both installs work - the npm
  // shim (`claude.cmd`) and the native installer (`claude.exe`, which ships NO .cmd: hardcoding `claude.cmd` made every
  // spawn exit 1 with "'claude.cmd' is not recognized" on a native install - found by the Studio seam smoke 2026-12-13).
  const command = 'claude';
  const builtArgs = buildCliArgs({
    resumeSessionId, enableMcp: options?.enableMcp, model: options?.model, effort: options?.effort,
    mcpConfigPath: options?.mcpConfigPath,
  });
  // shell:true on win32 joins args unquoted into one cmd.exe line (see quoteArgsForCmd).
  const quoted = isWindows ? quoteArgsForCmd(builtArgs) : { ok: true as const, args: builtArgs };

  const failBeforeSpawn = (message: string): string => {
    logMessage(`[ERROR] ${message}`);
    closeLogStream();
    execution.status = 'error';
    execution.endTime = Date.now();
    emitEvent({ type: 'error', data: { message }, timestamp: Date.now() });
    return executionId;
  };
  if (missingCwd) return failBeforeSpawn(`Working directory does not exist: ${projectPath}`);
  if (!quoted.ok) return failBeforeSpawn(quoted.reason);
  const args = quoted.args;

  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;

  try {
    const childProcess = spawn(command, args, {
      cwd: projectPath,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: isWindows,
      env,
    });

    execution.process = childProcess;
    // A CLI that is missing or dies at once closes the pipe first; unhandled, that EPIPE would end the
    // server and every sibling run. The run itself fails through its 'close' or 'error' event.
    childProcess.stdin.on('error', (e: Error) => { logMessage(`[ERROR] could not send the prompt: ${e.message}`); });
    childProcess.stdin.write(prompt);
    childProcess.stdin.end();

    let lineBuffer = '';
    let resultEventEmitted = false;
    let assistantMessageCount = 0;

    const processLine = (line: string) => {
      const parsed = parseStreamJsonLine(line);
      if (!parsed) return;

      if (parsed.type === 'system' && parsed.subtype === 'init') {
        execution.sessionId = parsed.session_id;
        const initEvent: CLIExecutionEvent = { type: 'init', data: { sessionId: parsed.session_id, tools: parsed.tools, model: parsed.model, cwd: parsed.cwd, version: parsed.claude_code_version }, timestamp: Date.now() };
        emitEvent(initEvent);
      } else if (parsed.type === 'assistant') {
        assistantMessageCount++;
        const textContent = extractTextContent(parsed);
        if (textContent) {
          const textEvent: CLIExecutionEvent = { type: 'text', data: { content: textContent, model: parsed.message?.model }, timestamp: Date.now() };
          emitEvent(textEvent);
        }
        for (const toolUse of extractToolUses(parsed)) {
          const toolEvent: CLIExecutionEvent = { type: 'tool_use', data: { id: toolUse.id, name: toolUse.name, input: toolUse.input }, timestamp: Date.now() };
          emitEvent(toolEvent);
        }
      } else if (parsed.type === 'user') {
        for (const result of blocksOf(parsed).filter(c => c.type === 'tool_result')) {
          const resultEvent: CLIExecutionEvent = { type: 'tool_result', data: { toolUseId: result.tool_use_id, content: result.content }, timestamp: Date.now() };
          emitEvent(resultEvent);
        }
      } else if (parsed.type === 'result') {
        resultEventEmitted = true;
        // Normalize token usage + cost across CLI result shapes (top-level vs.
        // nested, snake_case vs. camelCase) so the metrics actually surface
        // instead of being silently dropped — see result-metrics.ts.
        const metrics = extractResultMetrics(parsed as unknown as Record<string, unknown>, execution.sessionId);
        execution.sessionId = metrics.sessionId || execution.sessionId;
        const resultEvent: CLIExecutionEvent = { type: 'result', data: { sessionId: metrics.sessionId, usage: metrics.usage, durationMs: metrics.durationMs, costUsd: metrics.costUsd, isError: metrics.isError }, timestamp: Date.now() };
        emitEvent(resultEvent);
        settleDeclaredCallbacks();
      }
    };

    // A pipe delivers bytes: a character can span two reads, so the decoder holds its first half
    // until the rest arrives (decoding each chunk alone would put U+FFFD in the text and callbacks).
    const decoder = new StringDecoder('utf8');

    childProcess.stdout.on('data', (data: Buffer) => {
      const text = decoder.write(data);
      logMessage(`[STDOUT] ${text.trim()}`);
      // Deliver raw stdout to live listeners only — do NOT retain it in
      // execution.events. The only consumers (stream/query routes, awaitCallback,
      // getExecutionStatus) all skip/ignore 'stdout' events, so pushing the full
      // raw chunk into events just duplicated the entire stdout stream in memory
      // for the life of the process.
      const stdoutEvent: CLIExecutionEvent = { type: 'stdout', data: { raw: text }, timestamp: Date.now() };
      notifyCaller(stdoutEvent);
      for (const listener of execution.listeners) {
        try { listener(stdoutEvent); } catch { /* ignore listener errors */ }
      }
      lineBuffer += text;
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() || '';
      for (const line of lines) processLine(line);
    });

    childProcess.stderr.on('data', (data: Buffer) => {
      logMessage(`[STDERR] ${data.toString().trim()}`);
    });

    childProcess.on('close', (code: number) => {
      lineBuffer += decoder.end();
      if (lineBuffer.trim()) { processLine(lineBuffer); lineBuffer = ''; }
      const durationMs = Date.now() - execution.startTime;
      logMessage(`Process exited with code: ${code}, duration: ${durationMs}ms`);
      closeLogStream();
      execution.endTime = Date.now();
      execution.status = execution.aborted ? 'aborted' : code === 0 ? 'completed' : 'error';

      if (code !== 0) {
        emitEvent({ type: 'error', data: { exitCode: code, message: `Process exited with code ${code}` }, timestamp: Date.now() });
      } else if (!resultEventEmitted) {
        // Every run ends with a terminal event: the stream, the callers and the spend ledger all wait for one.
        if (assistantMessageCount > 0) {
          emitEvent({ type: 'result', data: { sessionId: execution.sessionId, isError: false, synthetic: true }, timestamp: Date.now() });
        } else {
          // Exit 0 with nothing said is not a success: there is no work to show for it.
          if (execution.status === 'completed') execution.status = 'error';
          emitEvent({ type: 'error', data: { message: 'The session ended without a result', noResult: true }, timestamp: Date.now() });
        }
      }
      // A clean exit settles the declared callbacks even without a result line
      // (no-op when the result already started the settlement).
      if (code === 0) settleDeclaredCallbacks();
    });

    childProcess.on('error', (err: Error) => {
      logMessage(`[ERROR] ${err.message}`);
      closeLogStream();
      execution.endTime = Date.now();
      execution.status = 'error';
      emitEvent({ type: 'error', data: { message: err.message }, timestamp: Date.now() });
    });

    const timeoutHandle = setTimeout(() => {
      if (!childProcess.killed) {
        // shell:true on win32 means childProcess is the cmd.exe wrapper —
        // kill the tree or claude's node.exe keeps running past the timeout.
        killProcessTree(childProcess);
        execution.status = 'error';
        const timeoutMinutes = UI_TIMEOUTS.cliExecutionTimeout / 60000;
        // `timedOut` lets the settlement seam (run-settle.ts) name this `timeout`, not a crash.
        emitEvent({ type: 'error', data: { message: `Execution timed out after ${timeoutMinutes} minutes`, timedOut: true }, timestamp: Date.now() });
      }
    }, UI_TIMEOUTS.cliExecutionTimeout);

    childProcess.on('close', () => clearTimeout(timeoutHandle));
  } catch (error) {
    closeLogStream();
    execution.status = 'error';
    execution.endTime = Date.now();
    emitEvent({ type: 'error', data: { message: error instanceof Error ? error.message : 'Unknown error' }, timestamp: Date.now() });
  }

  return executionId;
}

export function getExecution(executionId: string): CLIExecution | undefined {
  return activeExecutions.get(executionId);
}

/** Subscribe to live events from an execution. Returns an unsubscribe function. */
export function subscribeToExecution(executionId: string, listener: CLIEventListener): (() => void) | null {
  const execution = activeExecutions.get(executionId);
  if (!execution) return null;
  execution.listeners.add(listener);
  return () => { execution.listeners.delete(listener); };
}

/**
 * Stop a run. Only a live one: a finished run keeps its outcome, and its PID may already belong
 * to another process, so it is never killed. Returns whether this call stopped it.
 */
export function abortExecution(executionId: string): boolean {
  const execution = activeExecutions.get(executionId);
  if (!execution || !execution.process || execution.status !== 'running') return false;
  // shell:true on win32 means execution.process is the cmd.exe wrapper; a
  // plain kill() leaves claude's node.exe editing files and billing tokens.
  killProcessTree(execution.process);
  // The 'close' handler that fires from the kill reads this flag: the run stays 'aborted'
  // and its spend row is stamped 'aborted'.
  execution.aborted = true;
  execution.status = 'aborted';
  execution.endTime = Date.now();
  return true;
}

export function getActiveExecutions(): CLIExecution[] {
  return Array.from(activeExecutions.values()).filter(e => e.status === 'running');
}

export function cleanupExecutions(maxAgeMs: number = 3600000): void {
  const now = Date.now();
  for (const [id, execution] of activeExecutions) {
    if (execution.status !== 'running' && execution.endTime && now - execution.endTime > maxAgeMs) {
      activeExecutions.delete(id);
    }
  }
}

/**
 * Await the parsed @@CALLBACK object from a CLI execution (the one-shot routes).
 *
 * Settles through the one settlement seam ({@link settleExecution}, run-settle.ts):
 * resolves on the first valid @@CALLBACK...@@END_CALLBACK block, and rejects the
 * moment the run ends without one (`ended without a callback`), fails, or the window
 * elapses. On timeout a still-running session is aborted BEFORE rejecting: the wait
 * ending must not leave a billed Claude session editing files behind it (the caller
 * offers "Retry", which would join the orphan with a second session). A run that
 * already exited is never aborted, so no taskkill hits a dead PID. Aborting `signal` (a route
 * passes its request's) stops the session the same way: nobody is left to read its answer.
 * The rejection message is the seam's, naming the execution.
 */
export async function awaitCallback(
  executionId: string,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<unknown> {
  const settled = await settleExecution(executionId, {
    expect: 'callback',
    timeoutMs: opts.timeoutMs ?? UI_TIMEOUTS.callbackAwaitTimeout,
    signal: opts.signal,
  });
  if (!settled.ok) throw new Error(settled.error.message);
  return settled.data.callback?.data;
}

/**
 * Return a snapshot of an execution's current state, or null if not found.
 * Used by GET /api/one-shot/status/:executionId.
 */
export function getExecutionStatus(
  executionId: string,
): {
  state: 'running' | 'completed' | 'failed';
  exitCode?: number;
  lastEvent?: CLIExecutionEvent;
  /** The run's server-side callback verdict; null when none declared or not yet settled. */
  callbackStatus: CallbackStatus | null;
} | null {
  const execution = activeExecutions.get(executionId);
  if (!execution) return null;

  const stateMap: Record<CLIExecution['status'], 'running' | 'completed' | 'failed'> = {
    running: 'running',
    completed: 'completed',
    error: 'failed',
    aborted: 'failed',
  };

  const lastEvent = execution.events[execution.events.length - 1];
  // The CLI exits 0 even when its result is an error (a refused login, a turn limit): that run failed.
  const errorResult = execution.events.some((e) => e.type === 'result' && e.data.isError === true);
  return {
    state: execution.status === 'completed' && errorResult ? 'failed' : stateMap[execution.status],
    lastEvent,
    callbackStatus: execution.callbackStatus ?? null,
  };
}
