/** Fixture for the safe-copy suites (not a test file): a database in a temp folder, and real damage to it. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { copiesDir, listCopies } from '@/lib/copies/folder';

export function makeDb(rows = 400): string {
  const file = path.join(makeTempDir('pof-copies-'), 'pof.db');
  write(file, 'kept', rows);
  return file;
}

/** Add rows through a connection that is closed again. */
export function write(file: string, word: string, rows = 1): void {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS answers (id INTEGER PRIMARY KEY, word TEXT, pad TEXT)');
  const add = db.prepare('INSERT INTO answers (word, pad) VALUES (?, ?)');
  db.transaction(() => { for (let i = 0; i < rows; i++) add.run(word, 'x'.repeat(200)); })();
  db.close();
}

export function words(file: string): Record<string, number> {
  const db = new Database(file, { readonly: true });
  try {
    const all = db.prepare('SELECT word, COUNT(*) AS c FROM answers GROUP BY word').all() as { word: string; c: number }[];
    return Object.fromEntries(all.map((r) => [r.word, r.c]));
  } finally {
    db.close();
  }
}

/** Overwrite everything after the first page: the file still opens and SQLite finds it broken. */
export function corruptPages(file: string): void {
  const bytes = fs.readFileSync(file);
  bytes.fill(0x5a, 4096);
  fs.writeFileSync(file, bytes);
}

/** Overwrite the header: SQLite says this is not a database. */
export function corruptHeader(file: string): void {
  const bytes = fs.readFileSync(file);
  bytes.fill(0x5a, 0, 4096);
  fs.writeFileSync(file, bytes);
}

/** Every file of the copies folder with its bytes, to show that nothing changed. */
export function folderBytes(file: string): Record<string, string> {
  const dir = copiesDir(file);
  return Object.fromEntries(listCopies(file).map((c) => [c.name, fs.readFileSync(path.join(dir, c.name)).toString('base64')]));
}
