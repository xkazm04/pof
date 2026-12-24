/**
 * Server-only: the records the owner hands to a thought (`docs/architecture/dispatch.md`, "Records handed over").
 *
 * The page sends ids; the room is read again here and every id must be one of its rows now, else the whole thought is
 * refused. What is stored (name, what is open) comes from this read, never from the page. The read also says which
 * write reports on these records, so the worker is never sent to one that would replace more than it was given.
 */
import type { ThoughtRecords, ThoughtRecordsAsk, ThoughtReportWay } from '@pof-std/contracts';
import { notThereNow } from '@/lib/dispatch/handOverWords';
import { readLoreHandOver } from '@/lib/dispatch/loreHandOver';
import { openOn } from '@/lib/dispatch/recordOpen';
import { LORE_ROOM } from '@/lib/floor/loreEntry';
import { ASSET_ROOM } from '@/lib/floor/read/assetFiles';
import { partIn, partsOfPage, partValue } from '@/lib/floor/parts';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { ownRoom } from '@/lib/floor/read/ownRecords';
import { LORE_BROKEN, loreBroken, storedLore } from '@/lib/floor/read/sources';
import type { FloorL1 } from '@/lib/floor/types';
import { stepSlug } from '@/lib/floor/url';
import { err, ok, type Result } from '@/types/result';

type Way = { report: ThoughtReportWay; collection?: string; steps?: Record<string, string> };

/** The write that changes these rows' state, chosen in the order `buildL1` chooses the room's own source. */
function reportWay(game: FloorGame, room: string, shown: FloorL1, ids: readonly string[]): Way {
  const own = ownRoom(game, room);
  if (own) {
    const { id, parts } = own.collection;
    return { report: 'records', collection: id, ...(parts.length ? { steps: Object.fromEntries(parts.map((p) => [p.id, p.label.slice(0, 120)])) } : {}) };
  }
  if (room === ASSET_ROOM) return { report: 'assets' };
  const prod = game.snapshot?.production;
  if (!prod) return { report: 'none' };
  const all = (of: readonly { id: string }[] | undefined) => !!of?.length && ids.every((i) => of.some((x) => x.id === i));
  if (prod.inventory.some((g) => g.id === room)) return { report: 'inventory' };
  if (room === 'characters' && prod.characters.length) return { report: 'characters' };
  if (room === 'acts' && shown.kindHint === 'story' && prod.acts.length) return { report: 'acts' };
  if (room === 'achievements' && prod.achievements) return { report: 'achievements' };
  if (room === 'economy' && all(prod.economy)) return { report: 'economy' };
  return { report: 'none' };
}

type OnPage = Pick<ThoughtRecords, 'page' | 'step' | 'part'>;

const sendAgain = 'Open the record again and send from there; nothing was sent';

/**
 * A thought about ONE record: the page it is read on (the one the owner looks at, else the record's first) and, when
 * the address named them, the step and the part of it. A page, step or part the record does not have now refuses the
 * thought, and so does a part whose id is only a position and whose name changed.
 */
function onPage(game: FloorGame, ask: ThoughtRecordsAsk, id: string, name: string): Result<OnPage, string> {
  const pages = buildL2Index(game)[ask.room]?.[id] ?? [];
  const page = ask.page
    ? pages.find((p) => p.kind === ask.page!.kind && p.key === ask.page!.key)
    : pages.find((p) => p.kind !== 'dimension');
  if (ask.page && !page) return err(`the page you were on is not a page of "${name}" now. Open the record again and send from there; nothing was sent`);
  if (!ask.step && !ask.part) return ok(page ? { page } : {});
  const item: unknown = page && buildL2Page(game, page.kind, page.key)?.item;
  const found: OnPage = page ? { page } : {};
  if (ask.step) {
    const steps = (item as { steps?: { name?: unknown }[] } | undefined)?.steps ?? [];
    const step = steps.find((x): x is { name: string } => typeof x.name === 'string' && stepSlug(x.name) === ask.step);
    if (!step) return err(`"${name}" has no step "${ask.step}" now. ${sendAgain}`);
    found.step = { slug: ask.step, name: step.name.slice(0, 200) };
  }
  if (ask.part) {
    const part = partIn(partsOfPage(item), partValue(ask.part));
    if (!part || (part.positional && ask.part.name !== part.name)) {
      return err(`"${name}" has no "${ask.part.name ?? ask.part.id}" now. ${sendAgain}`);
    }
    found.part = { type: part.type, id: part.id, name: part.name, ...(part.detail ? { detail: part.detail } : {}) };
  }
  return ok(found);
}

/** What a thought about these records stores, or the sentence that refuses it. Reads only. */
export function readHandOver(gameId: string, ask: ThoughtRecordsAsk): Result<ThoughtRecords, string> {
  const game = floorGame(gameId);
  if (!game.ok) return err(game.error.error);
  const ids = ask.items.map((i) => i.id);
  const twice = ids.find((id, n) => ids.indexOf(id) !== n);
  if (twice !== undefined) return err(`the record ${JSON.stringify(twice)} is in the list twice; nothing was sent`);
  // The lore room holds entries of the lore, not rows. Without lore, a game's stored catalog of that name is read as any room.
  const stored = ask.room === LORE_ROOM ? storedLore(game.data) : undefined;
  if (stored) return readLoreHandOver(stored.lore, ask);
  const shown = buildL1(game.data, ask.room);
  if (!shown?.rows.length) {
    if (ask.room === LORE_ROOM && loreBroken(game.data)) return err(`${LORE_BROKEN} Nothing was sent`);
    return err(`there is no room "${ask.room}" with records in this game now; nothing was sent`);
  }
  const rows = new Map(shown.rows.map((r) => [r.id, r]));
  const gone = ask.items.filter((i) => !rows.has(i.id));
  if (gone.length) return err(notThereNow(shown.title, gone));
  if (ask.step && ids.length !== 1) return err('a step belongs to one record, and more than one is in the list; nothing was sent');
  if (ask.part && ids.length !== 1) return err('a part belongs to one record, and more than one is in the list; nothing was sent');
  const where = ids.length === 1 ? onPage(game.data, ask, ids[0], rows.get(ids[0])!.name || ids[0]) : ok<OnPage>({});
  if (!where.ok) return where;
  return ok({
    ...where.data,
    room: ask.room, roomName: shown.title.slice(0, 120), ...(ask.filter ? { filter: ask.filter } : {}),
    ...reportWay(game.data, ask.room, shown, ids),
    items: ids.map((id) => {
      const row = rows.get(id)!;
      return { id, name: row.name.slice(0, 200) || id, open: openOn(row, shown.facets) };
    }),
  });
}
