import type Database from 'better-sqlite3';

const SAFE_SQL_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function assertSqlIdentifier(ident: string, kind: string): void {
  if (!SAFE_SQL_IDENT.test(ident)) {
    throw new Error(`Invalid SQL identifier for ${kind}: "${ident}"`);
  }
}

/**
 * Add the columns a table from an older version does not have yet (name → declaration). Another process
 * may be doing the same on this file, so the missing ones are looked up again under the write lock
 * before they are added. With nothing missing it takes no lock.
 */
export function addMissingColumns(db: Database.Database, table: string, columns: Record<string, string>): void {
  assertSqlIdentifier(table, 'table');
  const missing = () => {
    const have = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
    return Object.entries(columns).filter(([name]) => !have.has(name));
  };
  if (missing().length === 0) return;
  db.transaction(() => {
    for (const [name, declaration] of missing()) {
      assertSqlIdentifier(name, 'column');
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${declaration}`);
    }
  }).immediate();
}

/** The parsed cell when it is an array (`wantArray`) or a plain object, else null. */
export function readJsonCell(raw: unknown, wantArray: boolean): object | null {
  try {
    const value: unknown = JSON.parse(String(raw));
    return value !== null && typeof value === 'object' && Array.isArray(value) === wantArray ? value : null;
  } catch {
    return null;
  }
}
