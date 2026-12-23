import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';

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

/**
 * One JSON column of one row, without letting it cost the list it is in. A cell that is not JSON,
 * or is JSON of another kind than `fallback` (an array where an object belongs, `null`), reads as
 * `fallback` and is logged with `where` (table and row). An empty cell is not damage: no log line.
 */
export function parseJsonColumn<T extends object>(raw: unknown, fallback: T, where: string): T {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const value = readJsonCell(raw, Array.isArray(fallback));
  if (value) return value as T;
  logger.error(`[db] ${where} can not be read; it is shown empty`);
  return fallback;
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

/**
 * Generic dynamic SQL UPDATE builder.
 *
 * Iterates `allowedFields`, checks each key on `payload` for `!== undefined`,
 * and builds parameterized SET clauses. Fields listed in `jsonFields` are
 * JSON-stringified before being added as values. Always appends
 * `updated_at = datetime('now')`.
 *
 * Returns `null` when no fields in the payload are set (nothing to update).
 */
export function buildUpdateQuery<T>(
  tableName: string,
  id: number,
  payload: T,
  allowedFields: { key: keyof T & string; column: string }[],
  jsonFields?: Set<keyof T & string>,
): { sql: string; values: unknown[] } | null {
  assertSqlIdentifier(tableName, 'tableName');
  const setClauses: string[] = [];
  const values: unknown[] = [];

  for (const { key, column } of allowedFields) {
    assertSqlIdentifier(column, 'column');
    if ((payload as Record<string, unknown>)[key] !== undefined) {
      setClauses.push(`${column} = ?`);
      const val = (payload as Record<string, unknown>)[key];
      values.push(jsonFields?.has(key) ? JSON.stringify(val) : val);
    }
  }

  if (setClauses.length === 0) return null;

  setClauses.push("updated_at = datetime('now')");
  values.push(id);

  return {
    sql: `UPDATE ${tableName} SET ${setClauses.join(', ')} WHERE id = ?`,
    values,
  };
}
