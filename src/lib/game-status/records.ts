/**
 * Server-only: a game's own records, in the collections the game names (`./recordShape.ts`). The agent writes them
 * through `POST .../status/write`; the plan draws a room for each collection and a page for each record.
 *
 *  - `setRecords`: declares a collection (name, group, parts) and adds or updates records in it, in one transaction.
 *    A field left out stays, `null` clears it, a part that is named replaces that part (data it leaves out stays).
 *    Writing the same again changes nothing and leaves no history, unless a proof is another file by now: that is a
 *    new report.
 *  - `changeRecords`: applies field edits to the current record in one transaction, with one revision per change.
 *  - `removeRecords`: takes records out, with the reason. They are marked, not erased: a wrong removal is undone by
 *    clearing `removed_at`, and writing the id again starts a new record.
 *
 * Files are looked for in the game's folder and in Poof's own area, never copied; the answer names the ones found in
 * neither, because a path that leads nowhere shows nothing. Only the proof of a part reported done is read: its print is
 * kept with the part, so a proof written again later no longer shows it (`./proof`).
 */
import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { runParse } from '@pof-std/contracts';
import { replaceRecordText } from '@/lib/game-status/recordSearch';
import { logDamaged, storedJson } from './damaged';
import { placesOf, resolveGameFile, type PlacesDeps } from '@/lib/floor/read/places';
import { catalogDecl, catalogLabel } from '@/lib/records/vocabulary';
import { fileReader, partProof } from './proof';
import { stampProofs } from './stamps';
import type { CollectionRow, RecordRow } from './statusDb';
import {
  CollectionId, RECORD_CHARS_MAX, RECORDS_MAX, RecordId, RecordInputSchema, RecordLinkSchema, RecordsMark, SetRecordsSchema, TAKEN_ROOMS, partId,
  type CollectionPart, type ProofPrint, type RecordBody, type RecordInput, type StoredPart,
} from './recordShape';
import { appendHistory, byOf, issuesText, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';

export interface Collection {
  id: string; label: string; one?: string; group: string; about?: string; parts: CollectionPart[]; by: string; updatedAt: string;
  /** The stored list of parts can not be read; `parts` is empty because of that, not because none were named. */
  partsUnreadable?: true;
}
/** `unreadable`: the stored body can not be read. The record is still listed and counted, with its id and name only. */
export interface GameRecord extends RecordBody { id: string; name: string; by: string; createdAt: string; updatedAt: string; unreadable?: true }

/* ------------------------------------------------------------ reading */

const Parts = z.array(z.looseObject({ id: z.string().min(1), label: z.string() }));
/** The shape readers rely on; anything else in a body is kept as it is. */
const Body = z.looseObject({
  tags: z.array(z.string()).optional(),
  category: z.string().optional(),
  summary: z.string().optional(),
  source: z.string().optional(),
  files: z.array(z.looseObject({ path: z.string() })).optional(),
  links: z.array(z.looseObject({ collection: z.string(), id: z.string(), why: z.string().optional() })).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  parts: z.record(z.string(), z.looseObject({ state: z.string(), by: z.string(), at: z.string(), note: z.string().optional() })).optional(),
});

function collectionOf(r: CollectionRow): Collection {
  const json = storedJson(r.parts_json), parts = json.ok ? Parts.safeParse(json.value ?? []) : undefined;
  if (!parts?.success) logDamaged(r.game_id, 'list of parts of the collection', r.id, r.parts_json);
  return {
    id: r.id, label: r.label, ...(r.one ? { one: r.one } : {}), group: r.plan_group, ...(r.about ? { about: r.about } : {}),
    parts: parts?.success ? parts.data as CollectionPart[] : [], by: r.by, updatedAt: r.updated_at,
    ...(parts?.success ? {} : { partsUnreadable: true as const }),
  };
}

/** The collections of a game that hold at least one record, in the order they were first written, with their counts. */
export function listCollections(db: Database.Database, gameId: string): (Collection & { count: number })[] {
  // Two plain reads: a kept page then stands on this game's rows, and not on every game's (`@/lib/db-changes`).
  const counts = new Map(db.prepare('SELECT collection, count(*) FROM gs_records WHERE game_id = ? AND removed_at IS NULL GROUP BY collection').raw().all(gameId) as [string, number][]);
  const rows = db.prepare('SELECT * FROM gs_collections WHERE game_id = ? ORDER BY created_at, id').all(gameId) as CollectionRow[];
  return rows.filter((r) => counts.has(r.id)).map((r) => ({ ...collectionOf(r), count: counts.get(r.id) ?? 0 }));
}

export function recordOf(r: RecordRow): GameRecord {
  const about = { id: r.id, name: r.name || r.id, by: r.by, createdAt: r.created_at, updatedAt: r.updated_at };
  const json = storedJson(r.body_json), body = json.ok ? Body.safeParse(json.value) : undefined;
  if (body?.success) return { ...(json.ok ? json.value as RecordBody : {}), ...about };
  logDamaged(r.game_id, `record of "${r.collection}"`, r.id, r.body_json);
  return { ...about, unreadable: true };
}

/** A collection's records in the order they were written, the damaged ones among them (`unreadable`). */
export function listGameRecords(db: Database.Database, gameId: string, collection: string): GameRecord[] {
  const rows = db.prepare('SELECT * FROM gs_records WHERE game_id = ? AND collection = ? AND removed_at IS NULL ORDER BY seq').all(gameId, collection) as RecordRow[];
  return rows.map(recordOf);
}

export function getGameRecord(db: Database.Database, gameId: string, collection: string, id: string): GameRecord | undefined {
  const row = db.prepare('SELECT * FROM gs_records WHERE game_id = ? AND collection = ? AND id = ? AND removed_at IS NULL').get(gameId, collection, id) as RecordRow | undefined;
  return row && recordOf(row);
}

/* ------------------------------------------------------------ setRecords */

export interface RecordsWriteOpts extends WriteOpts {
  /** Provenance supplied by the carry-over store, never by the record write body. */
  origins?: ReadonlyMap<string, NonNullable<RecordBody['origin']>>;
  /** Tests: the folders to look for files in. Default: the game's folder and Poof's own area for it. */
  places?: PlacesDeps;
}

export interface SetRecordsResult {
  collection: string;
  asOf: number;
  changedBefore?: { id: string; name: string; who: string; at: string }[];
  added: number; updated: number; unchanged: number;
  /** Records in the collection now. */
  total: number;
  /** Paths the records name that are in neither folder (the first 20). */
  notFound?: string[];
  /** Links of this call that lead to no record with a page, as `collection/id` (the first 20). They are stored.
   *  Added by `@/lib/floor/read/recordsAnswer`, which knows the pages. */
  linksNotFound?: string[];
  /** Parts reported done by this call that are not proven, and what each is missing. */
  notProven?: string;
}

const NOT_PROVEN_SHOWN = 12;

/** What the answer says about the parts this call reported done with no file Poof can read. */
function notProvenWords(gaps: readonly string[]): string {
  const more = gaps.length - NOT_PROVEN_SHOWN;
  return `Recorded, but not proven yet: ${gaps.slice(0, NOT_PROVEN_SHOWN).join('; ')}${more > 0 ? ` (and ${more} more)` : ''}.`
    + ' Name a file in the game\'s folder or Poof\'s in that part\'s proof.';
}

const ISSUES_SHOWN = 12;

export function readCollection(db: Database.Database, gameId: string, id: string): Collection | undefined {
  const row = db.prepare('SELECT * FROM gs_collections WHERE game_id = ? AND id = ?').get(gameId, id) as CollectionRow | undefined;
  return row && collectionOf(row);
}

type Declared = Pick<z.infer<typeof SetRecordsSchema>, 'label' | 'one' | 'group' | 'about' | 'parts'>;

/** The collection as this write leaves it: what is given, else what is stored, else what Poof calls such a room. */
function declared(id: string, old: Collection | undefined, x: Declared): Omit<Collection, 'by' | 'updatedAt'> {
  const known = catalogDecl(id);
  const label = x.label ?? old?.label ?? (known ? catalogLabel(id) : refuse(`label is required the first time "${id}" is written: the name of its room`));
  const parts = x.parts ?? old?.parts ?? [];
  const twice = parts.find((p, i) => !p.id || parts.findIndex((q) => q.id === p.id) !== i);
  if (twice) refuse(twice.id ? `parts names "${twice.label}" twice` : `parts holds "${twice.label}", which has no letter or digit`);
  const one = x.one ?? old?.one, about = x.about === null ? undefined : x.about ?? old?.about;
  return { id, label, ...(one ? { one } : {}), group: x.group ?? old?.group ?? known?.area?.group ?? 'assets', ...(about ? { about } : {}), parts };
}

/** Whether a restated part stands on the same content; a file that can not be read now says nothing new. */
const sameProof = (a: ProofPrint | undefined, b: ProofPrint | undefined): boolean =>
  !b || (!!a && a.path === b.path && a.home === b.home && a.size === b.size && (a.mtime === b.mtime || (a.hash !== null && a.hash === b.hash)));
const samePart = (a: StoredPart | undefined, b: StoredPart): boolean =>
  !!a && a.state === b.state && a.note === b.note && a.proof === b.proof && JSON.stringify(a.data) === JSON.stringify(b.data) && sameProof(a.print, b.print);

type Prints = ReadonlyMap<string, ProofPrint>;
/** The proofs a call reports parts done with. */
const proofsOf = (records: readonly RecordInput[]): string[] =>
  records.flatMap((r) => Object.values(r.parts ?? {}).flatMap((p) => (p?.state === 'done' && p.proof ? [p.proof] : [])));

/** The parts as this write leaves them; who said a part and when move only when the part itself changed. */
function mergeParts(at: string, where: string, declaredParts: readonly CollectionPart[], old: Record<string, StoredPart>, given: NonNullable<RecordInput['parts']>, by: string, prints: Prints): Record<string, StoredPart> {
  const out = { ...old };
  for (const [name, p] of Object.entries(given)) {
    const id = partId(name);
    if (!declaredParts.some((d) => d.id === id) && !old[id]) {
      refuse(declaredParts.length
        ? `${where}.parts names "${name}", which is not a part of this collection (${declaredParts.map((d) => d.label).join(', ')}); give parts with it added to change the list`
        : `${where}.parts: this collection has no parts yet; give parts (their names, in order) in the same call`);
    }
    if (p === null) { delete out[id]; continue; }
    const data = p.data ?? old[id]?.data, print = p.state === 'done' && p.proof ? prints.get(p.proof) : undefined;
    const next: StoredPart = { state: p.state, ...(p.note ? { note: p.note } : {}), ...(p.proof ? { proof: p.proof } : {}), ...(print ? { print } : {}), ...(data ? { data } : {}), by, at };
    out[id] = samePart(old[id], next) ? old[id] : next;
  }
  return out;
}

const FIELDS = ['category', 'tags', 'summary', 'state', 'image', 'files', 'links', 'data', 'source'] as const;

function mergeBody(at: string, where: string, parts: readonly CollectionPart[], old: RecordBody, r: RecordInput, by: string, prints: Prints): RecordBody {
  const out: Record<string, unknown> = {};
  for (const k of FIELDS) {
    const v = r[k] === undefined ? old[k] : r[k];
    if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out[k] = v;
  }
  const merged = r.parts ? mergeParts(at, where, parts, old.parts ?? {}, r.parts, by, prints) : old.parts;
  if (merged && Object.keys(merged).length) out.parts = merged;
  if (old.origin) out.origin = old.origin;
  if (out.state !== undefined && (parts.length || out.parts)) refuse(`${where}.state: this collection has parts, so how far a record is comes from them`);
  return out as RecordBody;
}

const pathsOf = (b: RecordBody): string[] => [...(b.image && 'path' in b.image ? [b.image.path] : []), ...(b.files ?? []).map((f) => f.path)];

/** The body of a stored record without its id, name, writer and times. */
function bodyOf(r: GameRecord | undefined): RecordBody {
  if (!r) return {};
  const b: Partial<GameRecord> = { ...r };
  for (const k of ['id', 'name', 'by', 'createdAt', 'updatedAt', 'unreadable'] as const) delete b[k];
  return b;
}

export function recordsMark(db: Database.Database, gameId: string): number {
  return (db.prepare('SELECT coalesce(max(revision), 0) AS mark FROM gs_record_history WHERE game_id = ?').get(gameId) as { mark: number }).mark;
}

export function recordHistory(db: Database.Database, gameId: string, collection: string, id: string) {
  return db.prepare('SELECT who, at, reason FROM gs_record_history WHERE game_id = ? AND collection = ? AND id = ? ORDER BY revision DESC')
    .all(gameId, collection, id) as { who: string; at: string; reason: string }[];
}

function logRecord(db: Database.Database, gameId: string, collection: string, id: string, by: string, at: string, reason: string) {
  db.prepare('INSERT INTO gs_record_history (game_id, collection, id, who, at, reason) VALUES (?, ?, ?, ?, ?, ?)').run(gameId, collection, id, by, at, reason);
}

function checkMark(db: Database.Database, gameId: string, collection: string, rows: RecordRow[], mark?: number) {
  if (mark === undefined) return;
  if (mark > recordsMark(db, gameId)) refuse('basedOn must come from a records read of this game');
  const latest = db.prepare(`SELECT who, at FROM gs_record_history WHERE game_id = ? AND collection = ? AND id = ?
    AND revision > ? ORDER BY revision DESC LIMIT 1`);
  const conflicts = rows.flatMap((row) => {
    const changed = latest.get(gameId, collection, row.id, mark) as { who: string; at: string } | undefined;
    return changed ? [`${row.name} (${row.id}) by ${changed.who} at ${changed.at}`] : [];
  });
  if (conflicts.length) refuse('Records changed since basedOn: ' + conflicts.join('; '), 409);
}

export function setRecords(gameId: string, input: unknown, opts: RecordsWriteOpts = {}): WriteResult<SetRecordsResult> {
  const parsed = runParse(SetRecordsSchema, input);
  // The proofs are read and hashed before the transaction opens.
  const prints = stampProofs(gameId, parsed.ok ? proofsOf(parsed.value.records ?? []) : [], opts.places);
  return run<SetRecordsResult>(gameId, opts, (db, at) => {
    if (!parsed.ok) {
      const more = parsed.issues.length - ISSUES_SHOWN;
      return refuse(`${issuesText('', parsed.issues.slice(0, ISSUES_SHOWN))}${more > 0 ? ` (and ${more} more)` : ''}`);
    }
    const x = parsed.value, id = x.collection, by = byOf(x.by), given = x.records ?? [];
    if (TAKEN_ROOMS[id]) refuse(`"${id}" is a room of its own: ${TAKEN_ROOMS[id]}`);
    const old = readCollection(db, gameId, id), next = declared(id, old, x);
    const redeclared = !old || JSON.stringify({ ...next }) !== JSON.stringify(declared(id, old, {})) || (!!old.partsUnreadable && x.parts !== undefined);
    // A damaged list of parts stays as it is until a write gives the parts again: an empty list would hide that it was lost.
    const keepParts = old?.partsUnreadable && x.parts === undefined
      ? (db.prepare('SELECT parts_json FROM gs_collections WHERE game_id = ? AND id = ?').get(gameId, id) as { parts_json: string }).parts_json : undefined;
    if (!given.length && !old) refuse('records is required the first time a collection is written: a room needs at least one');

    const seen = new Set<string>(), paths = new Set<string>();
    const count = { added: 0, updated: 0, unchanged: 0 };
    const places = opts.places ?? placesOf(gameId), file = fileReader(gameId, places), gaps: string[] = [];
    const rowOf = db.prepare('SELECT * FROM gs_records WHERE game_id = ? AND collection = ? AND id = ?');
    const assetOf = db.prepare('SELECT 1 FROM gs_assets WHERE game_id = ? AND id = ?');
    const save = db.prepare(`INSERT INTO gs_records (game_id, collection, id, name, body_json, by, created_at, updated_at, removed_at, removed_why, seq)
      VALUES (@game_id, @collection, @id, @name, @body_json, @by, @at, @at, NULL, NULL, (SELECT coalesce(max(seq), 0) + 1 FROM gs_records WHERE game_id = @game_id AND collection = @collection))
      ON CONFLICT(game_id, collection, id) DO UPDATE SET name = excluded.name, body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at,
        created_at = CASE WHEN removed_at IS NULL THEN created_at ELSE excluded.created_at END, removed_at = NULL, removed_why = NULL`);
    const rows = new Map(given.map(({ id: recordId }) => [recordId, rowOf.get(gameId, id, recordId) as RecordRow | undefined]));
    checkMark(db, gameId, id, [...rows.values()].filter((row): row is RecordRow => !!row), x.basedOn);
    const changedBefore: NonNullable<SetRecordsResult['changedBefore']> = [];
    const recentWrite = db.prepare(`SELECT who, at FROM gs_record_history
      WHERE game_id = ? AND collection = ? AND id = ? AND at >= ? AND at <= ?
      ORDER BY revision DESC LIMIT 1`);
    const cutoff = new Date(Date.parse(at) - 600_000).toISOString();
    given.forEach((r, i) => {
      const where = `records.${i}`;
      if (seen.has(r.id)) refuse(`${where}.id "${r.id}" appears twice`);
      seen.add(r.id);
      const row = rows.get(r.id);
      const stored = row && row.removed_at === null ? recordOf(row) : undefined;
      // A damaged body has nothing to merge with: this write is the record, and is stored even when it says little.
      const was = stored?.unreadable ? undefined : stored;
      const name = r.name ?? stored?.name ?? refuse(`${where}.name is required for "${r.id}", which is new here`);
      const body = mergeBody(at, where, next.parts, bodyOf(was), r, by, prints);
      const origin = opts.origins?.get(r.id);
      if (origin) body.origin = origin;
      const json = JSON.stringify(body);
      if (json.length > RECORD_CHARS_MAX) refuse(`${where} ("${r.id}") is ${json.length} characters; one record holds at most ${RECORD_CHARS_MAX}. Keep the file in the game and name it in files`);
      if (body.image && 'asset' in body.image && !assetOf.get(gameId, body.image.asset)) refuse(`${where}.image: no asset "${body.image.asset}" is imported for this game`);
      for (const p of pathsOf(body)) paths.add(p);
      for (const name of Object.keys(r.parts ?? {})) {
        const part = body.parts?.[partId(name)];
        const why = part && partProof(part, file).why;
        if (why) gaps.push(`"${r.id}" ${partId(name)}: ${why}`);
      }
      if (was && was.name === name && JSON.stringify(bodyOf(was)) === json) { count.unchanged++; return; }
      count[stored ? 'updated' : 'added']++;
      if (x.basedOn === undefined && row) {
        const recent = recentWrite.get(gameId, id, row.id, cutoff, at) as { who: string; at: string } | undefined;
        const earlier = recent ?? (row.updated_at >= cutoff && row.updated_at <= at ? { who: row.by, at: row.updated_at } : undefined);
        if (earlier) changedBefore.push({ id: row.id, name: row.name, ...earlier });
      }
      logRecord(db, gameId, id, r.id, by, at, x.reason ?? (stored ? 'Updated record' : 'Added record'));
      save.run({ game_id: gameId, collection: id, id: r.id, name, body_json: json, by, at });
    });

    const total = (db.prepare('SELECT count(*) AS n FROM gs_records WHERE game_id = ? AND collection = ? AND removed_at IS NULL').get(gameId, id) as { n: number }).n;
    const missing = [...paths].filter((p) => !resolveGameFile(gameId, p, places).ok);
    const value: SetRecordsResult = {
      collection: id, ...count, total, asOf: recordsMark(db, gameId), ...(x.basedOn === undefined ? { changedBefore } : {}), ...(missing.length ? { notFound: missing.slice(0, 20) } : {}), ...(gaps.length ? { notProven: notProvenWords(gaps) } : {}),
    };
    if (!redeclared && !count.added && !count.updated) return { value, changed: false };
    db.prepare(`INSERT INTO gs_collections (game_id, id, label, one, plan_group, about, parts_json, by, created_at, updated_at) VALUES (@game_id, @id, @label, @one, @group, @about, @parts, @by, @at, @at)
      ON CONFLICT(game_id, id) DO UPDATE SET label = excluded.label, one = excluded.one, plan_group = excluded.plan_group, about = excluded.about, parts_json = excluded.parts_json, by = excluded.by, updated_at = excluded.updated_at`)
      .run({ game_id: gameId, id, label: next.label, one: next.one ?? null, group: next.group, about: next.about ?? null, parts: keepParts ?? JSON.stringify(next.parts), by, at });
    touchMeta(db, gameId, at);
    const did = [count.added ? `${count.added} new` : '', count.updated ? `${count.updated} updated` : ''].filter(Boolean).join(', ') || 'the room itself changed';
    appendHistory(db, gameId, at, { who: by, kind: 'records-set', what: `${next.label}: ${did} (${total} now)` });
    return { value, changed: true };
  });
}

/* ------------------------------------------------------------ changeRecords */

const ChangeSchema = z.strictObject({
  changes: z.array(z.strictObject({
    collection: CollectionId, id: RecordId, basedOn: RecordsMark.optional(),
    text: z.array(z.strictObject({ in: z.string().max(600), from: z.string().min(1), to: z.string(), all: z.boolean().optional() })).optional(),
    set: z.record(z.string().max(600), z.json()).optional(),
    was: z.record(z.string().max(600), z.json()).optional(),
    link: z.array(RecordLinkSchema).max(80).optional(),
    unlink: z.array(RecordLinkSchema).max(80).optional(),
    tag: z.array(z.string().trim().min(1).max(60)).max(24).optional(),
    untag: z.array(z.string().trim().min(1).max(60)).max(24).optional(),
  })).min(1).max(RECORDS_MAX),
  reason: z.string().trim().min(1).max(400).optional(),
  by: z.string().optional(),
});

type RecordChange = z.infer<typeof ChangeSchema>['changes'][number];
const TEXT_FIELDS = new Set(['name', 'category', 'summary', 'source']);
const SET_FIELDS = new Set(['category', 'state', 'summary']);

function dataPath(field: string): string[] | undefined {
  const segments = /(?:\.([^.["\]]+)|\[("(?:[^"\\]|\\.)*")\])/gy;
  if (!field.startsWith('data')) return undefined;
  segments.lastIndex = 4;
  const keys = ['data'];
  while (segments.lastIndex < field.length) {
    const match = segments.exec(field);
    if (!match) return undefined;
    try {
      keys.push(match[1] ?? JSON.parse(match[2]));
    } catch {
      return undefined;
    }
  }
  return keys.length > 1 ? keys : undefined;
}

function readField(value: unknown, path: string[]): unknown {
  for (const key of path) {
    value = value && typeof value === 'object' && Object.hasOwn(value, key)
      ? (value as Record<string, unknown>)[key] : undefined;
  }
  return value;
}

/** Work on the candidate only. Refusing any field discards the entire candidate. */
function writeField(value: Record<string, unknown>, [key, ...tail]: string[], next: unknown, removals?: Map<unknown[], Set<number>>): boolean {
  const array = Array.isArray(value);
  if (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) > value.length)) return false;
  const old = Object.hasOwn(value, key) ? value[key] : undefined;
  if (tail.length) {
    if (old === undefined && next === null) return true;
    const child = old === undefined ? {} : old;
    if (!child || typeof child !== 'object' || !writeField(child as Record<string, unknown>, tail, next, removals)) return false;
    next = child;
  }
  if (next === null && array && removals) {
    const indices = removals.get(value) ?? new Set<number>();
    if (Number(key) < value.length) indices.add(Number(key));
    removals.set(value, indices);
  } else if (next === null) delete value[key];
  else Object.defineProperty(value, key, { value: next, enumerable: true, writable: true, configurable: true });
  return true;
}

function patchRecord(record: GameRecord, change: RecordChange, collection: Collection) {
  const before = { ...bodyOf(record), name: record.name };
  const draft: Record<string, unknown> = structuredClone(before);
  for (const [field, expected] of Object.entries(change.was ?? {})) {
    const path = dataPath(field) ?? (TEXT_FIELDS.has(field) || SET_FIELDS.has(field) ? [field] : undefined);
    if (!path) return { why: field + ' is unsupported in was', now: null };
    const now = readField(before, path);
    if (!isDeepStrictEqual(now ?? null, expected)) return { why: field + ' no longer matches was', now: now ?? null };
  }
  // Keep the original indices addressable until every path in this entry has been applied.
  const removals = new Map<unknown[], Set<number>>();
  for (const [field, value] of Object.entries(change.set ?? {})) {
    const path = dataPath(field) ?? (SET_FIELDS.has(field) ? [field] : undefined);
    const next = field === 'summary' && typeof value === 'string' && !value.trim() ? null : value;
    if (!path || !writeField(draft, path, next, removals)) return { why: field + ' cannot be set', now: path ? readField(before, path) ?? null : null };
  }
  for (const edit of change.text ?? []) {
    const path = dataPath(edit.in) ?? (TEXT_FIELDS.has(edit.in) ? [edit.in] : undefined);
    const value = path && readField(draft, path);
    if (!path) return { why: edit.in + ' is unsupported in text', now: null };
    if (typeof value !== 'string') return { why: edit.in + ' does not hold text', now: value ?? null };
    const replacement = replaceRecordText(value, edit.from, edit.to, edit.all === true);
    if (replacement.why !== undefined) return { why: edit.in + ' ' + replacement.why, now: value };
    const next = edit.in === 'summary' && !replacement.value.trim() ? null : replacement.value;
    if (!writeField(draft, path, next)) return { why: edit.in + ' cannot be set', now: value };
  }
  for (const [array, indices] of removals) {
    for (const index of [...indices].sort((a, b) => b - a)) array.splice(index, 1);
  }
  if (change.tag || change.untag) {
    draft.tags = [...new Set([...(record.tags ?? []), ...change.tag ?? []])].filter((tag) => !change.untag?.includes(tag));
  }
  if (change.link || change.unlink) {
    const matches = (a: { collection: string; id: string }, b: { collection: string; id: string }) => a.collection === b.collection && a.id === b.id;
    const links = (record.links ?? []).filter((link) => !change.unlink?.some((item) => matches(link, item) && (item.why === undefined || item.why === link.why)));
    for (const item of change.link ?? []) {
      if (!links.some((link) => matches(link, item) && link.why === item.why)) links.push(item);
    }
    draft.links = links;
  }
  const { name, category, summary, source, state, tags, links, data } = draft;
  const input = RecordInputSchema.safeParse({ id: record.id, name, category, summary, source, state, tags, links, data });
  if (!input.success || (state !== undefined && (collection.partsUnreadable || collection.parts.length || record.parts))) {
    return { why: input.success ? 'This collection takes its state from its parts' : z.prettifyError(input.error), now: before };
  }
  const { id: _id, name: newName, ...fields } = input.data;
  const body: RecordBody = bodyOf(record);
  for (const field of ['category', 'summary', 'source', 'state', 'tags', 'links', 'data'] as const) {
    const value = fields[field];
    if (value == null || (Array.isArray(value) && !value.length)) delete body[field];
    else Object.assign(body, { [field]: value });
  }
  const json = JSON.stringify(body);
  if (json.length > RECORD_CHARS_MAX) return { why: 'The changed record exceeds the record size limit', now: before };
  return { body, json, name: newName ?? record.name };
}

export function changeRecords(gameId: string, input: unknown, opts: RecordsWriteOpts = {}) {
  const parsed = ChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, status: 400 as const, error: z.prettifyError(parsed.error) };
  const { changes, reason = 'Changed record' } = parsed.data;
  return run(gameId, opts, (db, at) => {
    const by = byOf(parsed.data.by);
    const changed: { collection: string; id: string }[] = [], unchanged: typeof changed = [];
    const notMade: { collection: string; id: string; why: string; now: unknown }[] = [];
    const paths = new Set<string>();
    const links: NonNullable<RecordBody['links']> = [];
    const editedAfter = db.prepare('SELECT 1 FROM gs_record_history WHERE game_id = ? AND collection = ? AND id = ? AND revision > ? LIMIT 1');
    const beforeMark = recordsMark(db, gameId);
    const update = db.prepare('UPDATE gs_records SET name = ?, body_json = ?, by = ?, updated_at = ? WHERE game_id = ? AND collection = ? AND id = ?');
    for (const change of changes) {
      const { collection, id } = change, ref = { collection, id };
      const stored = getGameRecord(db, gameId, collection, id);
      const declared = readCollection(db, gameId, collection);
      if (!stored || !declared || stored.unreadable) {
        notMade.push({ ...ref, why: stored?.unreadable ? 'Record could not be read' : 'Record is gone', now: stored ?? null });
        continue;
      }
      if (change.basedOn !== undefined && (change.basedOn > beforeMark || editedAfter.get(gameId, collection, id, change.basedOn))) {
        notMade.push({ ...ref, why: change.basedOn > beforeMark ? 'basedOn must come from a records read of this game' : 'Record changed since basedOn; read it again before applying the edit', now: stored });
        continue;
      }
      const result = patchRecord(stored, change, declared);
      if ('why' in result) {
        notMade.push({ ...ref, why: result.why!, now: result.now });
        continue;
      }
      for (const path of pathsOf(result.body)) paths.add(path);
      if (result.name === stored.name && isDeepStrictEqual(result.body, bodyOf(stored))) {
        unchanged.push(ref);
        continue;
      }
      update.run(result.name, result.json, by, at, gameId, collection, id);
      logRecord(db, gameId, collection, id, by, at, reason);
      changed.push(ref);
    }
    if (changed.length) {
      touchMeta(db, gameId, at);
      appendHistory(db, gameId, at, { who: by, kind: 'records-set', what: changed.length + ' record changes: ' + reason });
    }
    for (const { collection, id } of changed) links.push(...getGameRecord(db, gameId, collection, id)?.links ?? []);
    const places = opts.places ?? placesOf(gameId);
    const notFound = [...paths].filter((path) => !resolveGameFile(gameId, path, places).ok).slice(0, 20);
    return { changed: !!changed.length, value: { changed, unchanged, notMade, links, asOf: recordsMark(db, gameId), ...(notFound.length ? { notFound } : {}) } };
  });
}

/* ------------------------------------------------------------ removeRecords */

const RemoveSchema = z.strictObject({
  collection: CollectionId, ids: z.array(RecordId).min(1).max(RECORDS_MAX).optional(), all: z.literal(true).optional(),
  reason: z.string().trim().min(1).max(400), by: z.string().optional(), basedOn: RecordsMark.optional(),
}).refine((x) => (x.ids === undefined) !== (x.all === undefined), { path: ['ids'], message: 'give ids, or all: true for the whole collection' });

export function removeRecords(gameId: string, input: unknown, opts: WriteOpts = {}): WriteResult<{ collection: string; removed: number; total: number; asOf: number }> {
  return run(gameId, opts, (db, at) => {
    const parsed = runParse(RemoveSchema, input);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues.slice(0, ISSUES_SHOWN)));
    const x = parsed.value, by = byOf(x.by), c = readCollection(db, gameId, x.collection) ?? refuse(`${gameId} has no collection "${x.collection}"`, 404);
    const here = listGameRecords(db, gameId, c.id), ids = x.ids ? [...new Set(x.ids)] : here.map((r) => r.id);
    const targets = new Set(ids);
    const rows = db.prepare('SELECT * FROM gs_records WHERE game_id = ? AND collection = ?').all(gameId, c.id) as RecordRow[];
    checkMark(db, gameId, c.id, rows.filter((r) => x.all || targets.has(r.id)), x.basedOn);
    const present = new Set(here.map((r) => r.id));
    const lost = ids.filter((id) => !present.has(id));
    if (lost.length) refuse(`"${c.id}" has no record ${lost.slice(0, 8).map((i) => `"${i}"`).join(', ')}${lost.length > 8 ? ` and ${lost.length - 8} more` : ''}`, 404);
    const mark = db.prepare('UPDATE gs_records SET removed_at = ?, removed_why = ? WHERE game_id = ? AND collection = ? AND id = ?');
    for (const id of targets) {
      mark.run(at, x.reason, gameId, c.id, id);
      logRecord(db, gameId, c.id, id, by, at, x.reason);
    }
    const names = here.filter((r) => targets.has(r.id)).map((r) => r.name), total = here.length - ids.length;
    if (!ids.length) return { value: { collection: c.id, removed: 0, total, asOf: recordsMark(db, gameId) }, changed: false };
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who: by, kind: 'records-removed', what: `${c.label}: ${ids.length} removed (${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}): ${x.reason}` });
    return { value: { collection: c.id, removed: ids.length, total, asOf: recordsMark(db, gameId) }, changed: true };
  });
}

