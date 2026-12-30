import type Database from 'better-sqlite3';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { logDamaged, storedJson } from '@/lib/game-status/damaged';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import type { Stand } from '@/lib/series/carry';
import type { Series, SeriesPart } from '@/lib/series/seriesShape';
import { StandInputSchema } from '@/lib/series/standShape';

const ready = new WeakSet<Database.Database>();

export function ensureSeriesTables(db: Database.Database): void {
  if (ready.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS gs_series (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, about TEXT, by TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gs_series_parts (
      series_id TEXT NOT NULL REFERENCES gs_series(id), game_id TEXT NOT NULL UNIQUE,
      seq INTEGER NOT NULL, label TEXT NOT NULL, place TEXT NOT NULL CHECK (place IN ('main', 'side', 'other')),
      PRIMARY KEY (series_id, seq)
    );
    CREATE TABLE IF NOT EXISTS gs_canon (
      series_id TEXT NOT NULL REFERENCES gs_series(id), id TEXT NOT NULL, seq INTEGER NOT NULL,
      body_json TEXT NOT NULL, by TEXT NOT NULL, updated_at TEXT NOT NULL, removed_at TEXT, removed_why TEXT,
      PRIMARY KEY (series_id, id)
    );
    CREATE INDEX IF NOT EXISTS gs_canon_order ON gs_canon (series_id, seq);
    CREATE TABLE IF NOT EXISTS gs_carry (
      series_id TEXT NOT NULL, entry TEXT NOT NULL, game_id TEXT NOT NULL, body_json TEXT NOT NULL,
      by TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY (series_id, entry, game_id),
      FOREIGN KEY (series_id, entry) REFERENCES gs_canon(series_id, id)
    );
  `);
  if (!db.inTransaction) ready.add(db);
}

export function getSeriesDb(): Database.Database {
  const db = getStatusDb();
  ensureSeriesTables(db);
  return db;
}

interface SeriesRow { id: string; title: string; about: string | null }

function withParts(db: Database.Database, { id, title, about }: SeriesRow): Series {
  const parts = db.prepare('SELECT game_id AS game, label, place FROM gs_series_parts WHERE series_id = ? ORDER BY seq')
    .all(id) as SeriesPart[];
  return { id, title, ...(about === null ? {} : { about }), parts };
}

export function listSeries(db: Database.Database = getSeriesDb()): Series[] {
  ensureSeriesTables(db);
  return (db.prepare('SELECT id, title, about FROM gs_series ORDER BY title COLLATE NOCASE, id').all() as SeriesRow[])
    .map((row) => withParts(db, row));
}

export function getSeries(db: Database.Database, id: string): Series | undefined {
  ensureSeriesTables(db);
  const row = db.prepare('SELECT id, title, about FROM gs_series WHERE id = ?').get(id) as SeriesRow | undefined;
  return row && withParts(db, row);
}

export function seriesForGame(db: Database.Database, game: string): Series | undefined {
  ensureSeriesTables(db);
  const row = db.prepare('SELECT series_id FROM gs_series_parts WHERE game_id = ?').get(game) as { series_id: string } | undefined;
  return row && getSeries(db, row.series_id);
}

export interface CanonRowStored { id: string; seq: number; body_json: string; removed_at: string | null }

export function canonRows(db: Database.Database, id: string): CanonRowStored[] {
  ensureSeriesTables(db);
  return db.prepare('SELECT id, seq, body_json, removed_at FROM gs_canon WHERE series_id = ? ORDER BY seq').all(id) as CanonRowStored[];
}

export function canonFromRow(series: string, row: CanonRowStored): CanonEntry | undefined {
  const body = storedJson(row.body_json);
  const parsed = body.ok ? CanonEntrySchema.safeParse(body.value) : undefined;
  if (parsed?.success && parsed.data.id === row.id) return parsed.data;
  logDamaged(series, 'canon entry', row.id, row.body_json);
  return undefined;
}

export function listCanon(db: Database.Database, id: string, entryId?: string): CanonEntry[] {
  ensureSeriesTables(db);
  const rows = entryId === undefined
    ? db.prepare('SELECT id, seq, body_json, removed_at FROM gs_canon WHERE series_id = ? AND removed_at IS NULL ORDER BY seq').all(id)
    : db.prepare('SELECT id, seq, body_json, removed_at FROM gs_canon WHERE series_id = ? AND removed_at IS NULL AND id = ?').all(id, entryId);
  return (rows as CanonRowStored[]).flatMap((row) => {
    const entry = canonFromRow(id, row);
    return entry ? [entry] : [];
  });
}

export function listStands(db: Database.Database, id: string, entries?: readonly string[]): Stand[] {
  ensureSeriesTables(db);
  const select = 'SELECT entry, game_id, body_json, by, at FROM gs_carry WHERE series_id = ?';
  const rows = (entries === undefined ? db.prepare(select).all(id)
    : db.prepare(`${select} AND entry IN (SELECT value FROM json_each(?))`).all(id, JSON.stringify(entries))) as
    { entry: string; game_id: string; body_json: string; by: string; at: string }[];
  return rows.flatMap(({ entry, game_id: game, body_json, by, at }) => {
    const body = storedJson(body_json);
    const parsed = body.ok && typeof body.value === 'object' && body.value !== null
      ? StandInputSchema.safeParse({ ...body.value, entry, game })
      : undefined;
    if (parsed?.success) return [{ ...parsed.data, by, at }];
    logDamaged(id, 'canon stand', `${game}/${entry}`, body_json);
    return [];
  });
}
