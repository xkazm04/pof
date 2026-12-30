/**
 * Server-only: the links between a page and the game's own records, added to the one page asked for. A record's page
 * gets the records it names, then the ones that name it; a page of anything else gets the own records that name it.
 * A link that leads nowhere is listed by its name (`linksLost`), and a cut list says how much is left (`linksCut`).
 */
import type { FloorL2, JsonValue } from '@/lib/floor/types';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { linkTarget, namedBy, ownAt, ownIds, rowAt } from '../linkTargets';
import { ownRecords, ownRooms } from '../ownRecords';

export const LINKS_MAX = 40;

/** The record of the game's own collections a page is of, when it is one. */
function ownRecordOf(game: FloorGame, page: FloorL2) {
  const at = page.item.kind === 'pipeline' ? page.key.indexOf('.') : -1;
  if (at < 0) return undefined;
  const collection = page.key.slice(0, at), id = page.key.slice(at + 1);
  return ownIds(game, collection).has(id) ? { collection, record: ownRecords(game, collection).find((r) => r.id === id)! } : undefined;
}

export function withLinks(game: FloorGame, page: FloorL2): FloorL2 {
  if (!ownRooms(game).length || page.item.kind === 'graphics') return page;
  const own = ownRecordOf(game, page), l1 = page.item.l1 as { node: string; id: string };
  const out: L2Link[] = [], lost: { name: string; why?: string }[] = [];
  for (const l of own?.record.links ?? []) {
    const to = linkTarget(game, l);
    if (to) out.push({ kind: to.kind, key: to.key, desc: trunc(l.why, 600) ?? 'Named in this record' });
    else {
      const room = ownRooms(game).find((x) => x.collection.id === l.collection)?.collection.label ?? l.collection;
      lost.push(compact({ name: trunc(`${room}: ${l.id}`, 600)!, why: trunc(l.why, 600) }));
    }
  }
  const back = namedBy(game).get(own ? ownAt(own.collection, own.record.id) : rowAt(l1.node, l1.id)) ?? [];
  const has: JsonValue[] = 'links' in page.item && Array.isArray(page.item.links) ? (page.item.links as JsonValue[]) : [];
  const seen = new Set(has.map((x) => { const o = x as { kind?: string; key?: string }; return `${o.kind}:${o.key}`; }));
  const fresh = [...out, ...back].filter((l) => !seen.has(`${l.kind}:${l.key}`) && !!seen.add(`${l.kind}:${l.key}`));
  if (!fresh.length && !lost.length) return page;
  const omitted = Math.max(0, fresh.length - LINKS_MAX) + Math.max(0, lost.length - LINKS_MAX);
  const added = compact({
    links: has.length || fresh.length ? [...has, ...fresh.slice(0, LINKS_MAX)] : undefined,
    // Beside what the page's own reader already left out.
    linksCut: omitted ? omitted + ((page.item as { linksCut?: number }).linksCut ?? 0) : undefined,
    linksLost: lost.length ? lost.slice(0, LINKS_MAX) : undefined,
  });
  return { ...page, item: { ...page.item, ...added } as FloorL2['item'] };
}
