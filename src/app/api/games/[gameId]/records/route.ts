/**
 * `GET /api/games/[gameId]/records` - the game's own records as they are stored (`@/lib/game-status/records`), for the
 * agent that writes them and wants to read what is there before it changes it:
 *  - no query: its collections, each with its parts and how many records it holds;
 *  - `?collection=<id>[&from=<cursor>]`: that collection's records by id and name with the state of each part, 200 at a time;
 *  - `?collection=<id>&id=<record id>`: one record in full, or `ids` for several;
 *  - `text` and optional `notText`: search stored fields. `whole=1` returns full records and matches whole words.
 * A record with parts reported done that no readable file shows carries `notProven`, `{ <part>: why }`.
 * A record whose stored body can not be read is listed with `unreadable: true` and a `note`; writing it again repairs it.
 * Read-only. Writes go through `POST .../status/write` (`setRecords`, `changeRecords`, `removeRecords`).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { cannotRead } from '@/lib/game-status/damaged';
import { fileReader, partProof, type ProofRead } from '@/lib/game-status/proof';
import { getGameRecord, listCollections, readCollection, recordOf, recordsMark, type GameRecord } from '@/lib/game-status/records';
import { searchRecords, type RecordMatch } from '@/lib/game-status/recordSearch';
import { CollectionId, RecordId, RECORD_CHARS_MAX } from '@/lib/game-status/recordShape';
import type { RecordRow } from '@/lib/game-status/statusDb';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { unreadableGameRefusal } from '@/lib/game-status/gameRefusal';
import { resolveGame } from '@/lib/games/registered/registeredGames';

type Ctx = { params: Promise<{ gameId: string }> };
const PAGE = 200;
const MATCHES_PER_RECORD = 5;

function decodeCursor(value: string) {
  const match = /^r1\.([a-z0-9-]+)\.(\d+)\.(\d+)$/.exec(value);
  if (!match || !CollectionId.safeParse(match[1]).success) return undefined;
  const seq = Number(match[2]), asOf = Number(match[3]);
  if (!Number.isSafeInteger(seq) || !Number.isSafeInteger(asOf)) return undefined;
  return { collection: match[1], seq, asOf };
}

/** The parts reported done that nothing shows, each with why. The rule every page reads: `partProof`. */
function notProven(r: GameRecord, read: ProofRead): { notProven?: Record<string, string> } {
  const gaps = Object.entries(r.parts ?? {}).flatMap(([k, p]) => { const { why } = partProof(p, read); return why ? [[k, why]] : []; });
  return gaps.length ? { notProven: Object.fromEntries(gaps) } : {};
}

const briefOf = (read: ProofRead) => (r: GameRecord) => ({
  id: r.id, name: r.name, ...(r.category ? { category: r.category } : {}), ...(r.state ? { state: r.state } : {}),
  ...(r.parts ? { parts: Object.fromEntries(Object.entries(r.parts).map(([k, p]) => [k, p.state])) } : {}), ...notProven(r, read), updatedAt: r.updatedAt,
  ...(r.unreadable ? { unreadable: true as const } : {}),
});

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { gameId } = await ctx.params;
    const game = resolveGame(gameId);
    if (!game.ok) {
      const no = unreadableGameRefusal(gameId, game.error);
      return apiError(no.error, no.status);
    }
    const q = req.nextUrl.searchParams, id = q.get('collection'), record = q.get('id');
    const read = fileReader(gameId);
    const db = getStatusDb();
    return db.transaction(() => readPage(db, gameId, q, id, record, read))();
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'records GET failed', 500);
  }
}

function readPage(db: ReturnType<typeof getStatusDb>, gameId: string, q: URLSearchParams, id: string | null, record: string | null, read: ProofRead) {
  const collections = listCollections(db, gameId);
  const text = q.get('text')?.trim(), notText = q.get('notText')?.trim(), whole = q.get('whole') === '1';
  const ids = q.has('ids') ? q.get('ids')!.split(',') : undefined;
  if (ids && (ids.length > PAGE || ids.some((key) => !RecordId.safeParse(key).success))) return apiError('ids needs 1 to 200 record ids', 400);
  if (notText && !text) return apiError('notText needs text', 400);
  if (record && (!id || ids || text)) return apiError('id needs its collection and reads one record', 400);
  const mark = recordsMark(db, gameId);
  const from = q.get('from') ?? '0';
  const after = decodeCursor(from);
  const offset = /^\d+$/.test(from) ? Number(from) : 0;
  if ((!after && !/^\d+$/.test(from)) || !Number.isSafeInteger(offset) || (after && (after.asOf > mark || (id && after.collection !== id)))) {
    return apiError('from must be the previous next cursor or a nonnegative integer', 400);
  }
  const asOf = after?.asOf ?? mark;
  if (id === null && !text && !ids && !whole) return apiSuccess({ gameId, collections, asOf });
  let collection = collections.find((c) => c.id === id);
  if (id && !collection) {
    const declared = readCollection(db, gameId, id);
    if (declared) collection = { ...declared, count: 0 };
  }
  if (id !== null && !collection) return apiError(`${gameId} has no collection "${id}"${collections.length ? ` (it has ${collections.map((c) => c.id).join(', ')})` : ''}`, 404);
  if (record) {
    const one = getGameRecord(db, gameId, id!, record);
    const note = one?.unreadable ? { note: `${cannotRead('record', [one.name])} Write it again with setRecords.` } : {};
    return one ? apiSuccess({ gameId, collection: id, asOf, record: { ...one, ...notProven(one, read) }, ...note }) : apiError(`"${id}" has no record "${record}"`, 404);
  }
  const args = [gameId, ...(id ? [id] : []), ...ids ?? []];
  const filter = 'game_id = ? AND removed_at IS NULL' + (id ? ' AND collection = ?' : '')
    + (ids ? ' AND id IN (' + ids.map(() => '?').join(',') + ')' : '');
  const present = new Set<string>();
  const match = text ? searchRecords(text, whole, notText) : undefined;
  const brief = briefOf(read);
  type Ref = { collection: string; id: string; name: string };
  type PageItem = { ref: Ref; entry?: object; damaged?: true; where?: RecordMatch[]; moreWhere?: number; seq: number };
  const page: PageItem[] = [];
  const wholePage = whole || ids !== undefined;
  let found = 0, unreadableCount = 0, chars = 0, full = false;
  const total = match ? undefined : (db.prepare('SELECT count(*) AS n FROM gs_records WHERE ' + filter).get(...args) as { n: number }).n;
  if (!match && ids) {
    for (const { id } of db.prepare('SELECT DISTINCT id FROM gs_records WHERE ' + filter).all(...args) as { id: string }[]) present.add(id);
  }
  const seek = after && !match ? ' AND (collection, seq) > (?, ?)' : '';
  const rows = db.prepare('SELECT * FROM gs_records WHERE ' + filter + seek + ' ORDER BY collection, seq LIMIT -1 OFFSET ?');
  const start = match ? 0 : offset;
  let cursor = start;
  for (const row of rows.iterate(...args, ...(seek && after ? [after.collection, after.seq] : []), start) as Iterable<RecordRow>) {
    const current = recordOf(row);
    present.add(row.id);
    // Search pages include damaged rows as notices. They consume space but do not count as matches.
    const damaged = current.unreadable;
    const hits = !damaged ? match?.(current, MATCHES_PER_RECORD) : undefined;
    if (hits && !hits.count) continue;
    const where = hits?.where;
    const moreWhere = hits && hits.count > hits.where.length ? hits.count - hits.where.length : undefined;
    if (match && damaged) unreadableCount++;
    else found++;
    if (cursor++ < offset || full || (after && (row.collection < after.collection || (row.collection === after.collection && row.seq <= after.seq)))) continue;
    const ref = { collection: row.collection, id: row.id, name: current.name };
    const entry = match && damaged ? undefined : {
      ...(wholePage ? { ...current, ...notProven(current, read) } : match ? { id: current.id, name: current.name } : brief(current)),
      ...(!id || match ? { collection: row.collection } : {}),
      ...(where ? { where } : {}),
      ...(moreWhere ? { moreWhere } : {}),
    };
    const size = (entry ? JSON.stringify(entry).length + 1 : 0) + (damaged ? JSON.stringify(ref).length + 1 : 0);
    if ((!wholePage && page.length === PAGE) || (page.length > 0 && chars + size > RECORD_CHARS_MAX)) {
      full = true;
      if (!match) break;
      continue;
    }
    chars += size;
    page.push({ ref, damaged, entry, where, moreWhere, seq: row.seq });
  }
  const metadata = {
    gameId, collection, asOf, found: total ?? found,
    ...(unreadableCount ? { unreadableCount } : {}),
    ...(ids ? { missing: [...new Set(ids)].filter((key) => !present.has(key)) } : {}),
  };
  const answer = () => {
    const bad = page.flatMap(({ damaged, ref }) => damaged ? [ref] : []);
    const last = page.at(-1);
    return {
      ...metadata,
      records: page.flatMap(({ entry }) => entry ? [entry] : []),
      ...(bad.length ? { unreadable: bad, note: `${cannotRead('record', bad.map((r) => r.name))} Write them again with setRecords.` } : {}),
      ...(full && last ? { next: `r1.${last.ref.collection}.${last.seq}.${asOf}` } : {}),
    };
  };
  const answerSize = () => JSON.stringify({ success: true, data: answer() }).length;
  // Serialization and notices count against the same budget as the records.
  while (page.length > 1 && answerSize() > RECORD_CHARS_MAX) {
    page.pop();
    full = true;
  }
  if (page.length === 1 && answerSize() > RECORD_CHARS_MAX) {
    // The write limit applies to the body alone. A maximal record can exceed it once the response is wrapped.
    const item = page[0];
    const note = 'Read this record with collection and id to get its full body.';
    item.entry = { ...item.ref, wholeUnavailable: true, note, where: item.where, moreWhere: item.moreWhere };
    if (answerSize() > RECORD_CHARS_MAX) item.entry = { ...item.ref, wholeUnavailable: true, whereUnavailable: true, note };
  }
  return apiSuccess(answer());
}
