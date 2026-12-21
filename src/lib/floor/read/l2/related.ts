/**
 * Server-only: what other records say about the one character, weapon or spell a page is opened for. Worked out for
 * that page alone (`eager`'s `finish`): it reads the design of every vendor, recipe and loot table.
 *
 *  - `links`: the records its own design names, and for a weapon the vendors, recipes and loot tables that hold it;
 *  - `conflicts`: the facts of a weapon on which those records differ (`rules/agree`, the same lines both ends show).
 */
import type { JsonValue } from '@/lib/floor/types';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { compact } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { some } from './media';
import { claimsAbout, itemConflicts } from './rules/agree';
import { linkOf, namedIn, recordCtx, refTo } from './rules/record';

const HOLDS: Readonly<Record<string, string>> = { vendors: 'Sells it', 'crafting-recipes': 'Makes it', 'loot-tables': 'Drops it' };
const MOST = 8;

export function withRecords(ctx: L2Ctx, page: L2Entry): L2Entry {
  const { item } = page;
  if (!page.from || (item.kind !== 'character' && item.kind !== 'weapon' && item.kind !== 'spell')) return page;
  const r = recordCtx(ctx.game, page.from.node, page.from.id);
  if (!r) return page;
  const names = Array.isArray(item.steps) ? item.steps.flatMap((x) => (x && typeof x === 'object' && 'name' in x && typeof x.name === 'string' ? [x.name] : [])) : [];
  const claims = item.kind === 'weapon' ? claimsAbout(r, page.from.id) : [];
  const holders = [...new Set(claims.flatMap((c) => c.at ?? []))].flatMap((at) => {
    const [cat, id] = at.split('::');
    return linkOf(refTo(r, cat, id), HOLDS[cat] ?? 'Names it');
  });
  const links: L2Link[] = [...holders];
  for (const l of namedIn(r, { parts: names.map((n) => r.step(n) ?? {}) }, MOST)) if (links.length < MOST && !links.some((x) => x.kind === l.kind && x.key === l.key)) links.push(l);
  const conflicts = itemConflicts(claims);
  if (!links.length && !conflicts.length) return page;
  const own: JsonValue[] = Array.isArray(item.links) ? item.links : [];
  return { ...page, item: asItem(item.kind, compact({ ...item, links: some([...own, ...links]), conflicts: some(conflicts) })) };
}
