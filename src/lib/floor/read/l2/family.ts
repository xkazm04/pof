/**
 * A family of L2 pages. `index` names every page and the row it opens from WITHOUT building the pages (the index is
 * read on every Desk and room open, so it must stay cheap: rows and ids only, no artifacts); `page` builds one.
 * `eager` adapts a builder that only knows how to build all of its pages.
 */
import type { L2Kind } from '@/lib/floor/types';
import type { L2Ctx, L2Entry } from './entry';

export type L2IndexEntry = Pick<L2Entry, 'kind' | 'key' | 'from'>;

export interface L2Family {
  kinds: readonly L2Kind[];
  index: (ctx: L2Ctx) => L2IndexEntry[];
  page: (ctx: L2Ctx, kind: L2Kind, key: string) => L2Entry | null;
}

export function eager(kinds: readonly L2Kind[], build: (ctx: L2Ctx) => L2Entry[]): L2Family {
  return {
    kinds,
    index: (ctx) => build(ctx).map(({ kind, key, from }) => ({ kind, key, ...(from ? { from } : {}) })),
    page: (ctx, kind, key) => build(ctx).find((e) => e.kind === kind && e.key === key) ?? null,
  };
}
