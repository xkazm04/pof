/**
 * Server-only: Studio threads and their transcript (tables `studio_threads`, `studio_messages` in studioDb.ts).
 * Spark game-cockpit Phase B. The exported signatures of the contract stub are kept; WP-B1b built the bodies;
 * WP-B1a (board) only CALLS `getThreadRow` / `ensureInboxThread`.
 *
 * Lifecycle: `createThread` inserts `preparing` and makes the worktree in the background (`worktree.ts`), then
 * `idle` or `failed` + reason; a `failed` thread can be created again under the same slug (a retry). `closeThread`
 * removes the worktree, keeps the branch, and is refused while a turn runs. The inbox (`inbox`) has no worktree.
 *
 * Process-local truth (on `globalThis`, so a hot reload keeps it and a restart loses it, exactly like cli-service's
 * executions): which threads have a LIVE turn in this process, which are being prepared, and which are busy closing.
 * `interrupted` is derived from it: a row stored `running` whose turn is not live here and whose execution cli-service
 * does not know. So is a preparation the server did not live to finish: it reads `failed`, and can be retried or closed.
 */
import { getStudioDb } from '@/lib/studio/studioDb';
import { publishStudioEvent } from '@/lib/studio/studioEvents';
import { getExecution } from '@/lib/claude-terminal/cli-service';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { readAnswers, readAsks } from '@/lib/games/decisions/readDecisions';
import type { GitRun } from '@/lib/dispatch/git';
import { isGameId } from '@/lib/games/registry';
import type { GameId } from '@/lib/games/types';
import {
  INBOX_SLUG, STUDIO_SLUG, STUDIO_TITLE_MAX, studioAskLane,
  type StudioMessage, type StudioThread, type StudioThreadState,
} from '@/lib/studio/studioTypes';
import {
  clearHalfMade, prepareWorktree, removeWorktree, studioBranch, studioPathsFor, type PreparedWorktree, type StudioPaths,
} from '@/lib/studio/worktree';
import { ok, err, type Result } from '@/types/result';
import { logger } from '@/lib/logger';

/** A thread as stored (`interrupted` is never stored; `toThreadView` derives it). */
export interface ThreadRow {
  id: number;
  gameId: string;
  slug: string;
  title: string;
  state: Exclude<StudioThreadState, 'interrupted'>;
  reason?: string;
  branch: string;
  worktree?: string;
  claudeSessionId?: string;
  /** The live cli-service execution while `state === 'running'`. */
  executionId?: string;
  /** The current (or last) turn number; 0 before the first turn. Ops are stamped with it. */
  turn: number;
  createdAt: string;
  updatedAt: string;
}

interface DbRow {
  id: number; game_id: string; slug: string; title: string; state: string; reason: string | null; branch: string;
  worktree: string | null; claude_session_id: string | null; execution_id: string | null; turn: number;
  created_at: string; updated_at: string;
}

const fromDb = (r: DbRow): ThreadRow => ({
  id: r.id, gameId: r.game_id, slug: r.slug, title: r.title, state: r.state as ThreadRow['state'], branch: r.branch,
  turn: r.turn, createdAt: r.created_at, updatedAt: r.updated_at,
  ...(r.reason ? { reason: r.reason } : {}),
  ...(r.worktree ? { worktree: r.worktree } : {}),
  ...(r.claude_session_id ? { claudeSessionId: r.claude_session_id } : {}),
  ...(r.execution_id ? { executionId: r.execution_id } : {}),
});

const nowIso = () => new Date().toISOString();

// ── Process-local turn registry ───────────────────────────────────────────────────────────────────────────

interface Live { turns: Set<number>; busy: Map<number, string>; preparing?: Set<number> }
const g = globalThis as typeof globalThis & { __pofStudioLive?: Live };
const live: Live = (g.__pofStudioLive ??= { turns: new Set(), busy: new Map() });
const preparing = (live.preparing ??= new Set<number>());

/** The runner holds this from the lock until the turn is fully settled (fence checked). */
export function markTurnLive(threadId: number): void { live.turns.add(threadId); }
export function markTurnDone(threadId: number): void { live.turns.delete(threadId); }
export function isTurnLive(threadId: number): boolean { return live.turns.has(threadId); }
/** A non-turn operation in flight (closing): a turn must not start under it. Returns the activity, if any. */
export function threadBusy(threadId: number): string | undefined { return live.busy.get(threadId); }

// ── Reads ─────────────────────────────────────────────────────────────────────────────────────────────────

export function getThreadRow(gameId: string, slug: string): ThreadRow | undefined {
  const r = getStudioDb().prepare('SELECT * FROM studio_threads WHERE game_id = ? AND slug = ?').get(gameId, slug) as DbRow | undefined;
  return r ? fromDb(r) : undefined;
}

export function getThreadRowById(id: number): ThreadRow | undefined {
  const r = getStudioDb().prepare('SELECT * FROM studio_threads WHERE id = ?').get(id) as DbRow | undefined;
  return r ? fromDb(r) : undefined;
}

/** The game's `inbox` thread (external sessions that name no thread), created on first use. No worktree. */
export function ensureInboxThread(gameId: string): ThreadRow {
  const found = getThreadRow(gameId, INBOX_SLUG);
  if (found) return found;
  const at = nowIso();
  // The inbox has no branch of its own: `branch` is the empty string (the column is NOT NULL).
  getStudioDb().prepare(
    `INSERT OR IGNORE INTO studio_threads (game_id, slug, title, state, branch, turn, created_at, updated_at)
     VALUES (?, ?, 'Inbox', 'idle', '', 0, ?, ?)`,
  ).run(gameId, INBOX_SLUG, at, at);
  return getThreadRow(gameId, INBOX_SLUG)!;
}

/** Oldest first (a stable list); the inbox is wherever it was created. */
export function listThreadRows(gameId: string): ThreadRow[] {
  return (getStudioDb().prepare('SELECT * FROM studio_threads WHERE game_id = ? ORDER BY id').all(gameId) as DbRow[]).map(fromDb);
}

/** Open (unanswered) asks per decisions lane for a game; empty when the game keeps no decision folder. */
export function openAsksByLane(gameId: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!isGameId(gameId)) return out;
  const root = decisionsRootFor(gameId);
  if (!root) return out;
  try {
    const { asks } = readAsks(root);
    const answers = readAnswers(root);
    const answered = new Set(answers.ok ? answers.answers.map((a) => a.id) : []);
    for (const a of asks) if (!answered.has(a.id)) out.set(a.lane, (out.get(a.lane) ?? 0) + 1);
  } catch (e) {
    logger.warn('[studio] open asks unreadable', e);
  }
  return out;
}

/** True when the stored `running` row has no live turn in this process (the server lost it). */
export function isInterrupted(row: ThreadRow): boolean {
  if (row.state !== 'running' || isTurnLive(row.id)) return false;
  return !row.executionId || getExecution(row.executionId) === undefined;
}

/** True when the stored `preparing` row has no preparation in this process (a restart cut it short). */
const isPreparationLost = (row: ThreadRow): boolean => row.state === 'preparing' && !preparing.has(row.id);

/** The wire view: derives `interrupted` and a lost preparation, counts open asks (pass `asks` when mapping many rows of one game). */
export function toThreadView(row: ThreadRow, asks?: Map<string, number>): StudioThread {
  const interrupted = isInterrupted(row);
  const lost = isPreparationLost(row);
  const reason = interrupted ? 'The server lost this turn (it restarted while the turn ran). Send a message to continue.'
    : lost ? 'The server restarted while the workspace was being made. Create the thread again to retry, or close it.' : row.reason;
  return {
    gameId: row.gameId, slug: row.slug, title: row.title,
    state: interrupted ? 'interrupted' : lost ? 'failed' : row.state,
    ...(reason ? { reason } : {}),
    branch: row.branch,
    ...(row.worktree ? { worktree: row.worktree } : {}),
    ...(row.claudeSessionId ? { claudeSessionId: row.claudeSessionId } : {}),
    openAsks: (asks ?? openAsksByLane(row.gameId)).get(studioAskLane(row.slug)) ?? 0,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

interface MessageRow { id: number; role: string; text: string; at: string }

/** The newest `limit` messages (default 200), oldest first. */
export function readMessages(threadId: number, limit?: number): StudioMessage[] {
  const n = Math.max(1, Math.min(limit ?? 200, 2000));
  const rows = getStudioDb().prepare(
    'SELECT id, role, text, at FROM studio_messages WHERE thread_id = ? ORDER BY id DESC LIMIT ?',
  ).all(threadId, n) as MessageRow[];
  return rows.reverse().map((r) => ({ id: r.id, role: r.role as StudioMessage['role'], text: r.text, at: r.at }));
}

// ── Writes (each publishes its event) ─────────────────────────────────────────────────────────────────────

export function appendMessage(row: ThreadRow, role: StudioMessage['role'], text: string): StudioMessage {
  const at = nowIso();
  const info = getStudioDb().prepare('INSERT INTO studio_messages (thread_id, role, text, turn, at) VALUES (?, ?, ?, ?, ?)')
    .run(row.id, role, text, row.turn, at);
  const message: StudioMessage = { id: Number(info.lastInsertRowid), role, text, at };
  publishStudioEvent(row.gameId, row.slug, { type: 'message', message });
  return message;
}

/** Patch a thread row; `null` clears an optional column. Publishes the new `thread` view. */
export interface ThreadPatch {
  state?: ThreadRow['state'];
  reason?: string | null;
  worktree?: string | null;
  claudeSessionId?: string | null;
  executionId?: string | null;
  turn?: number;
}

const COLUMNS: Record<keyof ThreadPatch, string> = {
  state: 'state', reason: 'reason', worktree: 'worktree', claudeSessionId: 'claude_session_id', executionId: 'execution_id', turn: 'turn',
};

export function updateThread(id: number, patch: ThreadPatch): ThreadRow {
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of Object.keys(patch) as (keyof ThreadPatch)[]) {
    if (patch[k] === undefined) continue;
    sets.push(`${COLUMNS[k]} = ?`);
    vals.push(patch[k]);
  }
  sets.push('updated_at = ?');
  vals.push(nowIso());
  getStudioDb().prepare(`UPDATE studio_threads SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  const row = getThreadRowById(id);
  if (!row) throw new Error(`studio thread ${id} vanished during an update`);
  publishStudioEvent(row.gameId, row.slug, { type: 'thread', thread: toThreadView(row) });
  return row;
}

// ── Create / close ────────────────────────────────────────────────────────────────────────────────────────

export interface StoreRefusal { status: number; reason: string }

export interface StoreDeps {
  env?: Readonly<Record<string, string | undefined>>;
  git?: GitRun;
}

/** Validate a create request before anything is written. */
export function validateCreate(slug: unknown, title: unknown): Result<{ slug: string; title: string }, StoreRefusal> {
  if (typeof slug !== 'string' || !STUDIO_SLUG.test(slug)) {
    return err({ status: 400, reason: 'slug must be lowercase letters, digits and dashes, 2-40 characters, starting with a letter or digit' });
  }
  if (slug === INBOX_SLUG) return err({ status: 400, reason: 'the slug "inbox" is reserved for external sessions' });
  if (typeof title !== 'string' || !title.trim()) return err({ status: 400, reason: 'title is required' });
  if (title.trim().length > STUDIO_TITLE_MAX) return err({ status: 400, reason: `title is longer than ${STUDIO_TITLE_MAX} characters` });
  return ok({ slug, title: title.trim() });
}

/**
 * Insert `preparing` and start the worktree in the background. `prepared` settles with the final row (`idle` or
 * `failed`); the route does not wait for it.
 */
export function createThread(
  gameId: GameId, input: { slug: unknown; title: unknown }, deps: StoreDeps = {},
): Result<{ row: ThreadRow; prepared: Promise<ThreadRow> }, StoreRefusal> {
  const v = validateCreate(input.slug, input.title);
  if (!v.ok) return v;
  const { slug, title } = v.data;
  const paths = studioPathsFor(gameId, { env: deps.env });
  if (!paths.ok) return err({ status: 409, reason: paths.error });
  const existing = getThreadRow(gameId, slug);
  const lost = existing !== undefined && isPreparationLost(existing);
  if (existing && existing.state !== 'failed' && !lost) {
    return err({ status: 409, reason: `a thread named ${slug} already exists for ${gameId} (${existing.state})` });
  }
  const at = nowIso();
  const db = getStudioDb();
  let id: number;
  if (existing) {
    // A retry of a failed preparation: same row, fresh attempt.
    db.prepare(`UPDATE studio_threads SET title = ?, state = 'preparing', reason = NULL, worktree = NULL, updated_at = ? WHERE id = ?`)
      .run(title, at, existing.id);
    id = existing.id;
  } else {
    const info = db.prepare(
      `INSERT INTO studio_threads (game_id, slug, title, state, branch, turn, created_at, updated_at)
       VALUES (?, ?, ?, 'preparing', ?, 0, ?, ?)`,
    ).run(gameId, slug, title, studioBranch(slug), at, at);
    id = Number(info.lastInsertRowid);
  }
  preparing.add(id);
  const row = getThreadRowById(id)!;
  publishStudioEvent(gameId, slug, { type: 'thread', thread: toThreadView(row) });
  const prepared = runPreparation(row, paths.data, lost, deps.git).finally(() => preparing.delete(id));
  return ok({ row, prepared });
}

async function runPreparation(row: ThreadRow, paths: StudioPaths, leftovers: boolean, git?: GitRun): Promise<ThreadRow> {
  let r: Result<PreparedWorktree, string>;
  try {
    const cleared = leftovers ? await clearHalfMade(paths, row.slug, git) : ok(undefined);
    r = cleared.ok ? await prepareWorktree(paths, row.slug, git) : cleared;
  } catch (e) {
    r = err(e instanceof Error ? e.message : 'worktree preparation threw');
  }
  if (!r.ok) {
    const failed = updateThread(row.id, { state: 'failed', reason: r.error });
    appendMessage(failed, 'system', `Could not prepare the workspace: ${r.error}`);
    return failed;
  }
  const ready = updateThread(row.id, { state: 'idle', reason: null, worktree: r.data.worktree });
  const warn = r.data.warnings.length ? ` Warnings: ${r.data.warnings.join('; ')}.` : '';
  appendMessage(ready, 'system', `Workspace ready on ${r.data.branch}.${warn}`);
  return ready;
}

/** Close: remove the worktree (branch kept). Refused while a turn runs, while preparing, and for the inbox. */
export async function closeThread(gameId: GameId, slug: string, deps: StoreDeps = {}): Promise<Result<ThreadRow, StoreRefusal>> {
  const row = getThreadRow(gameId, slug);
  if (!row) return err({ status: 404, reason: `no thread ${slug} for ${gameId}` });
  if (slug === INBOX_SLUG) return err({ status: 409, reason: 'the inbox cannot be closed' });
  if (row.state === 'closed') return err({ status: 409, reason: 'the thread is already closed' });
  const lost = isPreparationLost(row);
  if (row.state === 'preparing' && !lost) return err({ status: 409, reason: 'the workspace is still being prepared' });
  if (isTurnLive(row.id)) return err({ status: 409, reason: 'a turn is running; stop it first' });
  const busy = threadBusy(row.id);
  if (busy) return err({ status: 409, reason: `the thread is busy (${busy})` });
  live.busy.set(row.id, 'closing');
  try {
    if (row.worktree) {
      const paths = studioPathsFor(gameId, { env: deps.env });
      if (!paths.ok) return err({ status: 409, reason: paths.error });
      const removed = await removeWorktree(paths.data, row.worktree, deps.git);
      if (!removed.ok) return err({ status: 409, reason: removed.error });
    }
    if (lost) {
      const paths = studioPathsFor(gameId, { env: deps.env });
      if (!paths.ok) return err({ status: 409, reason: paths.error });
      const cleared = await clearHalfMade(paths.data, slug, deps.git);
      if (!cleared.ok) return err({ status: 409, reason: cleared.error });
    }
    const closed = updateThread(row.id, { state: 'closed', reason: null, worktree: null, executionId: null });
    appendMessage(closed, 'system', lost
      ? 'Closed. The workspace was never finished; what was left of it was removed.'
      : `Closed. The workspace was removed; the work stays on branch ${row.branch}.`);
    return ok(closed);
  } finally {
    live.busy.delete(row.id);
  }
}
