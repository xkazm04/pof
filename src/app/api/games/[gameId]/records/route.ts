/**
 * `GET /api/games/[gameId]/records` - the game's own records as they are stored (`@/lib/game-status/records`), for the
 * agent that writes them and wants to read what is there before it changes it:
 *  - no query: its collections, each with its parts and how many records it holds;
 *  - `?collection=<id>[&from=<n>]`: that collection's records by id and name with the state of each part, 200 at a time;
 *  - `?collection=<id>&id=<record id>`: one record in full.
 * A record with parts reported done that no readable file shows carries `notProven`, `{ <part>: why }`.
 * A record whose stored body can not be read is listed with `unreadable: true` and a `note`; writing it again repairs it.
 * Read-only. Writes go through `POST .../status/write` (`setRecords`, `removeRecords`).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { cannotRead } from '@/lib/game-status/damaged';
import { fileReader, partProof, type ProofRead } from '@/lib/game-status/proof';
import { getGameRecord, listCollections, listGameRecords, type GameRecord } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { unreadableGameRefusal } from '@/lib/game-status/gameRefusal';
import { resolveGame } from '@/lib/games/registered/registeredGames';

type Ctx = { params: Promise<{ gameId: string }> };
const PAGE = 200;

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
    const db = getStatusDb(), collections = listCollections(db, gameId);
    if (!id) return record ? apiError('id needs its collection', 400) : apiSuccess({ gameId, collections });
    const collection = collections.find((c) => c.id === id);
    if (!collection) return apiError(`${gameId} has no collection "${id}"${collections.length ? ` (it has ${collections.map((c) => c.id).join(', ')})` : ''}`, 404);
    if (record) {
      const one = getGameRecord(db, gameId, id, record);
      const note = one?.unreadable ? { note: `${cannotRead('record', [one.name])} Write it again with setRecords.` } : {};
      return one ? apiSuccess({ gameId, collection: id, record: { ...one, ...notProven(one, read) }, ...note }) : apiError(`"${id}" has no record "${record}"`, 404);
    }
    const from = Math.max(0, Math.trunc(Number(q.get('from') ?? 0)) || 0), all = listGameRecords(db, gameId, id), here = all.slice(from, from + PAGE);
    const bad = all.filter((r) => r.unreadable).map((r) => r.name);
    return apiSuccess({ gameId, collection, records: here.map(briefOf(read)), ...(bad.length ? { note: `${cannotRead('record', bad)} Write them again with setRecords.` } : {}), ...(from + here.length < all.length ? { next: from + here.length } : {}) });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'records GET failed', 500);
  }
}
