/**
 * Server-only: the safe copy that is made before an upgrade changes tables that hold something. Every upgrade comes
 * through here: the one of `getDb()` and those of the parts that own their tables (`@/lib/db-tables`). It is made once
 * per connection, so all upgrades of one start share the copy from before the first of them.
 */
import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';
import type { Opener } from './check';
import { makeCopyNow } from './make';

const copied = new WeakSet<Database.Database>();

/** A copy that fails does not stop the upgrade: it says so in the log. */
export function copyBeforeChange(db: Database.Database, open: Opener): void {
  if (copied.has(db)) return;
  copied.add(db);
  let reader: Database.Database | null = null;
  try {
    // SQLite makes no copy from inside a transaction. A second connection can, and it sees the rows from before it.
    if (db.inTransaction) reader = open(db.name, { readonly: true, fileMustExist: true });
    const r = makeCopyNow(reader ?? db, { dbPath: db.name, reason: 'before-migration', open });
    if (!r.ok) logger.warn(`[db] before the schema upgrade: ${r.error}`);
  } catch (e) {
    logger.warn(`[db] before the schema upgrade: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    reader?.close();
  }
}
