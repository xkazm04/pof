/**
 * Server-only: what every record of the game says about one item, side by side. A price, a level or an effect is
 * written on the item's row, in its design, on a vendor's shelf, in a recipe and in a loot table; where two of them
 * differ, both ends of the link say so ("Sources disagree") and nothing is chosen. Only catalogs of the game count:
 * a record the reader cannot open is no witness.
 */
import { arr, catalogEntities, obj, stepArtifact } from '../catalog';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { economyOf, figures } from './item';
import { enemyName } from './loot';
import { leadingNumber, list, num, recordCtx, text, type Json, type RecordCtx } from './record';

export interface Claim {
  topic: string;
  value: string;
  /** Where it stands, as the end of a sentence: "in the catalog row", "at Wandering Merchant". */
  where: string;
  /** The linked record that says it (`vendors::...`); absent for the item's own sources. */
  at?: string;
  /** Why the difference is meant, when the design says so. */
  because?: string;
}

const ROW = 'in the catalog row';
const DESIGN = 'in the written design';
const gold = (n: number | undefined): string | undefined => (n === undefined ? undefined : `${n} gold`);
const life = (n: number | undefined): string | undefined => (n === undefined ? undefined : `${n} life`);
const level = (n: number | undefined): string | undefined => (n === undefined ? undefined : String(n));
const body = (cat: string, id: string, step: string): Json | undefined => obj(stepArtifact(cat, id, step)?.data);
const pointsAt = (v: unknown, id: string): boolean => typeof v === 'string' && new RegExp(`^(?:items::)?${id}(?![\\w-])`).test(v);

/** Claims from one source; a fact it does not state is left out. */
const say = (where: string, facts: readonly (readonly [string, string | undefined])[], at?: string, because?: Readonly<Record<string, string | undefined>>): Claim[] =>
  facts.flatMap(([topic, value]) => (value === undefined ? [] : [{ topic, value, where, ...(at ? { at } : {}), ...(because?.[topic] ? { because: because[topic] } : {}) }]));

const listed = (x: readonly string[], most = 3): string => {
  const head = x.length > most ? [...x.slice(0, most), `${x.length - most} more`] : [...x];
  return head.length < 2 ? head.join('') : `${head.slice(0, -1).join(', ')} and ${head[head.length - 1]}`;
};

/** How well the item protects: the row's figure, and the written design's, which may be of another kind. */
function defence(r: RecordCtx): { row?: string; design?: string } {
  const row = figures(r.entity).find((f) => f.label === 'Armor' || f.label === 'Armour')?.value;
  const lines = arr(obj(r.step('Tooltip / Compare')?.tooltip)?.statBlock).map(String);
  const m = lines.map((x) => /^(Armour|Evasion|Energy Shield)(?: Rating)? (\d+)/.exec(x)).find(Boolean);
  return { ...(row !== undefined ? { row: `${row} armour` } : {}), ...(m ? { design: `${m[2]} ${m[1].toLowerCase()}` } : {}) };
}

function ownClaims(r: RecordCtx): Claim[] {
  const base = obj(r.step('Base Type & Rarity')?.baseType);
  const own = obj(r.step('Attributes')?.identity);
  const tip = obj(r.step('Tooltip / Compare')?.tooltip);
  const use = obj(obj(r.step('Damage / Implicit')?.damage)?.onUseEffect) ?? obj(r.step('Damage / Implicit')?.onUseEffect);
  const eco = economyOf(r);
  const guard = defence(r);
  const heal = figures(r.entity).find((f) => f.label === 'Heal');
  const rowBonus = list(r.data.affixes).flatMap((a) => text(a.stat) ?? []);
  const madeBonus = list(tip?.affixes).filter((a) => a.slot !== 'implicit' && a.slot !== 'unique-rule').flatMap((a) => text(a.text) ?? []);
  const bonus = rowBonus.length && madeBonus.length && !rowBonus.some((x) => madeBonus.includes(x));
  return [
    ...say(ROW, [['Name', r.entity.name], ['Rarity', text(r.data.rarity)], ['Protection', guard.row], ['Restores', life(heal?.value)], ['Bonuses', bonus ? listed(rowBonus) : undefined]]),
    ...say(DESIGN, [
      ['Name', text(tip?.displayName) ?? text(own?.itemName)], ['Rarity', text(base?.rarity) ?? text(own?.rarity)], ['Protection', guard.design], ['Restores', life(num(use?.healLife))],
      ['Bonuses', bonus ? listed(madeBonus) : undefined], ['Price', gold(eco?.value)], ['Sells for', gold(eco?.sell)],
      ['Item level', level(num(base?.ilvl) ?? num(own?.itemLevel))], ['Needs level', level(num(base?.requiredLevel) ?? num(own?.requiredLevel))],
    ]),
    ...say('in its attributes', [['Price', gold(num(obj(r.step('Attributes')?.stats)?.Value) || undefined)]]),
  ];
}

function vendorClaims(v: StoredCatalogEntity, id: string): Claim[] {
  const r = list(obj(body('vendors', v.id, 'Inventory Pool')?.board)?.rows).find((x) => pointsAt(x.base, id));
  return r ? say(`at ${v.name}`, [['Price', gold(num(r.listGold))], ['Sells for', gold(num(r.sellInGold))], ['Item level', level(num(r.itemLevel))], ['Needs level', level(num(r.requiredLevel))], ['Rarity', text(r.rarity)]], `vendors::${v.id}`) : [];
}

function recipeClaims(c: StoredCatalogEntity, id: string): Claim[] {
  const out = obj(obj(body('crafting-recipes', c.id, 'Inputs & Output')?.io)?.output);
  if (!pointsAt(out?.itemRef, id)) return [];
  const times = num(out?.qualityMultiplier);
  return say(`in the recipe \u201C${c.name}\u201D`, [['Restores', life(num(out?.healLife))], ['Price', gold(num(obj(body('crafting-recipes', c.id, 'Cost & Yield')?.costYield)?.rowValueGold))]], `crafting-recipes::${c.id}`,
    { Restores: times !== undefined ? `The recipe means it: the bench makes the same flask ${times} times as strong.` : undefined });
}

function lootClaims(t: StoredCatalogEntity, id: string): Claim[] {
  const r = list(obj(body('loot-tables', t.id, 'Item Base Links')?.basePool)?.rows).find((x) => pointsAt(x.itemId, id));
  return r ? say(`in ${enemyName(t)} loot`, [['Item level', level(num(r.dropLevel))]], `loot-tables::${t.id}`) : [];
}

/** Everything the game's records say about one item (weapons included). */
export function claimsAbout(ctx: RecordCtx, id: string): Claim[] {
  const r = recordCtx(ctx.game, 'items', id);
  if (!r) return [];
  const each = (cat: string) => (ctx.catalogs.has(cat) ? catalogEntities(cat) : []);
  return [...ownClaims(r), ...each('vendors').flatMap((v) => vendorClaims(v, id)), ...each('crafting-recipes').flatMap((c) => recipeClaims(c, id)), ...each('loot-tables').flatMap((t) => lootClaims(t, id))];
}

/** Two or more values of one topic are read as a list of who says what. */
/** What the item itself says it costs and restores, without the records that link to it. */
export function shelfOf(claims: readonly Claim[]): { price?: number; life?: number } {
  const own = (topic: string) => leadingNumber(claims.find((c) => c.topic === topic && !c.at)?.value);
  const [price, life] = [own('Price'), own('Restores')];
  return { ...(price !== undefined ? { price } : {}), ...(life !== undefined ? { life } : {}) };
}

const and = (x: readonly string[]): string => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);

function sentence(topic: string, claims: readonly Claim[]): string {
  const values = [...new Set(claims.map((c) => c.value))];
  const why = claims.find((c) => c.because)?.because;
  return `${topic}: ${values.map((v) => `${v} ${and([...new Set(claims.filter((c) => c.value === v).map((c) => c.where))])}`).join('; ')}.${why ? ` ${why}` : ''}`;
}

/** The item's own page: one line for each fact on which its sources differ. */
export function itemConflicts(claims: readonly Claim[]): string[] {
  return [...new Set(claims.map((c) => c.topic))].flatMap((topic) => {
    const of = claims.filter((c) => c.topic === topic);
    return new Set(of.map((c) => c.value)).size > 1 ? [sentence(topic, of)] : [];
  });
}

/** The other end of the link: where this record (`at`) says something else about its items than they do; one line per fact. */
export function linkConflicts(ctx: RecordCtx, itemIds: readonly string[]): string[] {
  const at = `${ctx.catalogId}::${ctx.entity.id}`;
  const lines = new Map<string, string[]>();
  for (const id of new Set(itemIds)) {
    const claims = claimsAbout(ctx, id);
    const name = claims.find((c) => c.topic === 'Name')?.value ?? 'Item';
    for (const mine of claims.filter((c) => c.at === at)) {
      const others = claims.filter((c) => c.topic === mine.topic && c.at !== at && c.value !== mine.value);
      if (!others.length) continue;
      const theirs = [...new Set(others.map((c) => c.value))].map((v) => `${v} ${and([...new Set(others.filter((c) => c.value === v).map((c) => c.where.replace(/^in the (?=catalog row|written design)/, 'in its ')))])}`);
      const line = `${name} is ${mine.value} here, ${and(theirs)}`;
      lines.set(mine.topic, [...(lines.get(mine.topic) ?? []), line + (mine.because ? `. ${mine.because.replace('The recipe', 'This recipe').replace(/\.$/, '')}` : '')]);
    }
  }
  return [...lines].map(([topic, l]) => `${topic}: ${l.join('; ')}.`);
}

/** What an ability says about the lasting effect it applies, against the effect's own design. */
export function statusConflicts(ctx: RecordCtx): string[] {
  if (!ctx.catalogs.has('spellbook')) return [];
  const mine = obj(ctx.step('Effect Logic')?.effect);
  if (!mine) return [];
  return catalogEntities('spellbook').flatMap((s) => {
    const a = obj(body('spellbook', s.id, 'Applies Status')?.appliedStatus);
    if (a?.statusId !== `status-effects::${ctx.entity.id}`) return [];
    const reach = leadingNumber(/range (\d+) cm/.exec(String(obj(mine.crossReferences)?.sourceAbility ?? ''))?.[1]);
    const range = num(obj(body('spellbook', s.id, 'Targeting')?.targeting)?.range);
    return ([['Lasts', num(mine.duration), num(a.duration), ' s'], ['Ticks every', num(mine.period), num(a.period), ' s'], ['Strength', num(mine.magnitude), num(a.magnitude), ''], [`Reach of ${s.name}`, reach, range, ' cm']] as const)
      .flatMap(([topic, x, y, unit]) => (x === undefined || y === undefined || x === y ? [] : [`${topic}: ${x}${unit} here; ${y}${unit} in ${s.name}.`]));
  });
}

/** A vendor's prices by standing against the ranks of the faction that sets them; read from either end. */
export function standingConflicts(ctx: RecordCtx): string[] {
  if (!ctx.catalogs.has('vendors') || !ctx.catalogs.has('factions')) return [];
  const vendor = ctx.catalogId === 'vendors';
  return catalogEntities(vendor ? 'factions' : 'vendors').flatMap((other) => {
    const [v, f] = vendor ? [ctx.entity, other] : [other, ctx.entity];
    const mods = body('vendors', v.id, 'Reputation Modifiers');
    if (!mods || !JSON.stringify(mods).includes(`factions::${f.id}`)) return [];
    const ranks = list(body('factions', f.id, 'Standing & Rep Tiers')?.tiers);
    return list(obj(mods.repMods)?.ladder).flatMap((t) => {
      const r = ranks.find((x) => x.tier === t.tier);
      const [a, b] = [num(t.discountPct) ?? 0, num(r?.discountPct) ?? 0];
      return !r || a === b ? [] : [`Discount at ${String(t.tier)}: ${vendor ? a : b}% here; ${vendor ? b : a}% at ${other.name}.`];
    });
  });
}
