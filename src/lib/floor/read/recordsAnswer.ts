/**
 * Server-only: record writes, with the answer naming the links that lead nowhere. It stands beside the readers because
 * only they know which pages there are; the store (`@/lib/game-status/records`) imports none of them.
 */
import { changeRecords as change, setRecords as store, type RecordsWriteOpts, type SetRecordsResult } from '@/lib/game-status/records';
import { SetRecordsSchema } from '@/lib/game-status/recordShape';
import type { WriteResult } from '@/lib/game-status/writes';
import { floorGame } from './game';
import { linkTarget } from './linkTargets';

export function setRecords(gameId: string, input: unknown, opts: RecordsWriteOpts = {}): WriteResult<SetRecordsResult> {
  const done = store(gameId, input, opts);
  const call = SetRecordsSchema.safeParse(input);
  if (!done.ok || !call.success) return done;
  const links = (call.data.records ?? []).flatMap((r) => r.links ?? []);
  if (!links.length) return done;
  const lost = missingLinks(gameId, links, opts);
  return lost.length ? { ...done, data: { ...done.data, linksNotFound: lost } } : done;
}

export function changeRecords(gameId: string, input: unknown, opts: RecordsWriteOpts = {}) {
  const done = change(gameId, input, opts);
  if (!done.ok) return done;
  const { links, ...data } = done.data;
  const lost = missingLinks(gameId, links, opts);
  return { ...done, data: { ...data, ...(lost.length ? { linksNotFound: lost } : {}) } };
}

function missingLinks(gameId: string, links: { collection: string; id: string }[], opts: RecordsWriteOpts) {
  if (!links.length) return [];
  const root = opts.places?.gameRoot;
  const game = floorGame(gameId, { ...(opts.db ? { db: opts.db } : {}), ...(root === undefined ? {} : { root }) });
  if (!game.ok) return [];
  // Asked after the collection is saved, so a link to a record of this same call leads to it.
  return [...new Set(links.filter((l) => !linkTarget(game.data, l)).map((l) => `${l.collection}/${l.id}`))].slice(0, 20);
}
