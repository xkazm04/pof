/**
 * Server-only: Studio threads and their transcript (tables `studio_threads`, `studio_messages` in studioDb.ts).
 * Spark game-cockpit Phase B. CONTRACT STUB committed by the Director before the fan-out: the signatures are final,
 * WP-B1b (thread runner) implements the bodies; WP-B1a (board) only CALLS `getThreadRow` / `ensureInboxThread`.
 */
import type { StudioMessage, StudioThread, StudioThreadState } from '@/lib/studio/studioTypes';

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

const notBuilt = (fn: string): never => { throw new Error(`studio threadStore.${fn}: not built yet (WP-B1b)`); };

export function getThreadRow(gameId: string, slug: string): ThreadRow | undefined {
  void gameId; void slug;
  return notBuilt('getThreadRow');
}

/** The game's `inbox` thread (external sessions that name no thread), created on first use. No worktree. */
export function ensureInboxThread(gameId: string): ThreadRow {
  void gameId;
  return notBuilt('ensureInboxThread');
}

export function listThreadRows(gameId: string): ThreadRow[] {
  void gameId;
  return notBuilt('listThreadRows');
}

/** The wire view: derives `interrupted`, counts open asks. */
export function toThreadView(row: ThreadRow): StudioThread {
  void row;
  return notBuilt('toThreadView');
}

export function readMessages(threadId: number, limit?: number): StudioMessage[] {
  void threadId; void limit;
  return notBuilt('readMessages');
}
