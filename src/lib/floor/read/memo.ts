/**
 * Server-only: the read routes' memo. One store per route module (`createFloorMemo()` at module level, so editing any
 * builder drops it with the module). A built answer is kept as its serialized text and reused while the game resolves
 * to the same definition and folder, nothing it read in the database was written, no owner click is due to expire (`buildSnapshot`
 * settles those) and every file and probe the build consulted reads the same (`./deps`). The read instant is
 * stamped afresh on every reuse, and what else moves with time ("today", the last seven days) ends with the hour.
 */
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { unchanged, type Deps } from './deps';
import { hasTable } from './game';

/** A body as sent, with the instant it carries (replaced on reuse) and a tag that ignores that instant. */
export interface Answer { text: string; at: string; tag: string }
interface Kept { key: string; answer: Answer; deps: Deps }

export interface FloorMemo { get(name: string, key: string): Answer | undefined; set(name: string, key: string, answer: Answer, deps: Deps): void }

/** Most text one route keeps; the least recently used answers go first. */
const MAX_CHARS = 48_000_000;

/** The weak validator of a body: its content without the read instant. */
export function tagOf(text: string, at: string): string {
  return `W/"${createHash('sha1').update(text.replaceAll(at, '')).digest('base64url')}"`;
}

export function createFloorMemo(maxChars = MAX_CHARS): FloorMemo {
  const kept = new Map<string, Kept>();
  let chars = 0;
  const drop = (name: string) => { const k = kept.get(name); if (k) { chars -= k.answer.text.length; kept.delete(name); } };
  return {
    get(name, key) {
      const k = kept.get(name);
      if (!k) return undefined;
      if (k.key !== key || !unchanged(k.deps)) { drop(name); return undefined; }
      kept.delete(name);
      kept.set(name, k);
      return k.answer;
    },
    set(name, key, answer, deps) {
      drop(name);
      if (answer.text.length > maxChars) return;
      kept.set(name, { key, answer, deps });
      chars += answer.text.length;
      for (const n of [...kept.keys()]) { if (chars <= maxChars) break; if (n !== name) drop(n); }
    },
  };
}

/** True when an owner click of the game is past its expiry and still pending: the next build settles it. */
export function inboxDue(db: Database.Database, gameId: string, now: Date): boolean {
  if (!hasTable(db, 'gs_inbox')) return false;
  return db.prepare("SELECT 1 FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND expires_at <= ? LIMIT 1").get(gameId, now.toISOString()) !== undefined;
}
