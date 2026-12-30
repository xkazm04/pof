import type Database from 'better-sqlite3';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { addMissingColumns } from '@/lib/db-tables';
import { z } from 'zod';
import { RecordId } from '@/lib/game-status/recordShape';
import { logDamaged, storedJson } from '@/lib/game-status/damaged';
import { CanonEntrySchema, type CanonEntry } from '@/lib/series/canonShape';
import type { Stand } from '@/lib/series/carry';
import { SeriesSchema, type Series, type SeriesPart } from '@/lib/series/seriesShape';
import { Reason, StandInputSchema } from '@/lib/series/standShape';
import type { CanonProposal } from '@/lib/series/wire';

const ready = new WeakSet<Database.Database>();
const revisionFields = { id: RecordId, baseRevision: z.string() };
const ProposalSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...revisionFields, kind: z.literal('setCanon'), current: CanonEntrySchema.nullable(), proposed: CanonEntrySchema }),
  z.strictObject({ ...revisionFields, kind: z.literal('removeCanon'), current: CanonEntrySchema, proposed: z.strictObject({ id: RecordId, reason: Reason }) }),
  z.strictObject({ ...revisionFields, kind: z.literal('carry'), current: StandInputSchema.nullable(), proposed: StandInputSchema }),
  z.strictObject({ ...revisionFields, kind: z.literal('setSeries'), current: SeriesSchema, proposed: SeriesSchema }),
]);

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
      by TEXT NOT NULL, at TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (series_id, entry, game_id),
      FOREIGN KEY (series_id, entry) REFERENCES gs_canon(series_id, id)
    );
    CREATE TABLE IF NOT EXISTS gs_series_revisions (
      series_id TEXT NOT NULL REFERENCES gs_series(id), subject TEXT NOT NULL, revision INTEGER NOT NULL,
      PRIMARY KEY (series_id, subject)
    );
    CREATE TABLE IF NOT EXISTS gs_canon_proposals (
      series_id TEXT NOT NULL REFERENCES gs_series(id), id TEXT NOT NULL, game_id TEXT NOT NULL,
      fingerprint TEXT NOT NULL, body_json TEXT NOT NULL, decision TEXT CHECK (decision IN ('accepted', 'declined')),
      decided_at TEXT, decided_by TEXT,
      PRIMARY KEY (series_id, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS gs_canon_pending_proposal
      ON gs_canon_proposals (series_id, fingerprint) WHERE decision IS NULL;
  `);
  const hasConfirmation = () => db.prepare("SELECT 1 FROM pragma_table_info('gs_carry') WHERE name = 'confirmed'").get();
  if (!hasConfirmation()) {
    db.transaction(() => {
      if (hasConfirmation()) return;
      addMissingColumns(db, 'gs_carry', { confirmed: 'INTEGER NOT NULL DEFAULT 0' });
      // Preserve the effective stands on fixed canon at upgrade. Legacy rows have no owner flag.
      db.exec(`
        UPDATE gs_carry SET confirmed = 1
        WHERE CASE WHEN json_valid(body_json) THEN json_extract(body_json, '$.state') END = 'changed'
          AND EXISTS (
            SELECT 1 FROM gs_canon
            WHERE gs_canon.series_id = gs_carry.series_id AND gs_canon.id = gs_carry.entry
              AND removed_at IS NULL
              AND CASE WHEN json_valid(gs_canon.body_json) THEN json_extract(gs_canon.body_json, '$.weight') END = 'fixed'
          )
      `);
    }).immediate();
  }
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
  const select = 'SELECT entry, game_id, body_json, by, at, confirmed FROM gs_carry WHERE series_id = ?';
  const rows = (entries === undefined ? db.prepare(select).all(id)
    : db.prepare(`${select} AND entry IN (SELECT value FROM json_each(?))`).all(id, JSON.stringify(entries))) as
    { entry: string; game_id: string; body_json: string; by: string; at: string; confirmed: number }[];
  return rows.flatMap(({ entry, game_id: game, body_json, by, at, confirmed }) => {
    const body = storedJson(body_json);
    const parsed = body.ok && typeof body.value === 'object' && body.value !== null
      ? StandInputSchema.safeParse({ ...body.value, entry, game })
      : undefined;
    if (parsed?.success) return [{ ...parsed.data, by, at, ...(confirmed ? { confirmed: true } : {}) }];
    logDamaged(id, 'canon stand', `${game}/${entry}`, body_json);
    return [];
  });
}

export function proposalFromRow(series: string, id: string, bodyJson: string): CanonProposal | undefined {
  const body = storedJson(bodyJson);
  const parsed = body.ok ? ProposalSchema.safeParse(body.value) : undefined;
  if (parsed?.success && parsed.data.id === id) return parsed.data;
  logDamaged(series, 'canon proposal', id, bodyJson);
  return undefined;
}

export function listProposals(db: Database.Database, id: string): CanonProposal[] {
  ensureSeriesTables(db);
  const rows = db.prepare('SELECT id, body_json FROM gs_canon_proposals WHERE series_id = ? AND decision IS NULL ORDER BY rowid')
    .all(id) as { id: string; body_json: string }[];
  return rows.map((row) => proposalFromRow(id, row.id, row.body_json)).filter((proposal) => proposal !== undefined);
}
