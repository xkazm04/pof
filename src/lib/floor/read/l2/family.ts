/**
 * A family of L2 pages. `index` names every page and the row it opens from WITHOUT building the pages (the index is
 * read on every Desk and room open, so it must stay cheap: rows and ids only, no artifacts); `page` builds one.
 * `eager` adapts a builder that only knows how to build all of its pages: the built list is kept across requests while
 * nothing it read has changed (`../deps`), and `names` lists its pages without building them. `finish` adds to the one
 * page asked for what is too dear to work out for every page of the list.
 */
import type { L2Kind } from '@/lib/floor/types';
import { createKeep } from '../keep';
import { dependOnGameFiles } from '../sources';
import type { L2Ctx, L2Entry } from './entry';

/** `name`: the record's name, for the directory (`./directory`); without it the L1 row's name is used, then the key. */
export type L2IndexEntry = Pick<L2Entry, 'kind' | 'key' | 'from'> & { name?: string };

export interface L2Family {
  kinds: readonly L2Kind[];
  index: (ctx: L2Ctx) => L2IndexEntry[];
  page: (ctx: L2Ctx, kind: L2Kind, key: string) => L2Entry | null;
}

export function eager(kinds: readonly L2Kind[], build: (ctx: L2Ctx) => L2Entry[], names?: (ctx: L2Ctx) => L2IndexEntry[], finish?: (ctx: L2Ctx, page: L2Entry) => L2Entry): L2Family {
  const keep = createKeep<L2Entry[]>();
  // These builders open some of the game's files by themselves, so those are named here for all of them.
  const all = (ctx: L2Ctx) => keep(ctx.game, () => { dependOnGameFiles(ctx.game); return build(ctx); });
  return {
    kinds,
    index: names ?? ((ctx) => all(ctx).map(({ kind, key, from }) => ({ kind, key, ...(from ? { from } : {}) }))),
    page: (ctx, kind, key) => {
      const hit = all(ctx).find((e) => e.kind === kind && e.key === key);
      return hit ? finish?.(ctx, hit) ?? hit : null;
    },
  };
}
