/** Server-only: the `table` pages: affixes, loot tables, recipes, currencies, vendors, factions and status effects. */
import type { StoredRecord } from '@/lib/records/types';
import type { Sheet } from '@/lib/floor/model/l2/tableSheets';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { compact } from '../derive';
import { catalogEntities, gameCatalogs, obj } from './catalog';
import { asItem, type L2Entry } from './entry';
import type { L2Family } from './family';
import { linkConflicts, standingConflicts, statusConflicts } from './rules/agree';
import { affixSheet, affixTitle } from './rules/affix';
import { enemyName, lootSheet } from './rules/loot';
import { factionSheet, statusSheet } from './rules/people';
import { isReference, linkOf, namedIn, prose, readSteps, recordCtx, rollSteps, sourcesOf, TABLE_CATALOGS, type RecordCtx, type TableCatalog } from './rules/record';
import { currencySheet, recipeSheet, vendorSheet } from './rules/trade';

interface Built { sheet: Sheet; title?: string; subtitle?: string; links?: L2Link[]; conflicts?: string[] }

/** The catalog items a sheet links to, by id. */
const itemsIn = (x: readonly { ref?: { kind: string; key: string } }[] | undefined): string[] => (x ?? []).flatMap((d) => (d.ref && (d.ref.kind === 'item' || d.ref.kind === 'weapon') ? [d.ref.key] : []));

const BUILD: Readonly<Record<TableCatalog, (r: RecordCtx) => Built>> = {
  affixes(r) {
    const sheet = affixSheet(r);
    return { sheet, title: affixTitle(r.entity.name, r.data), subtitle: `${sheet.side === 'prefix' ? 'Prefix' : 'Suffix'} \u00b7 ${sheet.tiers.length} ${sheet.tiers.length === 1 ? 'tier' : 'tiers'}` };
  },
  'loot-tables'(r) {
    const { sheet, conflicts } = lootSheet(r);
    const links = [...(sheet.enemyRef ? linkOf({ ref: sheet.enemyRef }, 'Drops this loot') : []), ...(sheet.drops ?? []).flatMap((d) => linkOf(d, d.pct === undefined ? 'One of its drops' : `${d.pct}% of its drops`))];
    return { sheet, title: `${sheet.enemy} loot`, subtitle: `Loot table \u00b7 ${sheet.rank}`, links, conflicts: [...conflicts, ...linkConflicts(r, itemsIn(sheet.drops))] };
  },
  'crafting-recipes'(r) {
    const sheet = recipeSheet(r);
    const links = [...(sheet.output ? linkOf(sheet.output, 'What it makes') : []), ...sheet.inputs.flatMap((i) => (i.options ?? []).flatMap((o) => linkOf(o, `Fits as ${i.name}`)))];
    return { sheet, subtitle: `Recipe \u00b7 ${r.entity.categoryPath?.[0] ?? ''}`, links, conflicts: linkConflicts(r, itemsIn(sheet.output ? [sheet.output] : [])) };
  },
  currencies: (r) => ({ sheet: currencySheet(r), subtitle: 'Currency', links: namedIn(r, r.step('Balance')) }),
  vendors(r) {
    const sheet = vendorSheet(r);
    return { sheet, subtitle: 'Vendor', conflicts: [...linkConflicts(r, itemsIn(sheet.stock)), ...standingConflicts(r)], links: [...sheet.stock.flatMap((s) => linkOf(s, s.list === undefined ? 'Sold here, price not recorded' : `Sold for ${s.list} gold`)), ...namedIn(r, r.step('Reputation Modifiers')).filter((l) => l.kind === 'table')] };
  },
  factions(r) {
    const sheet = factionSheet(r);
    return { sheet, subtitle: 'Faction', conflicts: standingConflicts(r), links: sheet.members.flatMap((m) => linkOf(m, m.role)) };
  },
  'status-effects'(r) {
    const sheet = statusSheet(r);
    const src = (sheet.sources ?? []).flatMap((s) => linkOf(s, 'Applies it'));
    const more = namedIn(r, obj(r.step('Effect Logic')?.effect)).filter((l) => l.kind === 'table');
    return { sheet, subtitle: `Status effect \u00b7 ${sheet.family ?? ''}`, links: [...src, ...more], conflicts: statusConflicts(r) };
  },
};

/** The name in lists: a reference affix by the stat it changes, a loot table by its enemy (their row names are codes). */
const nameOf = (catalogId: string, e: StoredRecord): string =>
  catalogId === 'affixes' ? affixTitle(e.name, obj(e.data) ?? {}) : catalogId === 'loot-tables' ? `${enemyName(e)} loot` : e.name;

export const tableFamily: L2Family = {
  kinds: ['table'],
  index(ctx) {
    const have = gameCatalogs(ctx.game);
    return TABLE_CATALOGS.filter((c) => have.has(c)).flatMap((c) => catalogEntities(c).map((e) => ({ kind: 'table' as const, key: e.id, from: { node: c, id: e.id }, name: nameOf(c, e) })));
  },
  page(ctx, kind, key): L2Entry | null {
    if (kind !== 'table') return null;
    const have = gameCatalogs(ctx.game);
    const catalogId = TABLE_CATALOGS.find((c) => have.has(c) && catalogEntities(c).some((e) => e.id === key));
    const r = catalogId ? recordCtx(ctx.game, catalogId, key) : null;
    if (!r || !catalogId) return null;
    const b = BUILD[catalogId](r);
    const steps = readSteps(r);
    const links = (b.links ?? []).filter((l, i, a) => a.findIndex((x) => x.kind === l.kind && x.key === l.key) === i);
    const item = asItem(`table/${key}`, compact({
      kind: 'table', l1: { node: catalogId, id: key, name: r.entity.name }, title: b.title ?? r.entity.name, subtitle: b.subtitle,
      description: prose(r, r.data.description), state: rollSteps(steps), sheet: b.sheet, steps,
      links: links.length ? links : undefined, conflicts: b.conflicts?.length ? b.conflicts : undefined,
      origin: isReference(r.entity) ? 'diablo1-ingest' : undefined, sources: sourcesOf(r, steps),
    }));
    return { kind: 'table', key, from: { node: catalogId, id: key }, item };
  },
};
