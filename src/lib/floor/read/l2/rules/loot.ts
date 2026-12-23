/** A loot table's sheet: the catalog row (chance, rarity odds, bonus gold), the worked design when it is written, what drops. */
import type { LootSheet } from '@/lib/floor/model/l2/tableSheets';
import type { StoredRecord } from '@/lib/records/types';
import { arr, catalogEntities, obj } from '../catalog';
import { list, num, refOf, refTo, text, type Json, type RecordCtx } from './record';

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'] as const;
const CLASS_WORDS: Readonly<Record<string, string>> = {
  weaponPct: 'Weapons', armourPct: 'Armour', accessoryPct: 'Accessories', currencyPct: 'Currency', gemPct: 'Gems', questPct: 'Quest items', consumablePct: 'Consumables',
};
const pct = (x: number): number => Math.round(x * 10000) / 100;

const oddsOf = (w: unknown): { name: string; pct: number }[] => {
  const n = arr(w).map((x) => num(x) ?? 0);
  const sum = n.reduce((a, b) => a + b, 0);
  return sum > 0 ? RARITIES.map((name, i) => ({ name, pct: pct((n[i] ?? 0) / sum) })) : [];
};
const rank = (e: StoredRecord): string => e.categoryPath?.[1] ?? 'Enemy';
export const enemyName = (e: StoredRecord): string => text(obj(e.data)?.archetypeName) ?? e.name;

/** `lt-MeleeGrunt` and `bestiary-melee-grunt` name one enemy: the same letters, spelled two ways. */
const enemyKey = (id: string): string => id.replace(/^(?:lt|bestiary)-/, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
/** The enemy a loot table belongs to, when the game has it. */
const enemyOfTable = (tableId: string): string | undefined =>
  (tableId.startsWith('lt-') ? catalogEntities('bestiary').find((e) => e.id.startsWith('bestiary-') && enemyKey(e.id) === enemyKey(tableId))?.id : undefined);

function sources(ctx: RecordCtx): LootSheet['sources'] {
  const counts = obj(obj(ctx.step('Drop Generation')?.dropGen)?.dropCount);
  const dist = obj(obj(ctx.step('Rarity Odds')?.rarityOdds)?.sourceRarityDistributions);
  const out = ([['normal', 'Normal enemy'], ['magic', 'Magic enemy'], ['rare', 'Rare enemy']] as const).flatMap(([k, name]) => {
    const c = obj(counts?.[`${k}_source`]);
    const chance = num(c?.dropChance);
    const per = num(c?.avgItemsPerKill);
    if (chance === undefined || per === undefined) return [];
    const o = obj(dist?.[`${k}_source`]);
    const odds = (['normal', 'magic', 'rare', 'unique'] as const).flatMap((r) => { const v = num(o?.[r]); return v === undefined ? [] : [{ name: r.charAt(0).toUpperCase() + r.slice(1), pct: v }]; });
    return [{ name, dropChance: pct(chance), perKill: per, count: String(c?.countOnDrop ?? '1').split(' (')[0], ...(odds.length ? { odds } : {}) }];
  });
  return out.length ? out : undefined;
}

/** What drops: the design's weighted base list, or the hand-picked entries of a signature table. */
export function dropRows(ctx: RecordCtx, body: Json | undefined): NonNullable<LootSheet['drops']> {
  const rows = list(obj(body?.basePool)?.rows).flatMap((r) => {
    const w = num(r.weightOfAllDrops);
    if (w === undefined) return [];
    const { ref, name } = refOf(ctx, r.itemId);
    const lvl = num(r.dropLevel);
    return [{ name: name ?? text(r.baseType) ?? 'Item', pct: w, ...(ref ? { ref } : {}), sub: [text(r.subType), lvl !== undefined ? `from level ${lvl}` : undefined].filter(Boolean).join(' \u00b7 ') || undefined }];
  });
  const entries = list(obj(body?.itemLinks)?.entries);
  const sum = entries.reduce((a, e) => a + (num(e.weight) ?? 0), 0);
  const picks = sum > 0 ? entries.map((e) => {
    const { ref, name } = refOf(ctx, e.itemId);
    return { name: e.itemId ? name ?? 'Item' : 'Nothing', pct: pct((num(e.weight) ?? 0) / sum), ...(ref ? { ref } : {}), ...(text(e.note) ? { note: text(e.note) } : {}) };
  }) : [];
  return [...rows, ...picks].sort((a, b) => b.pct - a.pct).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as typeof r);
}

function perHour(ctx: RecordCtx): LootSheet['perHour'] {
  const b = obj(ctx.step('Balance / Drop Sim')?.balance);
  const led = obj(b?.dropLedger);
  const kills = num(b?.killsPerHour);
  const items = num(led?.totalDropsPerHour);
  const gear = obj(led?.gearByRarity);
  const cur = obj(led?.currencySplit);
  if (kills === undefined || items === undefined) return undefined;
  const lines = ([['Normal gear', gear?.normal], ['Magic gear', gear?.magic], ['Rare gear', gear?.rare], ['Unique gear', gear?.unique], ['Gold piles', cur?.goldRollsPerHour], ['Crafting orbs', cur?.orbRollsPerHour], ['Consumables', led?.consumablesPerHour]] as const)
    .flatMap(([name, v]) => { const n = num(v); return n === undefined ? [] : [{ name, value: n }]; });
  const target = num(b?.tierTarget);
  return { kills, items, lines, ...(target !== undefined ? { rareTarget: target } : {}) };
}

export function lootSheet(ctx: RecordCtx): { sheet: LootSheet; conflicts: string[] } {
  const d = ctx.data;
  const enemy = enemyName(ctx.entity);
  const enemyId = enemyOfTable(ctx.entity.id);
  const enemyRef = enemyId ? refTo(ctx, 'bestiary', enemyId).ref : undefined;
  const chance = pct(num(d.dropChance) ?? 0);
  const src = sources(ctx);
  const classesRaw = obj(obj(ctx.step('Drop Generation')?.dropGen)?.itemClassWeights);
  const classes = classesRaw ? Object.entries(CLASS_WORDS).flatMap(([k, name]) => { const v = num(classesRaw[k]); return v ? [{ name, pct: v }] : []; }) : [];
  const drops = dropRows(ctx, ctx.step('Item Base Links'));
  const money = classes.find((c) => c.name === 'Currency');
  if (money && drops.length) { drops.push({ name: 'Gold or a crafting orb', pct: money.pct }); drops.sort((a, b) => b.pct - a.pct); }
  const pity = obj(obj(ctx.step('Magic Find & Smart Loot')?.magicFind)?.pity);
  const [threshold, ramp, cap] = [num(pity?.threshold), num(pity?.rampPerDryKill), num(pity?.cap)];
  const hour = perHour(ctx);
  const conflicts: string[] = [];
  if (src && src[0].dropChance !== chance) conflicts.push(`The catalog row says ${chance}% of kills drop something and grades drops Common to Legendary. The worked design says ${src[0].dropChance}% for a normal enemy and grades them Normal to Unique.`);
  const nothing = drops.find((x) => x.name === 'Nothing');
  if (nothing && Math.round(100 - nothing.pct) !== Math.round(chance)) conflicts.push(`The catalog row says ${chance}% of kills drop something. The list of drops says ${Math.round((100 - nothing.pct) * 100) / 100}%.`);
  return {
    conflicts,
    sheet: {
      type: 'loot', enemy, rank: rank(ctx.entity), ...(enemyRef ? { enemyRef } : {}),
      base: { dropChance: chance, odds: oddsOf(d.rarityWeights), ...(num(d.bonusGold) !== undefined ? { bonusGold: num(d.bonusGold) } : {}) },
      ...(src ? { sources: src } : {}), ...(drops.length ? { drops } : {}), ...(classes.length ? { classes } : {}), ...(hour ? { perHour: hour } : {}),
      ...(threshold !== undefined && ramp !== undefined && cap !== undefined ? { dryStreak: { threshold, ramp, cap } } : {}),
      tables: catalogEntities('loot-tables').map((e) => {
        const o = oddsOf(obj(e.data)?.rarityWeights);
        return { key: e.id, name: enemyName(e), rank: rank(e), dropChance: pct(num(obj(e.data)?.dropChance) ?? 0), top: Math.round(((o[3]?.pct ?? 0) + (o[4]?.pct ?? 0)) * 100) / 100 };
      }),
    },
  };
}
