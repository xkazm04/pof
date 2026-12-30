import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { isWellFormedGameId } from '@/lib/games/types';
import { CollectionId, RecordId, RECORD_LINKS_MAX, RECORDS_MAX, type RecordInput } from '@/lib/game-status/recordShape';
import { getGameRecord, listGameRecords, readCollection, setRecords, type GameRecord } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { storedJson } from '@/lib/game-status/damaged';
import { appendHistory, byOf, refuse, run, touchMeta, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';

export interface RecordAddress { collection: string; id: string }
export interface DriftRecord extends RecordAddress { game: string }
export interface RecordOrigin extends DriftRecord {
  at: string;
  files?: { game: string; path: string; what?: string }[];
  links?: (RecordAddress & { why?: string })[];
  as: 'same' | 'older' | 'changed';
  why?: string;
}

export type DriftField = 'name' | 'category' | 'tags' | 'summary' | 'data' | 'links';
export interface DriftChange {
  field: DriftField;
  before: unknown;
  source: unknown;
  local: unknown;
}
export interface RecordDrift extends DriftRecord {
  origin: RecordOrigin;
  /** Opaque source revision for settlement. */
  sourceAt?: string;
  changes: DriftChange[];
  missing?: true;
}
export interface SeriesDrift { drift: RecordDrift[] }
export interface SettleDriftInput extends RecordAddress {
  field: DriftField;
  sourceAt: string;
  action: 'take' | 'keep';
  why?: string;
  by?: string;
}
export interface TakeOverInput {
  from: { game: string; collection: string } & ({ ids: string[] } | { all: true });
  collection?: string;
  as?: RecordOrigin['as'];
  why?: string;
  by?: string;
}
export interface TakeOverResult {
  /** Requested collection, where new copies are placed. */
  collection: string;
  /** Actual addresses of all selected copies, including existing ones. */
  destinations: RecordAddress[];
  added: number;
  unchanged: number;
  omittedLinks: { id: string; link: RecordAddress & { why?: string } }[];
}

const FIELDS = ['name', 'category', 'tags', 'summary', 'data', 'links'] as const satisfies readonly DriftField[];
const reason = z.string().trim().min(1).max(400);
const TakeOverSchema = z.strictObject({
  from: z.strictObject({
    game: z.string().refine(isWellFormedGameId, 'must be a game id'),
    collection: CollectionId,
    ids: z.array(RecordId).min(1).max(RECORDS_MAX).optional(),
    all: z.literal(true).optional(),
  }).refine((from) => (from.ids === undefined) !== (from.all === undefined), 'give ids or all: true'),
  collection: CollectionId.optional(),
  as: z.enum(['same', 'older', 'changed']).default('same'),
  why: reason.optional(),
  by: z.string().optional(),
});
const SettleSchema = z.strictObject({
  collection: CollectionId, id: RecordId, field: z.enum(FIELDS),
  sourceAt: z.string().min(1).max(80),
  action: z.enum(['take', 'keep']), why: reason.optional(), by: z.string().optional(),
}).refine((x) => x.action !== 'keep' || x.why !== undefined, { path: ['why'], message: 'give a reason to keep the local value' });

type Fields = Partial<Pick<GameRecord, DriftField>>;
type Link = NonNullable<GameRecord['links']>[number];
type CopyRow = { collection: string; id: string; source_game: string; source_collection: string; source_id: string; baseline: string };

function ensureCarryOver(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS gs_record_origins (
    game_id TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
    source_game TEXT NOT NULL, source_collection TEXT NOT NULL, source_id TEXT NOT NULL,
    baseline TEXT NOT NULL,
    PRIMARY KEY (game_id, collection, id)
  );
  CREATE INDEX IF NOT EXISTS gs_record_origins_source
    ON gs_record_origins (game_id, source_game, source_collection, source_id);`);
}

const address = (collection: string, id: string) => collection + '/' + id;

function liveCopies(db: Database.Database, game: string, sourceGame?: string): CopyRow[] {
  return db.prepare(`SELECT o.collection, o.id, o.source_game, o.source_collection, o.source_id, o.baseline
    FROM gs_record_origins o JOIN gs_records r
      ON r.game_id = o.game_id AND r.collection = o.collection AND r.id = o.id
    WHERE o.game_id = ? AND r.removed_at IS NULL
      AND json_extract(CASE WHEN json_valid(r.body_json) THEN r.body_json ELSE '{}' END, '$.origin.game') = o.source_game
      AND json_extract(CASE WHEN json_valid(r.body_json) THEN r.body_json ELSE '{}' END, '$.origin.collection') = o.source_collection
      AND json_extract(CASE WHEN json_valid(r.body_json) THEN r.body_json ELSE '{}' END, '$.origin.id') = o.source_id
      ${sourceGame === undefined ? '' : 'AND o.source_game = ?'}
    ORDER BY o.collection, o.id`).all(...(sourceGame === undefined ? [game] : [game, sourceGame])) as CopyRow[];
}

function copyTargets(rows: readonly CopyRow[]) {
  return new Map(rows.map((r) => [address(r.source_collection, r.source_id), { collection: r.collection, id: r.id }]));
}

function translateLinks(links: readonly Link[] | undefined, targets: ReadonlyMap<string, RecordAddress>) {
  const local: Link[] = [], omitted: Link[] = [];
  for (const link of links ?? []) {
    const target = targets.get(address(link.collection, link.id));
    if (target) local.push({ ...link, ...target });
    else omitted.push(link);
  }
  return { local, omitted };
}

function snapshot(record: GameRecord): Fields {
  const { name, category, tags, summary, data, links } = record;
  return { name, category, tags, summary, data, links };
}

function saveRecords(game: string, db: Database.Database, at: string, body: unknown, opts: WriteOpts, origins: ReadonlyMap<string, RecordOrigin>) {
  const result = setRecords(game, body, { ...opts, db, now: new Date(at), origins });
  if (!result.ok) refuse(result.error, result.status);
  return result.data;
}

function backfillLinks(game: string, db: Database.Database, at: string, by: string, opts: WriteOpts,
  copies: readonly CopyRow[], targets: ReadonlyMap<string, RecordAddress>) {
  let updated = 0;
  for (const { collection, id } of copies) {
    const record = getGameRecord(db, game, collection, id);
    if (record?.unreadable || !record?.origin?.links?.length) continue;
    const origin = { ...record.origin };
    const links = [...(record.links ?? [])];
    const remaining = record.origin.links.filter((link) => {
      const target = targets.get(address(link.collection, link.id));
      if (!target) return true;
      if (links.some((local) => local.collection === target.collection && local.id === target.id)) return false;
      if (links.length >= RECORD_LINKS_MAX) return true;
      links.push({ ...link, ...target });
      return false;
    });
    if (remaining.length === record.origin.links.length) continue;
    if (remaining.length) origin.links = remaining;
    else delete origin.links;
    updated += saveRecords(game, db, at, {
      collection, by, reason: 'Restored links to carried-over records', records: [{ id, links }],
    }, opts, new Map([[id, origin]])).updated;
  }
  return updated;
}

export function takeOver(game: string, input: unknown, opts: WriteOpts = {}): WriteResult<TakeOverResult> {
  const parsed = TakeOverSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: z.prettifyError(parsed.error) };
  const { from, collection = from.collection, as, why } = parsed.data;
  if (game === from.game) return { ok: false, status: 400, error: 'Take records over from another game' };
  return run(game, opts, (db, at) => {
    const by = byOf(parsed.data.by);
    const source = readCollection(db, from.game, from.collection) ?? refuse('The source collection is missing', 404);
    const destination = readCollection(db, game, collection);
    if (source.partsUnreadable || destination?.partsUnreadable) refuse('Repair the unreadable collection parts before taking records over', 409);
    ensureCarryOver(db);
    const selected = from.ids
      ? [...new Set(from.ids)].map((id) => getGameRecord(db, from.game, from.collection, id) ?? refuse(`Source record "${id}" is missing`, 404))
      : listGameRecords(db, from.game, from.collection);
    const copies = liveCopies(db, game, from.game);
    const targets = copyTargets(copies);
    const pending = selected.filter((r) => !targets.has(address(from.collection, r.id)));
    const destinations = selected.map(({ id }) => targets.get(address(from.collection, id)) ?? { collection, id });
    const value: TakeOverResult = { collection, destinations, added: 0, unchanged: selected.length - pending.length, omittedLinks: [] };
    if (!pending.length) return { value, changed: backfillLinks(game, db, at, by, opts, copies, targets) > 0 };
    const parts = destination?.parts ?? source.parts;
    const unmatched = source.parts.find(({ id }) => !parts.some((part) => part.id === id));
    if (unmatched) refuse(`Destination collection has no "${unmatched.label}" part. Choose a new collection or declare that part first.`, 409);
    for (const record of pending) {
      if (record.unreadable) refuse(`Source record "${record.id}" is unreadable`, 409);
      if (getGameRecord(db, game, collection, record.id)) refuse(`"${collection}/${record.id}" already exists in this game`, 409);
      targets.set(address(from.collection, record.id), { collection, id: record.id });
    }
    const origins = new Map<string, RecordOrigin>();
    const asset = db.prepare('SELECT path FROM gs_assets WHERE game_id = ? AND id = ?');
    const records: RecordInput[] = pending.map((r) => {
      const { links, ...fields } = snapshot(r);
      const translated = translateLinks(links, targets);
      value.omittedLinks.push(...translated.omitted.map((link) => ({ id: r.id, link })));
      const files = (r.files ?? []).map((file) => ({ ...file, game: from.game }));
      const imagePath = r.image && ('path' in r.image ? r.image.path
        : (asset.get(from.game, r.image.asset) as { path: string | null } | undefined)?.path);
      if (imagePath && !files.some((file) => file.path === imagePath)) {
        files.push({ game: from.game, path: imagePath, what: 'Record image' });
      }
      for (const file of r.origin?.files ?? []) {
        if (!files.some((own) => own.game === file.game && own.path === file.path)) files.push(file);
      }
      origins.set(r.id, {
        game: from.game, collection: from.collection, id: r.id, at, as,
        ...(why ? { why } : {}), ...(files.length ? { files } : {}),
        ...(translated.omitted.length ? { links: translated.omitted } : {}),
      });
      const old = `${from.game}/${from.collection}/${r.id}`;
      return {
        ...fields, id: r.id, links: translated.local,
        ...(parts.length ? { parts: Object.fromEntries(parts.map(({ id }) => {
          const part = r.parts?.[id];
          const proof = part?.proof ? ` Proof in ${from.game}: ${part.proof}` : '';
          const note = source.parts.some((p) => p.id === id)
            ? `Source: ${old}, ${id} (${part?.state ?? 'not reported'}).${proof}` : undefined;
          return [id, { state: 'todo', note }];
        })) } : { state: 'todo' }),
      };
    });
    const save = db.prepare(`INSERT INTO gs_record_origins VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(game_id, collection, id) DO UPDATE SET source_game = excluded.source_game,
        source_collection = excluded.source_collection, source_id = excluded.source_id, baseline = excluded.baseline`);
    for (const r of pending) save.run(game, collection, r.id, from.game, from.collection, r.id, JSON.stringify(snapshot(r)));
    const declaration = destination ? {} : { label: source.label, one: source.one, group: source.group, about: source.about };
    for (let offset = 0; offset < records.length; offset += RECORDS_MAX) {
      value.added += saveRecords(game, db, at, {
        ...declaration, collection, by, reason: why ?? `Taken over from ${from.game}/${from.collection}`,
        ...(destination ? {} : { parts: parts.map(({ label, about }) => ({ label, about })) }),
        records: records.slice(offset, offset + RECORDS_MAX),
      }, opts, origins).added;
    }
    backfillLinks(game, db, at, by, opts, copies, targets);
    return { value, changed: true };
  }, true);
}

function inspectDrift(db: Database.Database, game: string, row: CopyRow, baseline: Fields, local: GameRecord): RecordDrift {
  const origin = local.origin!;
  const source = getGameRecord(db, row.source_game, row.source_collection, row.source_id);
  const target = { game, collection: row.collection, id: row.id, origin };
  if (!source || source.unreadable) return { ...target, changes: [], missing: true };
  const { revision } = db.prepare(`SELECT coalesce(max(revision), 0) AS revision FROM gs_record_history
    WHERE game_id = ? AND collection = ? AND id = ?`)
    .get(row.source_game, row.source_collection, row.source_id) as { revision: number };
  return {
    ...target, sourceAt: source.updatedAt + '#' + revision,
    changes: FIELDS.filter((field) => !isDeepStrictEqual(baseline[field], source[field])).map((field) => ({
      field, before: baseline[field] ?? null, source: source[field] ?? null, local: local[field] ?? null,
    })),
  };
}

function baselineOf(row: CopyRow): Fields | undefined {
  const b = storedJson(row.baseline);
  return b.ok && b.value && typeof b.value === 'object' && !Array.isArray(b.value) ? b.value as Fields : undefined;
}

export function driftOf(games: readonly string[], db = getStatusDb()): SeriesDrift {
  ensureCarryOver(db);
  return db.transaction(() => ({
    drift: games.flatMap((game) => liveCopies(db, game).flatMap((row) => {
      const baseline = baselineOf(row);
      const local = getGameRecord(db, game, row.collection, row.id);
      if (!baseline || !local?.origin) return [];
      const drift = inspectDrift(db, game, row, baseline, local);
      return drift.missing || drift.changes.length ? [drift] : [];
    })),
  }))();
}

export function settleDrift(game: string, input: unknown, opts: WriteOpts = {}): WriteResult<{ drift: RecordDrift }> {
  const parsed = SettleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: z.prettifyError(parsed.error) };
  const { collection, id, action, field, sourceAt, why } = parsed.data;
  return run(game, opts, (db, at) => {
    const by = byOf(parsed.data.by);
    ensureCarryOver(db);
    const row = db.prepare('SELECT * FROM gs_record_origins WHERE game_id = ? AND collection = ? AND id = ?').get(game, collection, id) as CopyRow | undefined;
    const local = getGameRecord(db, game, collection, id);
    if (!row || !local?.origin || local.origin.game !== row.source_game || local.origin.collection !== row.source_collection
      || local.origin.id !== row.source_id) return refuse('No carried-over record at that address', 404);
    const baseline = baselineOf(row) ?? refuse('The drift baseline is unreadable', 409);
    const drift = inspectDrift(db, game, row, baseline, local);
    if (drift.missing || drift.sourceAt !== sourceAt) refuse('The source changed or is unavailable. Read the drift again.', 409);
    const change = drift.changes.find((item) => item.field === field);
    if (!change) return { value: { drift }, changed: false };
    const source = getGameRecord(db, row.source_game, row.source_collection, row.source_id)!;
    const settled = { ...baseline, [field]: source[field] };
    const note = action === 'keep' ? `Kept ${field}: ${why}` : `Took source ${field}${why ? ': ' + why : ''}`;
    let updated = false;
    if (action === 'take') {
      const record: RecordInput = { id, [field]: source[field] ?? null };
      const origin = { ...local.origin };
      if (field === 'links') {
        const translated = translateLinks(source.links, copyTargets(liveCopies(db, game, row.source_game)));
        record.links = translated.local;
        if (translated.omitted.length) origin.links = translated.omitted;
        else delete origin.links;
      }
      const result = saveRecords(game, db, at, { collection, by, reason: note.slice(0, 400), records: [record] }, opts, new Map([[id, origin]]));
      updated = result.updated > 0;
    }
    db.prepare('UPDATE gs_record_origins SET baseline = ? WHERE game_id = ? AND collection = ? AND id = ?')
      .run(JSON.stringify(settled), game, collection, id);
    if (!updated) {
      touchMeta(db, game, at);
      appendHistory(db, game, at, { who: by, kind: 'records-set', what: `${collection}/${id}: ${note}` });
    }
    return { value: { drift: inspectDrift(db, game, row, settled, getGameRecord(db, game, collection, id)!) }, changed: true };
  }, true);
}
