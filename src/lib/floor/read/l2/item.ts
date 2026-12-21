/** Server-only: the `item` pages: every row of the game's item catalog that is not a weapon (those open `weapon`). */
import { compact, trunc } from '../derive';
import { catalogEntities, gameCatalogs, obj } from './catalog';
import { asItem, type L2Entry } from './entry';
import type { L2Family } from './family';
import { claimsAbout, itemConflicts } from './rules/agree';
import { affixSlots, economyOf, figures, itemName, peersOfSlot, peerStats, slotOf, tooltipOf, usedIn } from './rules/item';
import { isReference, leadingNumber, num, readSteps, recordCtx, rollSteps, sourcesOf, text } from './rules/record';
import { siblingRows } from './rules/siblings';

const CATALOG = 'items';
const isItem = (e: { data?: unknown }): boolean => obj(e.data)?.type !== 'Weapon';

export const itemFamily: L2Family = {
  kinds: ['item'],
  index: (ctx) => (gameCatalogs(ctx.game).has(CATALOG)
    ? catalogEntities(CATALOG).filter(isItem).map((e) => ({ kind: 'item' as const, key: e.id, from: { node: CATALOG, id: e.id } }))
    : []),
  page(ctx, kind, key): L2Entry | null {
    if (kind !== 'item') return null;
    const r = recordCtx(ctx.game, CATALOG, key);
    if (!r || !isItem(r.entity)) return null;
    const { entity: e, data: d } = r;
    const { steps, icon } = readSteps(r);
    const reference = isReference(e);
    const base = obj(r.step('Base Type & Rarity')?.baseType);
    const own = obj(r.step('Attributes')?.identity);
    const rarity = text(d.rarity);
    const designed = text(base?.rarity) ?? text(own?.rarity);
    const type = text(d.type) ?? 'Item';
    const slot = slotOf(e);
    const same = peersOfSlot(e);
    const claims = claimsAbout(r, key);
    const conflicts = itemConflicts(claims);
    const guard = claims.filter((c) => c.topic === 'Protection');
    const peers = peerStats(e);
    const note = guard.length > 1 && guard[0].value !== guard[1].value ? `The written design gives this item ${guard[1].value} instead.` : undefined;
    const tooltip = tooltipOf(r);
    const links = usedIn(r);
    const item = asItem(`item/${key}`, compact({
      kind: 'item', l1: { node: CATALOG, id: e.id, name: itemName(e) }, title: itemName(e), type, slot, rarity,
      subtitle: trunc([rarity, type, slot].filter(Boolean).join(' \u00b7 '), 600), state: rollSteps(steps),
      itemLevel: num(base?.ilvl) ?? num(own?.itemLevel) ?? (reference ? leadingNumber(d.dropLevel) : undefined), requiredLevel: num(base?.requiredLevel) ?? num(own?.requiredLevel),
      description: text(d.description, 2000), tooltip, peers: peers ? compact({ ...peers, note }) : undefined, affixes: affixSlots(r, designed ?? rarity), economy: economyOf(r),
      steps, icon, links: links.length ? links : undefined, siblings: siblingRows(same, key, 'item', (x) => figures(x).slice(0, 2).map((f) => `${f.label} ${f.shown}`).join(' \u00b7 ') || text(obj(x.data)?.rarity), itemName),
      siblingsLabel: `Same slot: ${slot}`, conflicts: conflicts.length ? conflicts : undefined,
      origin: reference ? 'diablo1-ingest' : undefined, sources: sourcesOf(r, steps),
    }));
    return { kind: 'item', key, from: { node: CATALOG, id: e.id }, item };
  },
};
