/**
 * The stored production, one part at a time, in the shape `setProduction` takes: read it, change one thing, write the
 * part back with the `mark` this read gave. Cut from the snapshot; bounded, and what is left out is said.
 */
import { createHash } from 'node:crypto';
import { repairCall } from './repair.js';

export const PRODUCTION_PARTS = ['acts', 'characters', 'inventory', 'metrics', 'economy', 'achievements'] as const;
export type ProductionPart = (typeof PRODUCTION_PARTS)[number];

/** The most characters of entries in one answer; the next entry starts a new page. */
export const PAGE_CHARS = 40_000;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted)
  : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/**
 * The version of a stored part, from its content. The app computes the same (`productionGuard.ts`) and refuses a write
 * whose mark is not the stored one; both sides pin one value in their tests.
 */
export function partMark(value: unknown): string {
  return createHash('sha1').update(JSON.stringify(sorted(value ?? null))).digest('hex').slice(0, 12);
}

export function productionPart(snapshot: unknown, gameId: string, part: ProductionPart, args: { id?: string; from?: number }): Rec {
  const s = isObj(snapshot) ? snapshot : {};
  const head = { gameId, part };
  const lost = (Array.isArray(s.unreadable) ? s.unreadable : []).filter(isObj)
    .find((u) => u.what === 'production' && (u.id === undefined || u.id === part));
  if (lost) {
    return { ...head, unreadable: String(lost.words), repair: repairCall(gameId, lost.repair, lost.id), note: 'What is stored can not be read: write it again from the game\'s files, without a mark.' };
  }
  const stored = isObj(s.production) ? s.production[part] : undefined;
  const whole = part === 'achievements' && isObj(stored) ? stored : undefined;
  const all = (Array.isArray(whole?.items) ? whole.items : Array.isArray(stored) ? stored : []) as unknown[];
  const mark = partMark(stored);
  if (stored === undefined) return { ...head, mark, total: 0, note: `No ${part} are stored.` };
  const wrap = (entries: unknown[]) => ({ [part]: whole ? { ...whole, items: entries } : entries });
  if (args.id !== undefined) {
    const one = all.filter((e) => isObj(e) && e.id === args.id);
    if (!one.length) throw new Error(`no entry "${args.id}" in ${part}. Its ids: ${all.map((e) => (isObj(e) ? String(e.id) : '?')).join(', ') || 'none'}`);
    return { ...head, mark, total: all.length, ...wrap(one), note: `1 of ${all.length}. setProduction replaces the whole part: read it without id before you write it back.` };
  }
  const from = Math.max(0, args.from ?? 0);
  const page: unknown[] = [];
  let size = 0;
  for (const e of all.slice(from)) {
    size += JSON.stringify(e).length;
    if (page.length && size > PAGE_CHARS) break;
    page.push(e);
  }
  const next = from + page.length;
  const paged = from > 0 || next < all.length;
  return {
    ...head, mark, total: all.length, ...wrap(page),
    ...(next < all.length ? { next } : {}),
    note: paged
      ? `Entries ${from + 1}-${next} of ${all.length}${next < all.length ? `; ${all.length - next} more with from: ${next}` : ''}. setProduction replaces the whole part: collect every page before you write it back, and check each page has this mark.`
      : `The whole part. To change it, write it back with setProduction and basedOn: { "${part}": "${mark}" }.`,
  };
}
