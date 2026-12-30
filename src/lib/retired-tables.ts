/**
 * Server-only: the tables of features that were removed on 2026-12-23. Nothing reads or writes them. Their rows are
 * saved in one SQLite file, `<dir of the database>/archive/removed-tables-<time>.db`, which is checked before a single
 * table is dropped (the owner's decision of 2026-12-25). Runs once for each database, inside the upgrade of `getDb()`.
 */
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { sealCopy, type Opener } from '@/lib/copies/check';
import { MARKER } from '@/lib/copies/folder';
import { err, ok, type Result } from '@/types/result';

export const RETIRED_TABLES = [
  'settings', 'feature_matrix', 'review_snapshots', 'eval_findings', 'module_scans', 'build_history', 'recent_projects',
  'checklist_metadata', 'milestone_deadlines', 'project_progress', 'session_log', 'request_log', 'session_analytics',
  'telemetry_snapshots', 'genre_suggestions', 'gdd_gap_resolutions',
] as const;

interface Table { name: string; sql: string; rows: number }

const count = (db: Database.Database, table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;

/** The archive folder with its marker, a keeper: the storage sweep never clears it. */
function archiveDir(dbPath: string): string {
  const dir = path.join(path.dirname(path.resolve(dbPath)), 'archive');
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, MARKER);
  if (!fs.existsSync(marker)) {
    const body = { schema: 1, owner: 'poof', purpose: 'rows of tables Poof no longer has', ttlDays: null, createdAt: new Date().toISOString(), createdBy: 'src/lib/retired-tables.ts' };
    fs.writeFileSync(marker, `${JSON.stringify(body, null, 2)}\n`);
  }
  return dir;
}

/** Copy the tables, whole, into a new file at `file`. Throws when one row is missing or the file fails its check. */
function save(conn: Database.Database, tables: readonly Table[], file: string, open: Opener): void {
  const out = open(file);
  try {
    out.transaction(() => {
      for (const t of tables) {
        out.exec(t.sql);
        const columns = (conn.prepare(`PRAGMA table_info("${t.name}")`).all() as { name: string }[]).map((c) => `"${c.name.replaceAll('"', '""')}"`);
        const insert = out.prepare(`INSERT INTO "${t.name}" (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`);
        // Whole numbers of any size and raw bytes arrive as they are.
        for (const row of conn.prepare(`SELECT ${columns.join(', ')} FROM "${t.name}"`).raw().safeIntegers().iterate()) insert.run(...(row as unknown[]));
        const saved = count(out, t.name);
        if (saved !== t.rows) throw new Error(`${saved} of ${t.rows} rows of ${t.name} were saved`);
      }
    }).immediate();
  } finally {
    out.close();
  }
  const { rows } = sealCopy(file, open);
  const expected = tables.reduce((n, t) => n + t.rows, 0);
  if (rows !== expected) throw new Error(`the archive holds ${rows} of ${expected} rows`);
}

/**
 * Save what the retired tables hold, then drop them. Call it inside the upgrade's transaction, which holds the write
 * lock. When the rows can not be saved nothing is dropped, and the reason comes back. Without rows no file is made.
 */
export function retireTables(
  conn: Database.Database,
  { dbPath, open, now = () => new Date() }: { dbPath: string; open: Opener; now?: () => Date },
): Result<{ dropped: string[]; rows: number; file: string | null }, string> {
  let temp: string | null = null;
  try {
    const find = conn.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name = ?");
    const present = RETIRED_TABLES.flatMap((name): Table[] => {
      const t = find.get(name) as { name: string; sql: string } | undefined;
      return t ? [{ ...t, rows: count(conn, name) }] : [];
    });
    const held = present.filter((t) => t.rows > 0);
    let file: string | null = null;
    if (held.length) {
      const name = `removed-tables-${now().toISOString().replace(/[-:.]/g, '')}.db`;
      const dir = archiveDir(dbPath);
      temp = path.join(dir, `.tmp-${process.pid}-${name}`);
      save(conn, held, temp, open);
      file = path.join(dir, name);
      if (fs.existsSync(file)) throw new Error(`${file} is already there`);
      fs.renameSync(temp, file);
    }
    conn.transaction(() => { for (const t of present) conn.exec(`DROP TABLE "${t.name}"`); }).immediate();
    return ok({ dropped: present.map((t) => t.name), rows: held.reduce((n, t) => n + t.rows, 0), file });
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  } finally {
    // Only this run's own unfinished file.
    if (temp) for (const suffix of ['', '-journal']) fs.rmSync(`${temp}${suffix}`, { force: true });
  }
}
