/** The trading sheets: recipe, currency and vendor, read from their step artifacts. */
import type { CurrencySheet, RecipeSheet, VendorSheet } from '@/lib/floor/model/l2/tableSheets';
import { compact } from '../../derive';
import { arr, obj } from '../catalog';
import { claimsAbout, shelfOf } from './agree';
import { list, num, prose, refOf, text, type Json, type RecordCtx } from './record';

const words = (...x: (string | undefined)[]): string => x.filter(Boolean).join(' \u00b7 ');

export function recipeSheet(ctx: RecordCtx): RecipeSheet {
  const io = obj(ctx.step('Inputs & Output')?.io);
  const st = obj(ctx.step('Station & Skill')?.stationSkill);
  const cost = obj(ctx.step('Cost & Yield')?.costYield);
  const disc = obj(ctx.step('Discovery / Unlock')?.discovery);
  const out = obj(io?.output);
  const made = refOf(ctx, out?.itemRef);
  const life = num(out?.healLife);
  const mult = num(out?.baseMeleeMultiplier);
  const goldCost = num(cost?.goldCost) ?? num(io?.goldFee);
  const shelf = made.entity ? shelfOf(claimsAbout(ctx, made.entity.id)) : {};
  return compact({
    type: 'recipe' as const,
    inputs: list(io?.inputs).map((i) => {
      const options = arr(i.options).flatMap((o) => { const r = refOf(ctx, o); return r.name ? [compact({ name: r.name, ref: r.ref })] : []; });
      return compact({
        name: text(i.flavorName) ?? 'Ingredient', qty: num(i.quantity), what: words(text(i.itemSubtype), text(i.rarity)) || 'Material',
        from: prose(ctx, i.gatherSource)?.replace(/^./, (c) => c.toUpperCase()), options: options.length ? options : undefined,
      });
    }),
    output: out ? compact({
      name: text(out.flavorName) ?? made.name ?? ctx.entity.name, qty: num(out.quantity), what: words(text(out.rarity), text(out.itemSubtype) ?? text(out.itemType)) || undefined,
      effect: life !== undefined ? `Restores ${life} life` : mult !== undefined ? `Melee damage \u00d7${mult}, plus the bonus of the lens` : undefined, ref: made.ref,
    }) : undefined,
    gold: goldCost,
    station: st ? compact({ name: text(st.stationDisplayName) ?? 'Crafting station', tier: num(st.stationTier), skill: num(st.skillLevel), seconds: num(obj(st.channel)?.craftChannelSeconds) }) : undefined,
    worth: goldCost !== undefined && life !== undefined && shelf.price && shelf.life ? { cost: goldCost, life, shopPrice: shelf.price, shopLife: shelf.life } : undefined,
    unlock: text(disc?.trigger) ? compact({ how: text(disc?.trigger, 1000) as string, fallback: text(obj(disc?.fallbackPath)?.trigger, 1000)?.replace(/, without the tag\b/, ', before learning it') }) : undefined,
  });
}

const FLOW_WORDS: Readonly<Record<string, string>> = { 'kill-drop': 'Kills', 'quest-reward': 'Quest rewards', 'item-sell-back': 'Selling items', 'vendor-purchase': 'Buying from vendors', repair: 'Repairs', 'craft-fee': 'Crafting fees', 'crafting-fee': 'Crafting fees' };
/** What a line of a currency's ledger is, for a reader. */
export const flowName = (s: string): string => FLOW_WORDS[s] ?? s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function currencySheet(ctx: RecordCtx): CurrencySheet {
  const b = obj(ctx.step('Balance')?.balance);
  const flow = (v: unknown) => list(v).flatMap((l) => {
    const n = num(l.goldPerHour);
    return n === undefined ? [] : [compact({ name: flowName(text(l.line) ?? 'Other'), perHour: n, pct: num(l.sharePct), formula: prose(ctx, l.formula)?.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/ g\b/g, ' gold').replace(/(\d) (?=\d{3}\b)/g, '$1,'), why: prose(ctx, l.intent) })];
  }).sort((x, y) => y.perHour - x.perHour);
  const [inT, outT, net, imb] = [num(b?.faucetGoldPerHour), num(b?.sinkGoldPerHour), num(b?.netGoldPerHour), num(b?.imbalancePct)];
  const ref = obj(b?.reference);
  const glance = obj(obj(ctx.step('Concept Brief')?.economyAtAGlance) ?? obj(obj(ctx.step('Concept Brief')?.concept)?.economyAtAGlance));
  const orbs = list(obj(obj(ctx.step('Economy Rules')?.rules)?.craftingOrbs)?.orbs).flatMap((o) => {
    const w = num(o.dropWeightRelative);
    return w === undefined ? [] : [compact({ name: text(o.name) ?? 'Orb', effect: text(o.effect) ?? '', weight: w, perHour: num(o.expectedPerHour), oneEvery: text(o.oneEvery) })];
  });
  return compact({
    type: 'currency' as const,
    flow: inT !== undefined && outT !== undefined && net !== undefined && imb !== undefined ? compact({
      at: `One hour of play at area level ${num(ref?.areaLevel) ?? '?'}, ${num(ref?.clearRateKillsPerHour) ?? '?'} kills`,
      sources: flow(b?.faucetLedger), sinks: flow(b?.sinkLedger), inTotal: inT, outTotal: outT, net, imbalancePct: imb, bandPct: num(glance?.envelopePct),
    }) : undefined,
    orbs: orbs.length ? orbs : undefined,
  });
}

const pctText = (x: number): string => `${Math.round(x * 1000) / 10}%`;

function vendorRules(p: Json | undefined): VendorSheet['rules'] {
  if (!p) return [];
  const f = (k: string) => num(p[k]);
  const rows: (readonly [string, string | undefined, string])[] = [
    ['Buys from you at', f('sellFactor') !== undefined ? pctText(f('sellFactor') as number) : undefined, 'Share of the list price paid for anything you bring.'],
    ['Pays the caravan', f('vendorCostFactor') !== undefined ? pctText(f('vendorCostFactor') as number) : undefined, 'Share of the list price the vendor pays for its own stock.'],
    ['Keeps', f('marginPctOfList') !== undefined ? `${f('marginPctOfList')}%` : undefined, 'Margin, as a share of the list price.'],
    ['Restocks every', f('restockHours') !== undefined ? `${f('restockHours')} h` : undefined, 'Hours on the world clock, not hours of play.'],
    ['Repair', f('repairGoldPerValueGold') !== undefined ? `${f('repairGoldPerValueGold')} g` : undefined, 'Gold for each durability point, per gold of the item\u2019s list price.'],
    ['Buys back your last', f('buybackWindowItems') !== undefined ? `${f('buybackWindowItems')} items` : undefined, 'At the price the vendor paid you.'],
  ];
  return rows.flatMap(([label, value, note]) => (value ? [{ label, value, note }] : []));
}

export function vendorSheet(ctx: RecordCtx): VendorSheet {
  const hours = new Map(list(obj(obj(ctx.step('Economy Sim')?.economySim)?.affordability)?.rungs).map((r) => [text(r.base)?.split(/[ :]+/)[1], num(r.hoursOfIncome)]));
  const rows = list(obj(ctx.step('Inventory Pool')?.board)?.rows);
  const stock = rows.map((r) => {
    const { ref, name } = refOf(ctx, r.base);
    const need = text(r.standingRequirement)?.replace(/\s*\([^)]*\)/g, '');
    const id = text(r.base)?.split('::')[1];
    return compact({
      name: text(r.name) ?? name ?? 'Item', ref, rarity: text(r.rarity), itemLevel: num(r.itemLevel), qty: num(r.qtyPerCycle), list: num(r.listGold),
      cost: num(r.vendorCostGold), buys: num(r.sellInGold), repair: num(r.fullRepairGold), rotating: r.slot === 'rotating' ? true : undefined,
      needs: need && need !== 'none' ? need : undefined, hours: r.stackable === true ? undefined : hours.get(id),
    });
  });
  const ladder = list(obj(ctx.step('Reputation Modifiers')?.repMods)?.ladder);
  const standing = ladder.map((t) => {
    // Each price keeps its column: a missing one is `null`, so the other is not read as this good's.
    const prices = [num(t.priceItem1Gold) ?? null, num(t.priceItem5Gold) ?? null];
    return compact({
      tier: text(t.tier) ?? 'Tier', trade: typeof t.tradeAllowed === 'boolean' ? t.tradeAllowed : undefined, discountPct: num(t.discountPct),
      prices: prices.some((x) => x !== null) ? prices : [],
    });
  });
  // The ladder prices two goods by row id; their names come from the stock (a game without the item catalog has no row to ask).
  const goods = ['item-1', 'item-5'].flatMap((id) => { const r = rows.find((x) => x.base === `items::${id}`); return text(r?.name) ? [text(r?.name) as string] : []; });
  return compact({
    type: 'vendor' as const, stock, rules: vendorRules(obj(ctx.step('Pricing & Restock')?.pricing)),
    standing: standing.length ? standing : undefined, standingGoods: standing.length && goods.length === 2 ? goods : undefined,
  });
}
