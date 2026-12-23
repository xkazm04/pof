/**
 * Server-only: tells the open page that the game's voice facts changed (`publishStatusChanged`). Every write of the
 * voice stores calls it after it committed; inside a transaction it stays quiet, and the outer write announces.
 */
import type Database from 'better-sqlite3';
import { publishStatusChanged } from '@/lib/game-status/events';

export function announceVoice(db: Database.Database, gameId: string, at = Date.now()): void {
  if (!db.inTransaction) publishStatusChanged(gameId, new Date(at).toISOString());
}
