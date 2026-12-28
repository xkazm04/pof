/**
 * Starts a Claude Code session and reads its stream-json output: the text, the tool calls, the cost, and how it ended.
 * The one caller is the thought runner (`lib/dispatch/runner.ts`).
 */

import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import { CLAUDE_STRIP_ENV, childEnv } from '@pof-std/bridge';
import { UI_TIMEOUTS } from '@/lib/constants';
import { extractResultMetrics, runFailure, type NormalizedUsage } from '@/lib/claude-terminal/result-metrics';
import { killProcessTree } from '@/lib/process-tree-kill';
import { recordSpend } from '@/lib/cli-spend-db';
import { logger } from '@/lib/logger';

/** What a run's row in the spend ledger says it was for; 'unknown'/'interactive' when the caller supplies none. */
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
  type: 'init' | 'text' | 'tool_use' | 'tool_result' | 'result' | 'error';
  data: Record<string, unknown>;
  timestamp: number;
}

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
  /** Best-known spend attribution for this spawn (see {@link SpawnAttribution}). */
  attribution?: SpawnAttribution;
  /** Set once the run's spend row has been persisted: one per run. */
  spendRecorded?: boolean;
  /** Token usage each assistant message reported: what is known of a run that ends without its result. */
  seenUsage?: Map<string, NormalizedUsage>;
  /** What the run's results reported. Work left in the background makes a run give a second result, or more. */
  reported?: ReportedRun;
  /** Set by {@link abortExecution} so the spend row is stamped 'aborted'. */
  aborted?: boolean;
  timedOut?: boolean;
  /** The run was started with `--resume`. */
  resumed?: boolean;
}

/** The last result decides how the run ended. The CLI's cost is a running total; its usage and duration are each result's own. */
interface ReportedRun { isError: boolean; costUsd: number; durationMs: number; usage: NormalizedUsage }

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

function addUsage(list: Iterable<NormalizedUsage>): NormalizedUsage {
  const out: NormalizedUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  for (const u of list) {
    for (const k of Object.keys(out) as (keyof NormalizedUsage)[]) out[k] += u[k];
  }
  return out;
}

/** The usage seen on the way, one figure per message (the CLI repeats a message once per content block). */
const seenTotals = (execution: CLIExecution) => addUsage(execution.seenUsage?.values() ?? []);

function noteResult(execution: CLIExecution, data: CLIExecutionEvent['data']): void {
  const before = execution.reported;
  const usage = data.usage as NormalizedUsage | undefined;
  const cost = typeof data.costUsd === 'number' ? data.costUsd : 0;
  execution.reported = {
    isError: data.isError === true,
    costUsd: cost || (before?.costUsd ?? 0), // the last result of a crash may carry 0
    durationMs: (typeof data.durationMs === 'number' ? data.durationMs : 0) + (before?.durationMs ?? 0),
    usage: addUsage([before?.usage, usage].filter((u) => u !== undefined)),
  };
}

/**
 * Persist one execution's spend, when it is over. Records for EVERY spawn
 * — completed, failed, aborted, or synthetic — with best-known attribution and
 * status. A run that ends without its result (stopped, killed) has no cost: 0 is stored,
 * read as "not known" (`spendShare.ts`), with the tokens its messages reported on the way. Never throws (spend recording must not break
 * a run's completion path).
 */
function recordExecutionSpend(execution: CLIExecution): void {
  if (execution.spendRecorded) return;
  execution.spendRecorded = true;
  try {
    const attr = execution.attribution ?? {};
    const { reported } = execution;
    const status: 'completed' | 'failed' | 'aborted' =
      execution.aborted ? 'aborted' : reported && !reported.isError ? 'completed' : 'failed';

    const usage = reported?.usage.outputTokens ? reported.usage : seenTotals(execution);
    const costUsd = reported?.costUsd ?? 0;
    const durationMs = reported?.durationMs || Date.now() - execution.startTime;

    recordSpend({
      moduleId: attr.moduleId,
      taskType: attr.taskType,
      taskLabel: attr.taskLabel ?? null,
      sessionKey: attr.sessionKey ?? null,
      costUsd,
      ...(execution.sessionId ? { session: { id: execution.sessionId, resumed: execution.resumed === true, saved: !execution.aborted && !execution.timedOut } } : {}),
      tokensIn: usage.inputTokens,
      tokensOut: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheCreationTokens: usage.cacheCreationTokens,
      durationMs,
      success: status === 'completed',
      status,
    });
  } catch (e) {
    logger.warn('Failed to record CLI spend (server-side):', e);
  }
}

export interface StartExecutionOptions {
  /** Model-policy override (Quality Program WS0): pin the model + effort for this spawn. */
  model?: string;
  effort?: string;
  /** Best-known spend attribution — recorded with the run's terminal outcome. */
  attribution?: SpawnAttribution;
  /**
   * An explicit MCP config file for this spawn: appends `--mcp-config <path> --strict-mcp-config`,
   * so the session loads ONLY that file's servers.
   */
  mcpConfigPath?: string;
  /**
   * Write the terminal log under this folder instead of `<projectPath>/.claude/logs`
   * (a game's worktree must not collect Poof's logs). When set, a missing
   * `projectPath` is an ERROR event and is never auto-created.
   */
  logDir?: string;
}

/** The `claude` arguments. Pure and exported, so they are tested without starting a process. */
export function buildCliArgs(
  opts: { resumeSessionId?: string; model?: string; effort?: string; mcpConfigPath?: string } = {},
): string[] {
  const args = ['-p', '-', '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'];
  if (opts.resumeSessionId) args.push('--resume', opts.resumeSessionId);
  if (opts.model) args.push('--model', opts.model);
  if (opts.effort) args.push('--effort', opts.effort);
  if (opts.mcpConfigPath) args.push('--mcp-config', opts.mcpConfigPath, '--strict-mcp-config');
  return args;
}

/** Characters cmd.exe acts on even inside double quotes (or that would end the quoting): refused, never escaped. */
/** How much of the end of a run's error output is kept, to say why it ended. */
const STDERR_KEPT = 600;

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
  // With an explicit logDir the cwd is the caller's claim (a thought's worktree): a missing one is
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
    attribution: options?.attribution,
    resumed: !!resumeSessionId,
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
    if (event.type === 'result') noteResult(execution, event.data);
    notifyCaller(event);
    // An error event is always the end. A result is not: the run may go on with what it left in the background,
    // so a run that gave one is recorded when its process closes.
    if (event.type === 'error') recordExecutionSpend(execution);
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
    resumeSessionId, model: options?.model, effort: options?.effort,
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

  // The other keys stay: a game's own tools read them (`games/gtai/voice/voice.mjs` the operator token, the character
  // recipe the picture key). No ceiling on waiting for subagents in the background (10 minutes by default, then their
  // work is thrown away): the run's own timeout is the bound.
  const env = { ...childEnv(CLAUDE_STRIP_ENV), CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' };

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
    let stderrTail = '';

    const processLine = (line: string) => {
      const parsed = parseStreamJsonLine(line);
      if (!parsed) return;

      if (parsed.type === 'system' && parsed.subtype === 'init') {
        execution.sessionId = parsed.session_id;
        const initEvent: CLIExecutionEvent = { type: 'init', data: { sessionId: parsed.session_id, tools: parsed.tools, model: parsed.model, cwd: parsed.cwd, version: parsed.claude_code_version }, timestamp: Date.now() };
        emitEvent(initEvent);
      } else if (parsed.type === 'assistant') {
        assistantMessageCount++;
        if (parsed.message?.usage) {
          const seen = extractResultMetrics({ usage: parsed.message.usage }).usage;
          (execution.seenUsage ??= new Map()).set(parsed.message.id ?? String(assistantMessageCount), seen);
        }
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
        const resultEvent: CLIExecutionEvent = { type: 'result', data: { sessionId: metrics.sessionId, usage: metrics.usage, durationMs: metrics.durationMs, costUsd: metrics.costUsd, isError: metrics.isError, ...(metrics.isError ? runFailure(parsed as unknown as Record<string, unknown>, stderrTail) : {}) }, timestamp: Date.now() };
        emitEvent(resultEvent);
      }
    };

    // A pipe delivers bytes: a character can span two reads, so the decoder holds its first half
    // until the rest arrives (decoding each chunk alone would put U+FFFD in the text).
    const decoder = new StringDecoder('utf8');

    childProcess.stdout.on('data', (data: Buffer) => {
      const text = decoder.write(data);
      logMessage(`[STDOUT] ${text.trim()}`);
      lineBuffer += text;
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() || '';
      for (const line of lines) processLine(line);
    });

    childProcess.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      logMessage(`[STDERR] ${text.trim()}`);
      stderrTail = (stderrTail + text).slice(-STDERR_KEPT);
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
        emitEvent({ type: 'error', data: { exitCode: code, message: `Process exited with code ${code}`, ...runFailure(undefined, stderrTail) }, timestamp: Date.now() });
      } else if (!resultEventEmitted) {
        // Every run ends with a terminal event: the caller and the spend ledger wait for one.
        if (assistantMessageCount > 0) {
          emitEvent({ type: 'result', data: { sessionId: execution.sessionId, isError: false, synthetic: true }, timestamp: Date.now() });
        } else {
          // Exit 0 with nothing said is not a success: there is no work to show for it.
          if (execution.status === 'completed') execution.status = 'error';
          emitEvent({ type: 'error', data: { message: 'The session ended without a result', noResult: true }, timestamp: Date.now() });
        }
      }
      recordExecutionSpend(execution);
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
        killProcessTree(childProcess, execution.startTime);
        execution.status = 'error';
        execution.timedOut = true;
        const timeoutMinutes = UI_TIMEOUTS.cliExecutionTimeout / 60000;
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

/**
 * Stop a run. Only a live one: a finished run keeps its outcome, and its PID may already belong
 * to another process, so it is never killed. Returns whether this call stopped it.
 */
export function abortExecution(executionId: string): boolean {
  const execution = activeExecutions.get(executionId);
  if (!execution || !execution.process || execution.status !== 'running') return false;
  // shell:true on win32 means execution.process is the cmd.exe wrapper; a
  // plain kill() leaves claude's node.exe editing files and billing tokens.
  killProcessTree(execution.process, execution.startTime);
  // The 'close' handler that fires from the kill reads this flag: the run stays 'aborted'
  // and its spend row is stamped 'aborted'.
  execution.aborted = true;
  execution.status = 'aborted';
  execution.endTime = Date.now();
  return true;
}

export function cleanupExecutions(maxAgeMs: number = 3600000): void {
  const now = Date.now();
  for (const [id, execution] of activeExecutions) {
    if (execution.status !== 'running' && execution.endTime && now - execution.endTime > maxAgeMs) {
      activeExecutions.delete(id);
    }
  }
}
