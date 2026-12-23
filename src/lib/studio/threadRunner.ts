/**
 * Server-only: runs a Studio thread's turns (cli-service `startExecution` with `--resume`, cwd = the thread's
 * worktree, pof-mcp attached), holds the per-thread lock and the per-game running cap, runs the fence check after
 * every turn, and publishes live events. Spark game-cockpit Phase B; the contract signature of `startTurn` is kept,
 * WP-B1b built it; WP-B1a calls `startTurn` from the decisions-answer hook.
 *
 * A turn, in order:
 *  1. `startTurn` (synchronous): refuse unless the thread is idle/interrupted with a worktree and the game runs fewer
 *     than `STUDIO_MAX_RUNNING` turns; TAKE THE LOCK (state `running`, `turn + 1`) before any await; append the
 *     owner's message. Returns the turn number at once.
 *  2. In the background: snapshot the fence (`fence.ts`), build the prompt (`studioBrief.ts`: the Studio brief on
 *     the first turn, the owner's text + a board line on resumed turns), spawn with the Studio MCP config and the
 *     Studio log folder (never the worktree's `.claude/logs`).
 *  3. Stream: assistant text -> `delta` (the turn's running text so far: replace, do not append), tool calls ->
 *     `tool` started/done (still open at the end -> error), the session id is kept from `init` and `result`.
 *  4. Settle once (result, error, or a clean exit with neither): persist the assistant message, run the fence check
 *     -> `breached` + a system message naming what changed, else `idle`. The lock is held until this is done.
 * Stop (`stopTurn`): abort the execution, `restoreBeforeTurn` on the board, a system message, then the same fence.
 */
import { abortExecution, getExecution, startExecution, type CLIExecutionEvent } from '@/lib/claude-terminal/cli-service';
import { readBoard, restoreBeforeTurn } from '@/lib/studio/boardStore';
import { checkFence, snapshotFence, type FenceRoots, type FenceSnapshot } from '@/lib/studio/fence';
import { publishStudioEvent } from '@/lib/studio/studioEvents';
import { buildFirstTurnPrompt, buildLaterTurnPrompt, ownerTextFor } from '@/lib/studio/studioBrief';
import { studioLogDir, studioMcpConfigForTurn } from '@/lib/studio/studioMcp';
import {
  appendMessage, getThreadRow, getThreadRowById, isInterrupted, isTurnLive, listThreadRows, markTurnDone, markTurnLive,
  threadBusy, updateThread, type StoreRefusal, type ThreadRow,
} from '@/lib/studio/threadStore';
import { INBOX_SLUG, STUDIO_MAX_RUNNING, STUDIO_MESSAGE_MAX, type StudioBoard } from '@/lib/studio/studioTypes';
import { studioPathsFor, type StudioPaths } from '@/lib/studio/worktree';
import { getGame, isGameId } from '@/lib/games/registry';
import { resolveDispatchModelChoice } from '@/lib/model-policy';
import { logger } from '@/lib/logger';
import { ok, err, type Result } from '@/types/result';

/** Who started the turn: the owner typing, or the owner's answer to one of the thread's asks. */
export type TurnSource = { kind: 'owner' } | { kind: 'answer'; askId: string; choice: string; note: string };

/** How a turn came to its end: by itself (done, failed or breached), or because the owner stopped it. */
export type TurnEnd = 'ended' | 'stopped';

interface TurnCtx {
  threadId: number;
  gameId: string;
  slug: string;
  turn: number;
  roots: FenceRoots;
  executionId?: string;
  snapshot?: FenceSnapshot;
  sessionId?: string;
  text: string;
  /** tool_use id -> tool name, for calls not yet answered. */
  openTools: Map<string, string>;
  /** A terminal event (result / error / close) has been taken. */
  terminal: boolean;
  stopping: boolean;
  settled: Promise<TurnEnd>;
  resolveSettled: (end: TurnEnd) => void;
}

const g = globalThis as typeof globalThis & { __pofStudioTurns?: Map<number, TurnCtx> };
const turns: Map<number, TurnCtx> = (g.__pofStudioTurns ??= new Map());

/** Resolves when the thread's live turn has fully settled (fence checked); undefined when none is live. */
export function turnSettled(gameId: string, slug: string): Promise<TurnEnd> | undefined {
  const row = getThreadRow(gameId, slug);
  return row ? turns.get(row.id)?.settled : undefined;
}

/**
 * Start a turn (refused while the thread runs, when the game already runs `STUDIO_MAX_RUNNING` threads, or when
 * the thread is not idle/interrupted). Returns the turn number at once; the turn runs in the background.
 */
export function startTurn(gameId: string, slug: string, text: string, source: TurnSource): Result<{ turn: number }, string> {
  if (!isGameId(gameId)) return err(`unknown game ${JSON.stringify(gameId)}`);
  if (!getGame(gameId).studio) return err(`${gameId} has no Studio (GameDef.studio is not declared)`);
  const row = getThreadRow(gameId, slug);
  if (!row) return err(`no thread ${slug} for ${gameId}`);
  if (slug === INBOX_SLUG) return err('the inbox has no workspace; start a thread');
  if (isTurnLive(row.id)) return err('a turn is already running in this thread');
  const busy = threadBusy(row.id);
  if (busy) return err(`the thread is busy (${busy})`);
  const state = isInterrupted(row) ? 'interrupted' : row.state;
  if (state !== 'idle' && state !== 'interrupted') return err(`the thread is ${state}${row.reason ? `: ${row.reason}` : ''}`);
  if (!row.worktree) return err('the thread has no workspace');
  if (typeof text !== 'string') return err('text must be a string');
  const ownerText = ownerTextFor(text, source);
  if (!ownerText.trim()) return err('the message is empty');
  if (ownerText.length > STUDIO_MESSAGE_MAX) return err(`the message is longer than ${STUDIO_MESSAGE_MAX} characters`);
  const running = listThreadRows(gameId).filter((r) => isTurnLive(r.id)).length;
  if (running >= STUDIO_MAX_RUNNING) {
    return err(`${gameId} already runs ${running} Studio turns (at most ${STUDIO_MAX_RUNNING} at once); wait for one to finish`);
  }
  const paths = studioPathsFor(gameId);
  if (!paths.ok) return err(paths.error);

  // THE LOCK: taken synchronously, before any await, so a second call refuses at `isTurnLive` above.
  markTurnLive(row.id);
  let locked: ThreadRow;
  try {
    locked = updateThread(row.id, { state: 'running', turn: row.turn + 1, reason: null, executionId: null });
    appendMessage(locked, 'owner', ownerText);
  } catch (e) {
    markTurnDone(row.id);
    return err(`could not start the turn: ${e instanceof Error ? e.message : 'database write failed'}`);
  }
  let resolveSettled: (end: TurnEnd) => void = () => {};
  const settled = new Promise<TurnEnd>((r) => { resolveSettled = r; });
  const ctx: TurnCtx = {
    threadId: row.id, gameId, slug, turn: locked.turn,
    roots: { engineRoot: paths.data.engineRoot, pofRoot: paths.data.pofRoot, worktree: row.worktree },
    text: '', openTools: new Map(), terminal: false, stopping: false, settled, resolveSettled,
  };
  turns.set(row.id, ctx);
  void runTurn(ctx, locked, ownerText, paths.data).catch((e) => {
    logger.error('[studio] turn crashed', e);
    void settle(ctx, `The turn failed inside PoF: ${e instanceof Error ? e.message : 'unknown error'}`);
  });
  return ok({ turn: locked.turn });
}

function boardOrNull(gameId: string, slug: string): StudioBoard | null {
  try { return readBoard(gameId, slug); } catch (e) {
    logger.warn('[studio] board unreadable for the turn prompt', e);
    return null;
  }
}

async function runTurn(ctx: TurnCtx, row: ThreadRow, ownerText: string, paths: StudioPaths): Promise<void> {
  const snap = await snapshotFence(ctx.roots);
  if (ctx.stopping) return; // stopTurn finalizes, and the next turn may already hold the lock
  if (!snap.ok) {
    ctx.terminal = true;
    return finalize(ctx, 'idle', [`The turn did not start: the fence snapshot failed (${snap.error}).`]);
  }
  ctx.snapshot = snap.data;
  const mcp = studioMcpConfigForTurn();
  if (!mcp.ok) {
    ctx.terminal = true;
    return finalize(ctx, 'idle', [`The turn did not start: ${mcp.error}`]);
  }
  const game = getGame(ctx.gameId);
  const prompt = row.claudeSessionId
    ? buildLaterTurnPrompt(ownerText, boardOrNull(ctx.gameId, ctx.slug))
    : buildFirstTurnPrompt(
      { game, slug: row.slug, title: row.title, branch: row.branch, worktree: ctx.roots.worktree, base: paths.base }, ownerText,
    );
  const choice = resolveDispatchModelChoice({ taskType: 'studio-turn' });
  const executionId = startExecution(ctx.roots.worktree, prompt, row.claudeSessionId, (e) => onEvent(ctx, e), {
    mcpConfigPath: mcp.data,
    logDir: studioLogDir(),
    ...choice,
    attribution: { taskType: 'studio-turn', taskLabel: row.title, sessionKey: `${ctx.gameId}/${ctx.slug}` },
  });
  ctx.executionId = executionId;
  if (!ctx.terminal) updateThread(ctx.threadId, { executionId });
  // A clean exit with no result line emits nothing: settle on the process close (after cli-service's own handler).
  getExecution(executionId)?.process?.once('close', () => setImmediate(() => {
    if (!ctx.terminal) { ctx.terminal = true; void settle(ctx, 'The session ended without a result.'); }
  }));
  await ctx.settled;
}

function onEvent(ctx: TurnCtx, e: CLIExecutionEvent): void {
  if (ctx.terminal && e.type !== 'callbacks') return;
  switch (e.type) {
    case 'init': {
      const sid = typeof e.data.sessionId === 'string' ? e.data.sessionId : undefined;
      if (sid) {
        ctx.sessionId = sid;
        // Kept at once: a turn stopped mid-way still resumes the same session next time.
        if (getThreadRowById(ctx.threadId)?.claudeSessionId !== sid) updateThread(ctx.threadId, { claudeSessionId: sid });
      }
      return;
    }
    case 'text': {
      const chunk = String(e.data.content ?? '');
      if (!chunk) return;
      ctx.text = ctx.text ? `${ctx.text}\n\n${chunk}` : chunk;
      publishStudioEvent(ctx.gameId, ctx.slug, { type: 'delta', turn: ctx.turn, text: ctx.text });
      return;
    }
    case 'tool_use': {
      const name = String(e.data.name ?? 'tool');
      ctx.openTools.set(String(e.data.id ?? name), name);
      publishStudioEvent(ctx.gameId, ctx.slug, { type: 'tool', turn: ctx.turn, name, status: 'started' });
      return;
    }
    case 'tool_result': {
      const id = String(e.data.toolUseId ?? '');
      const name = ctx.openTools.get(id);
      if (name === undefined) return;
      ctx.openTools.delete(id);
      publishStudioEvent(ctx.gameId, ctx.slug, { type: 'tool', turn: ctx.turn, name, status: 'done' });
      return;
    }
    case 'result': {
      ctx.terminal = true;
      if (typeof e.data.sessionId === 'string' && e.data.sessionId) ctx.sessionId = e.data.sessionId;
      if (ctx.stopping) return;
      void settle(ctx, e.data.isError === true ? 'The session reported an error result.' : undefined);
      return;
    }
    case 'error': {
      ctx.terminal = true;
      if (ctx.stopping) return;
      void settle(ctx, `The turn ended with an error: ${String(e.data.message ?? 'unknown error')}`);
      return;
    }
    default:
      return;
  }
}

/** Close out the stream state shared by a normal end and a stop: open tools, the assistant text, the session id. */
function closeStream(ctx: TurnCtx): void {
  for (const name of ctx.openTools.values()) {
    publishStudioEvent(ctx.gameId, ctx.slug, { type: 'tool', turn: ctx.turn, name, status: 'error' });
  }
  ctx.openTools.clear();
  const row = getThreadRowById(ctx.threadId);
  if (!row) return;
  if (ctx.text.trim()) appendMessage(row, 'assistant', ctx.text);
  if (ctx.sessionId && row.claudeSessionId !== ctx.sessionId) updateThread(ctx.threadId, { claudeSessionId: ctx.sessionId });
}

/** A normal end (result / error / close): persist, fence, release. */
async function settle(ctx: TurnCtx, problem?: string): Promise<void> {
  try {
    closeStream(ctx);
  } catch (e) {
    logger.error('[studio] could not persist the turn', e);
  }
  return finalize(ctx, 'idle', problem ? [problem] : []);
}

/** Run the fence (when a snapshot exists), write the end state + system lines, release the lock. */
async function finalize(ctx: TurnCtx, okState: 'idle', lines: string[]): Promise<void> {
  try {
    const breaches = ctx.snapshot
      ? await checkFence(ctx.roots, ctx.snapshot, getThreadRowById(ctx.threadId)?.branch ?? '')
      : [];
    const row = getThreadRowById(ctx.threadId);
    if (row) {
      for (const l of lines) appendMessage(row, 'system', l);
      if (breaches.length) {
        const reason = `Fence breach: ${breaches.join(' | ')}`;
        const breached = updateThread(ctx.threadId, { state: 'breached', reason, executionId: null });
        appendMessage(breached, 'system', `${reason}. The thread is stopped until you clear the breach.`);
      } else {
        updateThread(ctx.threadId, { state: okState, reason: null, executionId: null });
      }
    }
  } catch (e) {
    logger.error('[studio] could not finalize the turn', e);
  } finally {
    // Only this turn's own lock: a turn finalized twice must not free the one started since.
    if (turns.get(ctx.threadId) === ctx) {
      markTurnDone(ctx.threadId);
      turns.delete(ctx.threadId);
    }
    ctx.resolveSettled(ctx.stopping ? 'stopped' : 'ended');
  }
}

/**
 * Stop the live turn: abort the execution, put the board back where the turn began (`restoreBeforeTurn`), say what
 * happened, then run the fence. Resolves once the thread has settled.
 */
export async function stopTurn(gameId: string, slug: string): Promise<Result<{ rolledBack: number }, StoreRefusal>> {
  const row = getThreadRow(gameId, slug);
  if (!row) return err({ status: 404, reason: `no thread ${slug} for ${gameId}` });
  const ctx = turns.get(row.id);
  if (!ctx || !isTurnLive(row.id)) return err({ status: 409, reason: 'no turn is running' });
  if (ctx.stopping) return err({ status: 409, reason: 'the turn is already stopping' });
  if (ctx.terminal) return err({ status: 409, reason: 'the turn is already finishing' });
  ctx.stopping = true;
  ctx.terminal = true;
  if (ctx.executionId) abortExecution(ctx.executionId);
  let rolledBack = 0;
  const lines: string[] = [];
  try {
    rolledBack = restoreBeforeTurn(row.id, ctx.turn);
    lines.push(rolledBack === 0 ? 'Stopped. Nothing changed.' : `Stopped. Rolled back ${rolledBack} board change${rolledBack === 1 ? '' : 's'}.`);
  } catch (e) {
    lines.push(`Stopped. The board could not be restored: ${e instanceof Error ? e.message : 'restore failed'}`);
  }
  try { closeStream(ctx); } catch (e) { logger.error('[studio] could not persist the stopped turn', e); }
  await finalize(ctx, 'idle', lines);
  return ok({ rolledBack });
}

/** The owner clears a breach: the thread goes back to idle. */
export function clearBreach(gameId: string, slug: string): Result<ThreadRow, StoreRefusal> {
  const row = getThreadRow(gameId, slug);
  if (!row) return err({ status: 404, reason: `no thread ${slug} for ${gameId}` });
  if (row.state !== 'breached') return err({ status: 409, reason: `the thread is not breached (${row.state})` });
  const cleared = updateThread(row.id, { state: 'idle', reason: null });
  appendMessage(cleared, 'system', 'The owner cleared the breach.');
  return ok(cleared);
}
