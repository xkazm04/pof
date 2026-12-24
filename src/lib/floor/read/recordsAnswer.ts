/**
 * Server-only: `setRecords`, with the answer naming the links that lead nowhere. It stands beside the readers because
 * only they know which pages there are; the store (`@/lib/game-status/records`) imports none of them.
 */
import { setRecords as store, type RecordsWriteOpts, type SetRecordsResult } from '@/lib/game-status/records';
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
  const root = opts.places?.gameRoot;
  const game = floorGame(gameId, { ...(opts.db ? { db: opts.db } : {}), ...(root === undefined ? {} : { root }) });
  if (!game.ok) return done;
  // Asked after the collection is saved, so a link to a record of this same call leads to it.
  const lost = [...new Set(links.filter((l) => !linkTarget(game.data, l)).map((l) => `${l.collection}/${l.id}`))].slice(0, 20);
  return lost.length ? { ...done, data: { ...done.data, linksNotFound: lost } } : done;
}
