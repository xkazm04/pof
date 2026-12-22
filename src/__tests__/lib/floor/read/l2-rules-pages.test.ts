/**
 * The `item` and `table` families over the code seeds and an empty studio database: every page is built and parses,
 * the figures are derived the way the page says, and a game sees only the catalogs of its manifest.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemItem } from '@/lib/floor/model/l2/item';
import type { TableItem } from '@/lib/floor/model/l2/table';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const arts = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/lib/pipeline-artifacts-db', async (orig) => ({
  ...(await orig<typeof import('@/lib/pipeline-artifacts-db')>()),
  getArtifact: (c: string, e: string, s: string) => (arts.rows as PipelineArtifact[]).find((a) => a.catalogId === c && a.entityId === e && a.step === s) ?? null,
  listArtifactVerdicts: (c: string) => (arts.rows as PipelineArtifact[]).filter((a) => a.catalogId === c),
}));
vi.mock('@/lib/status/judge-verdicts-db', async (orig) => ({ ...(await orig<typeof import('@/lib/status/judge-verdicts-db')>()), listVerdicts: () => [] }));
vi.mock('@/lib/catalog-db', async (orig) => ({ ...(await orig<typeof import('@/lib/catalog-db')>()), listEntities: () => [] }));

import { buildSnapshot } from '@/lib/game-status/snapshot';
import { builtInGame } from '@/lib/games/registry';
import type { FloorGame } from '@/lib/floor/read/game';
import { l2Ctx } from '@/lib/floor/read/l2/entry';
import { internalWords } from '@/lib/floor/read/internalWords';
import { itemFamily } from '@/lib/floor/read/l2/item';
import { tableFamily } from '@/lib/floor/read/l2/table';

const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); arts.rows = []; });
afterEach(() => { db.close(); });

function ctx(id: string) {
  const def = builtInGame(id);
  if (!def) throw new Error(`no game ${id}`);
  const game: FloorGame = { id, def, root: null, snapshot: buildSnapshot(id, T0, { db }), db, now: T0, dataIds: [id] };
  return l2Ctx(game);
}
const item = (key: string, g = 'pof') => itemFamily.page(ctx(g), 'item', key)?.item as ItemItem;
const table = (key: string, g = 'pof') => tableFamily.page(ctx(g), 'table', key)?.item as TableItem;
const art = (catalogId: string, entityId: string, step: string, data: object, o: object = {}) => arts.rows.push({ catalogId, entityId, step, data, ueAssets: [], status: 'pass', tier: 'L1', ...o });

describe('index', () => {
  it('names every page once, leaves weapons out, and every page builds', () => {
    const c = ctx('pof');
    for (const f of [itemFamily, tableFamily]) {
      const list = f.index(c);
      expect(list.length).toBeGreaterThan(20);
      expect(new Set(list.map((e) => e.key)).size).toBe(list.length);
      for (const e of list) expect(f.page(c, e.kind, e.key)?.key).toBe(e.key);
    }
    expect(itemFamily.index(c).some((e) => e.key === 'item-1')).toBe(false);
    expect(itemFamily.page(c, 'item', 'item-1')).toBeNull();
    expect(tableFamily.page(c, 'table', 'nope')).toBeNull();
  });
  it('shows a game only the catalogs of its manifest', () => {
    const c = ctx('gtai');
    expect(itemFamily.index(c)).toEqual([]);
    expect(itemFamily.page(c, 'item', 'item-4')).toBeNull();
    const nodes = new Set(tableFamily.index(c).map((e) => e.from?.node));
    expect(nodes.has('vendors')).toBe(true);
    expect(nodes.has('loot-tables')).toBe(false);
  });
});

describe('an item nobody has worked on', () => {
  it('composes the tooltip from its row, says so, and ranks it over its real peers', () => {
    const p = item('item-item-212');
    expect(p.tooltip.basis).toBe('catalog');
    expect(p.steps.every((s) => s.state === 'missing' && s.reason.startsWith('Not started'))).toBe(true);
    const armour = p.peers?.stats.find((s) => s.label === 'Armour');
    expect(armour).toMatchObject({ value: 44, rank: 2, of: 4, min: 20, max: 64, median: 37 });
    expect(p.peers?.words.find((w) => w.label === 'Weight')).toMatchObject({ value: 'Medium', same: 2, of: 4 });
    expect(p.itemLevel).toBeUndefined();
    expect(p.economy).toBeUndefined();
  });
});

describe('an item with a written design', () => {
  it('reads the written tooltip, says where the design and the row disagree, and links who drops it', () => {
    art('items', 'item-4', 'Tooltip / Compare', { tooltip: { displayName: 'Furnace Plate', typeLine: 'Body Armour', rarity: 'Magic', statBlock: ['Armour 169', '+12 Strength (implicit)'], affixes: [{ slot: 'implicit', text: '+12 to Strength' }, { slot: 'prefix', text: '+41% increased Armour' }] } });
    art('items', 'item-4', 'Base Type & Rarity', { baseType: { rarity: 'Magic', ilvl: 18 } }, { status: 'deferred', reason: 'SteelChestplate not found in author_items.py' });
    art('loot-tables', 'lt-MeleeGrunt', 'Item Base Links', { basePool: { rows: [{ itemId: 'item-4', weightOfAllDrops: 18 }, { itemId: 'item-45', weightOfAllDrops: 9 }] } });
    const p = item('item-4');
    expect(p.tooltip).toMatchObject({ basis: 'designed', name: 'Furnace Plate' });
    expect(p.tooltip.lines.map((l) => l.role)).toEqual(['base', 'implicit', 'prefix']);
    expect(p.conflicts?.map((c) => c.split(':')[0])).toEqual(['Name', 'Rarity', 'Protection', 'Bonuses']);
    expect(p.conflicts?.[2]).toBe('Protection: 45 armour in the catalog row; 169 armour in the written design.');
    expect(p.peers?.note).toContain('169 armour');
    expect(p.itemLevel).toBe(18);
    expect(p.links).toEqual([{ kind: 'table', key: 'lt-MeleeGrunt', desc: 'Drops from Melee Grunt: 18% of its drops' }]);
    expect(p.steps.find((s) => s.name === 'Base Type & Rarity')).toMatchObject({ state: 'partial', reason: 'The design is written. Its row is not yet in the data the game loads.' });
  });
});

describe('sources that disagree across a link', () => {
  const potion = () => {
    art('items', 'item-7', 'Damage / Implicit', { damage: { onUseEffect: { healLife: 50 } } });
    art('items', 'item-7', 'Economy', { economy: { value: 10, sellValue: 3 } });
    art('crafting-recipes', 'recipe-health-potion', 'Inputs & Output', { io: { goldFee: 20, output: { itemRef: 'items::item-7', healLife: 120, qualityMultiplier: 2.4 } } });
    art('crafting-recipes', 'recipe-health-potion', 'Cost & Yield', { costYield: { goldCost: 20, outputValue: 24, rowValueGold: 10 } });
  };
  it('says so on both ends, and compares a brew with the real shop price', () => {
    potion();
    expect(item('item-7').conflicts?.join(' ')).toMatch(/50 life .*; 120 life in the recipe/);
    const r = table('recipe-health-potion');
    expect(r.conflicts?.join(' ')).toMatch(/is 120 life here, 50 life/);
    expect(r.sheet).toMatchObject({ worth: { cost: 20, life: 120, shopPrice: 10, shopLife: 50 } });
  });
  it('lists the recipe it disagrees with, also when the recipe writes the name beside the address', () => {
    art('items', 'item-7', 'Damage / Implicit', { damage: { onUseEffect: { healLife: 50 } } });
    art('crafting-recipes', 'recipe-health-potion', 'Inputs & Output', { io: { output: { itemRef: 'items::item-7 Health Potion', healLife: 120 }, inputs: [{ options: ['items::item-70', 'items::item-4 Plate'] }] } });
    const recipe = { kind: 'table', key: 'recipe-health-potion' };
    expect(item('item-7').conflicts?.join(' ')).toMatch(/120 life in the recipe/);
    expect(item('item-7').links).toContainEqual({ ...recipe, desc: 'Made by this recipe' });
    expect(item('item-4').links).toContainEqual({ ...recipe, desc: 'Used as an ingredient' });
  });
  it('says nothing where they agree', () => {
    art('items', 'item-7', 'Economy', { economy: { value: 10, sellValue: 3 } });
    art('vendors', 'vendor-wandering-merchant', 'Inventory Pool', { board: { rows: [{ base: 'items::item-7', listGold: 10 }] } });
    expect(item('item-7').conflicts?.some((c) => c.startsWith('Price'))).not.toBe(true);
    arts.rows = [];
    art('items', 'item-7', 'Economy', { economy: { value: 12, sellValue: 3 } });
    art('vendors', 'vendor-wandering-merchant', 'Inventory Pool', { board: { rows: [{ base: 'items::item-7', listGold: 10 }] } });
    expect(item('item-7').conflicts?.some((c) => c.startsWith('Price: 12 gold'))).toBe(true);
  });
});

describe('tables', () => {
  it('an affix keeps its tiers in opening order with their weights', () => {
    const x = table('affix-added-physical-damage').sheet;
    if (x.type !== 'affix') throw new Error(x.type);
    expect(x.side).toBe('prefix');
    expect(x.tiers.map((t) => t.opensAt)).toEqual([1, 20, 35, 55, 75]);
    expect(x.tiers[0]).toMatchObject({ min: 3, max: 5, weight: 900 });
  });
  it('a loot table states its row, names no drop it does not have, and stands among all tables', () => {
    const x = table('lt-MeleeGrunt').sheet;
    if (x.type !== 'loot') throw new Error(x.type);
    expect(x.base).toMatchObject({ dropChance: 30, bonusGold: 15 });
    expect(x.base.odds.reduce((a, o) => a + o.pct, 0)).toBeCloseTo(100);
    expect(x.drops).toBeUndefined();
    expect(x.sources).toBeUndefined();
    expect(x.tables.filter((t) => t.key === 'lt-MeleeGrunt')).toHaveLength(1);
  });
  it('a signature table turns its weights into odds and says when they contradict the row', () => {
    art('loot-tables', 'lt-SithAssassin', 'Item Base Links', { itemLinks: { entries: [{ itemId: 'item-saber-crimson', weight: 80 }, { itemId: null, weight: 20 }] } });
    const p = table('lt-SithAssassin');
    if (p.sheet.type !== 'loot') throw new Error(p.sheet.type);
    expect(p.sheet.drops?.map((d) => [d.name === 'Nothing', d.pct])).toEqual([[false, 80], [true, 20]]);
    expect(p.conflicts?.[0]).toContain('80%');
  });
  it('a burn is worked out tick by tick and set against the engine', () => {
    art('status-effects', 'status-burning', 'Effect Logic', { effect: { magnitude: -3.9375, period: 0.5, duration: 4, stacking: 'highest', maxStacks: 1, buildState: { delta: ['The compiled CDO holds duration 3.0 s, period 1.0 s and a STATIC Health -5 modifier'] } } });
    const x = table('status-burning').sheet;
    if (x.type !== 'status') throw new Error(x.type);
    expect(x.tick).toMatchObject({ amount: 3.9375, count: 8, perSecond: 7.875, total: 31.5 });
    expect(x.engine?.[0]).toEqual({ label: 'Lasts', design: '4 s', built: '3 s' });
  });
  it('an unwritten currency has no flow, not a zero one', () => {
    const x = table('currency-gold').sheet;
    expect(x).toEqual({ type: 'currency' });
  });
  it('a vendor in a game without the item catalog still names its goods, without dead links', () => {
    art('vendors', 'vendor-wandering-merchant', 'Inventory Pool', { board: { rows: [{ base: 'items::item-4', name: 'Steel Chestplate', qtyPerCycle: 1, listGold: 194 }] } });
    const g = table('vendor-wandering-merchant', 'gtai').sheet;
    const p = table('vendor-wandering-merchant').sheet;
    if (g.type !== 'vendor' || p.type !== 'vendor') throw new Error('vendor');
    expect(g.stock[0]).toEqual({ name: 'Steel Chestplate', qty: 1, list: 194 });
    expect(p.stock[0].ref).toEqual({ kind: 'item', key: 'item-4' });
  });
});

describe('no page of these kinds speaks to a programmer', () => {
  /** Record keys and Sources are not copy; `full` is the reviewer's own text, folded under its own name. */
  const NOT_COPY = new Set(['sources', 'raw', 'key', 'id', 'kind', 'type', 'l1', 'url', 'full']);
  const copy = (v: unknown, at: string): string[] => typeof v === 'string' ? internalWords(v).map((w) => `${at}: ${w}`)
    : Array.isArray(v) ? v.flatMap((x) => copy(x, at))
      : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (NOT_COPY.has(k) ? [] : copy(x, `${at}.${k}`))) : [];
  it.each(['pof', 'gtai'])('%s', (g) => {
    const c = ctx(g);
    const found = [itemFamily, tableFamily].flatMap((f) => f.index(c).flatMap((e) => copy(f.page(c, e.kind, e.key)?.item, e.key)));
    expect(found).toEqual([]);
  });
  it('counts the test checks it leaves out', () => {
    art('status-effects', 'status-chilled', 'Test Gate', { checks: ['C-01 the chill effect CDO resolves and its policy is HasDuration', 'C-02 cleanse removes State.Chilled at once'] });
    expect(table('status-chilled').sheet).toMatchObject({ checks: ['cleanse removes the chilled state at once'], checksLeftOut: 1 });
  });
});
