/**
 * An item's page parts: the tooltip (written by the tooltip step, or composed from the catalog row and said to be so),
 * its figures against the items of the same slot, its affix slots, its price and power, and who uses it. A peer
 * comparison is a rank and a range over the counted peers, never a percentile: the largest slot has a handful of rows.
 */
import type { AffixFamily, ItemItem, PeerStat, TooltipLine } from '@/lib/floor/model/l2/item';
import type { L2Link } from '@/lib/floor/model/l2Base';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { compact } from '../../derive';
import { arr, catalogEntities, obj, stepArtifact } from '../catalog';
import { enemyName } from './loot';
import { isReference, leadingNumber, linkOf, list, num, refTo, text, type Json, type RecordCtx } from './record';

export interface Figure { label: string; shown: string; value?: number }

const D1_LABELS: Readonly<Record<string, string>> = { 'Armor Min': 'Lowest armour', 'Armor Max': 'Highest armour', 'Damage Min': 'Lowest damage', 'Damage Max': 'Highest damage', Value: 'Price', Armor: 'Armour' };

/** The figures on a row. A zero on a reference row means the field does not apply to that item, so it is left out. */
export function figures(e: StoredCatalogEntity): Figure[] {
  const ref = isReference(e);
  return list(obj(e.data)?.stats).flatMap((s) => {
    const label = text(s.label);
    const shown = typeof s.value === 'number' ? String(s.value) : text(s.value);
    if (!label || !shown) return [];
    const value = leadingNumber(shown);
    if (ref && value === 0) return [];
    return [{ label: D1_LABELS[label] ?? label, shown, ...(value !== undefined ? { value } : {}) }];
  });
}

/** A row's name in lists and on its page: reference rows that share one are told apart by the level they drop from. */
export function itemName(e: StoredCatalogEntity): string {
  const from = isReference(e) ? leadingNumber(obj(e.data)?.dropLevel) : undefined;
  const twins = from === undefined ? 0 : catalogEntities('items').filter((x) => x.name === e.name && x.id !== e.id).length;
  return twins ? `${e.name}, drops from level ${from}` : e.name;
}

export const slotOf = (e: StoredCatalogEntity): string => (text(obj(e.data)?.subtype) ?? text(obj(e.data)?.type) ?? 'Item').replace(/([a-z])([A-Z])/g, '$1 $2');
const typeOf = (e: StoredCatalogEntity): string => text(obj(e.data)?.type) ?? 'Item';

/** Items of the same slot and origin (a reference row is only compared with reference rows). */
export function peersOfSlot(e: StoredCatalogEntity): StoredCatalogEntity[] {
  return catalogEntities('items').filter((x) => typeOf(x) !== 'Weapon' && slotOf(x) === slotOf(e) && isReference(x) === isReference(e));
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function peerStats(e: StoredCatalogEntity): ItemItem['peers'] {
  const peers = peersOfSlot(e);
  if (peers.length < 2) return undefined;
  const all = peers.map((p) => ({ p, f: figures(p) }));
  const stats: PeerStat[] = [];
  const words: NonNullable<ItemItem['peers']>['words'] = [];
  for (const f of figures(e)) {
    const rows = all.flatMap(({ p, f: fs }) => { const hit = fs.find((x) => x.label === f.label); return hit ? [{ key: p.id, name: itemName(p), hit }] : []; });
    if (f.value === undefined) {
      words.push({ label: f.label, value: f.shown, same: rows.filter((r) => r.hit.shown === f.shown).length, of: rows.length });
      continue;
    }
    const pts = rows.flatMap((r) => (r.hit.value === undefined ? [] : [{ key: r.key, name: r.name, value: r.hit.value }]));
    if (pts.length < 2) continue;
    const v = pts.map((x) => x.value);
    stats.push({
      label: f.label, value: f.value, shown: f.shown, rank: 1 + v.filter((x) => x > (f.value as number)).length, of: v.length,
      ...(v.filter((x) => x === f.value).length > 1 ? { tied: true } : {}), min: Math.min(...v), max: Math.max(...v), median: median(v),
      points: pts.sort((a, b) => a.value - b.value),
    });
  }
  return stats.length || words.length ? { scope: slotOf(e), count: peers.length, stats, words } : undefined;
}

const ROLES: Readonly<Record<string, TooltipLine['role']>> = { implicit: 'implicit', prefix: 'prefix', suffix: 'suffix', unique: 'fixed', 'unique-rule': 'rule' };

export function tooltipOf(ctx: RecordCtx): ItemItem['tooltip'] {
  const d = ctx.data;
  const t = obj(ctx.step('Tooltip / Compare')?.tooltip);
  if (t && text(t.displayName)) {
    const affixes = list(t.affixes).flatMap((a): TooltipLine[] => (text(a.text) ? [{ role: ROLES[String(a.slot)] ?? 'affix', text: text(a.text) as string }] : []));
    const base = arr(t.statBlock).map(String).filter((x) => !/\(implicit\)|^Requires Level|^Stack size/i.test(x)).map((x): TooltipLine => ({ role: 'base', text: x.replace(/\s{2,}/g, ' ') }));
    const stack = num(t.stackSize);
    return compact({
      basis: 'designed' as const, name: text(t.displayName) as string, typeLine: text(t.typeLine)?.replace(' - ', ' \u00b7 ') ?? slotOf(ctx.entity), rarity: text(t.rarity),
      lines: [...base, ...affixes], flavour: text(t.description, 1500),
      footer: [
        text(arr(t.statBlock).map(String).find((x) => /^Requires Level/i.test(x))) ?? (num(t.requiredLevel) !== undefined ? `Requires level ${num(t.requiredLevel)}` : undefined),
        num(t.itemLevel) !== undefined ? `Item level ${num(t.itemLevel)}` : undefined,
        text(t.sockets) && !/^0/.test(String(t.sockets)) ? `Sockets: ${text(t.sockets)}` : undefined,
        stack && stack > 1 ? `Stacks to ${stack}` : undefined,
        text(t.vendorValue)?.split(/ - |\. | \u2014 /)[0],
      ].filter((x): x is string => !!x),
    });
  }
  const ref = isReference(ctx.entity);
  const effect = text(d.effect);
  const figs = figures(ctx.entity);
  const [lo, hi] = [figs.find((f) => f.label === 'Lowest armour'), figs.find((f) => f.label === 'Highest armour')];
  const range = lo && hi ? [{ label: 'Armour', shown: `${lo.shown} to ${hi.shown}` }] : [];
  const lines: TooltipLine[] = [
    ...[...range, ...figs.filter((f) => !range.length || (f !== lo && f !== hi))].map((f): TooltipLine => ({ role: 'base', text: /^[+-]/.test(f.shown) ? `${f.shown} ${f.label}` : `${f.label} ${f.shown}` })),
    ...(effect ? [{ role: 'effect' as const, text: effect }] : []),
    ...list(d.affixes).flatMap((a): TooltipLine[] => (text(a.stat) ? [compact({ role: 'affix' as const, text: text(a.stat) as string, name: text(a.name) })] : [])),
  ];
  const need = (['Strength', 'Magic', 'Dexterity'] as const).flatMap((k) => { const n = leadingNumber(d[`required${k}`]); return n ? [`${n} ${k}`] : []; });
  const id = obj(ctx.step('Attributes')?.identity);
  return compact({
    basis: ref ? 'reference' as const : 'catalog' as const, name: text(id?.itemName) ?? ctx.entity.name, typeLine: [text(d.rarity), slotOf(ctx.entity)].filter(Boolean).join(' '), rarity: text(d.rarity),
    lines, flavour: text(id?.flavour, 1500) ?? text(d.description, 1500), footer: need.length ? [`Requires ${need.join(', ')}`] : undefined,
  });
}

const FAMILY = (k: string): string => k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export function affixSlots(ctx: RecordCtx, rarity: string | undefined): ItemItem['affixes'] {
  const a = obj(ctx.step('Affixes')?.affixes);
  if (!a) return undefined;
  const roll = obj(a.thisRoll);
  const budget = obj(obj(a.budget)?.[text(roll?.rarity) ?? rarity ?? '']) ?? obj(a.budget);
  const [mp, ms] = [num(budget?.maxPrefix), num(budget?.maxSuffix)];
  const families: AffixFamily[] = Object.entries(obj(a.tierTable) ?? {}).flatMap(([k, v]) => {
    const f = obj(v);
    const tiers = list(f?.tiers).flatMap((t) => {
      const [o, lo, hi] = [num(t.ilvlReq), num(t.valueMin), num(t.valueMax)];
      return o === undefined || lo === undefined || hi === undefined ? [] : [compact({ tier: text(t.tier) ?? 'Tier', opensAt: o, min: lo, max: hi, weight: num(t.tierWeight) })];
    });
    return tiers.length ? [compact({ name: FAMILY(k), slot: text(f?.slot) ?? 'affix', unit: text(obj(f?.anchor)?.unit, 40), tiers: tiers.sort((x, y) => x.opensAt - y.opensAt) })] : [];
  });
  const fixed = num(roll?.fixedModCount);
  if (fixed !== undefined) return { fixed, families };
  if (mp === 0 && ms === 0) return { none: `${text(obj(a.budget)?.rarity) ?? rarity ?? 'This'} items of this kind carry no affixes. The whole effect is its use.`, families };
  return compact({
    prefix: mp !== undefined ? { used: num(roll?.prefixCount) ?? 0, max: mp } : undefined,
    suffix: ms !== undefined ? { used: num(roll?.suffixCount) ?? 0, max: ms } : undefined, families,
  });
}

const POWER_TERM = (s: string): string => s.replace(/\s*\([^)]*\)\s*$/, '').replace(/^(implicit|prefix|suffix|fixed|rule-changing)\b:?\s*/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

export function economyOf(ctx: RecordCtx): ItemItem['economy'] {
  const e = obj(ctx.step('Economy')?.economy) ?? obj(ctx.step('Attributes')?.economy);
  if (!e) return undefined;
  const al = e.allocation;
  const split = Array.isArray(al)
    ? list(al).flatMap((x) => { const n = num(x.points); return n === undefined ? [] : [{ label: POWER_TERM(text(x.term) ?? 'Part'), value: n }]; })
    : Object.entries(obj(al) ?? {}).flatMap(([k, v]) => { const n = num(v); return n === undefined ? [] : [{ label: POWER_TERM(k), value: n }]; });
  const sell = num(e.vendorSell) ?? num(obj(e.vendor)?.sell) ?? num(obj(e.vendor)?.sellGold);
  return compact({ value: num(e.baseValue) ?? num(e.value), sell, power: num(e.powerScore), pricePerPower: num(e.pricePowerRatio), split });
}

const mentions = (rows: Json[], field: string, id: string): Json | undefined => rows.find((r) => typeof r[field] === 'string' && new RegExp(`(^|::)${id}\\b(?!-)`).test(r[field] as string));

/** Who hands this item out, sells it, or takes it as an ingredient: read from those records' own steps. */
export function usedIn(ctx: RecordCtx): L2Link[] {
  const id = ctx.entity.id;
  const out: L2Link[] = [];
  const body = (cat: string, key: string, step: string) => obj(stepArtifact(cat, key, step)?.data);
  const each = (cat: string) => (ctx.catalogs.has(cat) ? catalogEntities(cat) : []);
  for (const t of each('loot-tables')) {
    const b = body('loot-tables', t.id, 'Item Base Links');
    const r = mentions(list(obj(b?.basePool)?.rows), 'itemId', id) ?? mentions(list(obj(b?.itemLinks)?.entries), 'itemId', id);
    const w = num(r?.weightOfAllDrops) ?? num(r?.weight);
    if (r) out.push(...linkOf(refTo(ctx, 'loot-tables', t.id), w !== undefined ? `Drops from ${enemyName(t)}: ${w}% of its drops` : `Drops from ${enemyName(t)}`));
  }
  for (const v of each('vendors')) {
    const r = mentions(list(obj(body('vendors', v.id, 'Inventory Pool')?.board)?.rows), 'base', id);
    if (r) out.push(...linkOf(refTo(ctx, 'vendors', v.id), `Sold here for ${num(r.listGold) ?? '?'} gold`));
  }
  for (const c of each('crafting-recipes')) {
    const io = obj(body('crafting-recipes', c.id, 'Inputs & Output')?.io);
    if (list(io?.inputs).some((i) => arr(i.options).some((o) => o === `items::${id}`))) out.push(...linkOf(refTo(ctx, 'crafting-recipes', c.id), 'Used as an ingredient'));
    if (text(obj(io?.output)?.itemRef) === `items::${id}`) out.push(...linkOf(refTo(ctx, 'crafting-recipes', c.id), 'Made by this recipe'));
  }
  return out;
}
