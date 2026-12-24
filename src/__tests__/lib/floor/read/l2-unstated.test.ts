/**
 * A fact nobody recorded is said to be missing: it is never a pass, never a zero and never dropped without a word.
 * Each case is read once with the fault and once without it.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TableItem } from '@/lib/floor/model/l2/table';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { builtInGame } from '@/lib/games/registry';
import type { FloorGame } from '@/lib/floor/read/game';
import { l2Ctx } from '@/lib/floor/read/l2/entry';
import { graphChecks } from '@/lib/floor/read/l2/graph/checks';
import { buildControls } from '@/lib/floor/read/l2/graph/controls';
import { branches } from '@/lib/floor/read/l2/graph/dialogue';
import { stateMachine, testedCheck } from '@/lib/floor/read/l2/graph/states';
import { parentCycles, storyDoc } from '@/lib/floor/read/l2/graph/story';
import { overviewOf } from '@/lib/floor/read/l2/pipelineOverview';
import type { Json, RecordCtx } from '@/lib/floor/read/l2/rules/record';
import { tableFamily } from '@/lib/floor/read/l2/table';
import { clearSteps, putRecord, putStep, storeRecords } from './recordRows';

storeRecords();
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); clearSteps(); });
afterEach(() => { db.close(); });

const table = (key: string) => {
  const def = builtInGame('pof');
  if (!def) throw new Error('no game pof');
  const game: FloorGame = { id: 'pof', def, root: null, snapshot: buildSnapshot('pof', T0, { db }), db, now: T0, dataIds: ['pof'] };
  return tableFamily.page(l2Ctx(game), 'table', key)?.item as TableItem;
};
const sheetOf = <T extends TableItem['sheet']['type']>(key: string, type: T): Extract<TableItem['sheet'], { type: T }> => {
  const s = table(key).sheet;
  if (s.type !== type) throw new Error(`${key} is a ${s.type}`);
  return s as Extract<TableItem['sheet'], { type: T }>;
};
const stored = (catalogId: string, s: Record<string, Json>): RecordCtx => ({
  game: {} as RecordCtx['game'], catalogs: new Set(), catalogId, data: {}, step: (l) => s[l], entity: { id: 'x', catalogId, name: 'X' } as RecordCtx['entity'],
});

describe('a face check', () => {
  const said = (check: Json) => {
    const b = overviewOf(stored('character-pipeline', { 'Face Gate 2D': { checks: [{ criterion: 'The eyes are clear', value: 'No pupils', ...check }] } })).blocks.find((x) => x.t === 'checks');
    return b?.t === 'checks' ? b.items[0] : undefined;
  };
  it('that failed says it failed', () => {
    expect(said({ result: 'fail' })).toEqual({ text: 'The eyes are clear', word: 'Failed', off: true, said: 'In the drawing it failed: No pupils' });
  });
  it('is undecided only without a result', () => {
    expect(said({})?.said).toBe('In the drawing. Nobody has decided yet whether it counts.');
    expect(said({ result: 'later' })?.said).toContain('neither a pass nor a fail');
    expect(said({ result: 'pass' })).toMatchObject({ state: 'done', said: 'In the drawing: No pupils' });
  });
});

describe('a test plan', () => {
  it('that walks every change is still only a plan', () => {
    expect(testedCheck({ edgesTotal: 3, edgesWalked: 3 }, [])).toMatchObject({ tone: 'note', title: 'Test plan', text: 'The test plan walks 3 of the 3 changes between states. Nothing here says that it was run.' });
    expect(testedCheck({ edgesTotal: 3, edgesWalked: 2 }, [])?.tone).toBe('warn');
  });
});

describe('a loot table', () => {
  it('without a drop chance or a weight says so and draws nothing from it', () => {
    putRecord('loot-tables', { id: 'lt-Bare', name: 'LT_Bare', data: { rarityWeights: [60, null, 10, 4, 1] } });
    putStep('loot-tables', 'lt-Bare', 'Item Base Links', { itemLinks: { entries: [{ itemId: 'item-4', weight: 2 }, { itemId: null }] } });
    const s = sheetOf('lt-Bare', 'loot');
    expect(s.base).toEqual({ odds: [] });
    expect(s.drops?.map((d) => d.pct)).toEqual([undefined, undefined]);
    expect(s.tables.find((t) => t.key === 'lt-Bare')).toEqual({ key: 'lt-Bare', name: 'LT_Bare', rank: 'Enemy' });
  });
  it('keeps a real 0', () => {
    putRecord('loot-tables', { id: 'lt-Never', name: 'LT_Never', data: { dropChance: 0, rarityWeights: [1, 0, 0, 0, 0] } });
    const s = sheetOf('lt-Never', 'loot');
    expect(s.base.dropChance).toBe(0);
    expect(s.base.odds[1]).toEqual({ name: 'Uncommon', pct: 0 });
    expect(s.tables.find((t) => t.key === 'lt-Never')).toMatchObject({ dropChance: 0, top: 0 });
  });
});

describe('a vendor and a recipe', () => {
  it('without prices and amounts hold none, and a price keeps its column', () => {
    putStep('vendors', 'vendor-wandering-merchant', 'Inventory Pool', { board: { rows: [{ base: 'items::item-7' }] } });
    putStep('vendors', 'vendor-wandering-merchant', 'Reputation Modifiers', { repMods: { ladder: [{ tier: 'Friend', priceItem5Gold: 9 }] } });
    putStep('crafting-recipes', 'recipe-health-potion', 'Inputs & Output', { io: { inputs: [{ flavorName: 'Herb' }] } });
    const v = sheetOf('vendor-wandering-merchant', 'vendor');
    expect([v.stock[0].list, v.stock[0].qty]).toEqual([undefined, undefined]);
    expect(v.standing?.[0]).toEqual({ tier: 'Friend', prices: [null, 9] });
    expect(sheetOf('recipe-health-potion', 'recipe').inputs[0].qty).toBeUndefined();
  });
  it('keeps what is written, 0 too', () => {
    putStep('vendors', 'vendor-wandering-merchant', 'Inventory Pool', { board: { rows: [{ base: 'items::item-7', listGold: 0, qtyPerCycle: 0 }] } });
    putStep('crafting-recipes', 'recipe-health-potion', 'Inputs & Output', { io: { inputs: [{ flavorName: 'Herb', quantity: 3 }] } });
    expect(sheetOf('vendor-wandering-merchant', 'vendor').stock[0]).toMatchObject({ list: 0, qty: 0 });
    expect(sheetOf('recipe-health-potion', 'recipe').inputs[0].qty).toBe(3);
  });
});

describe('a faction', () => {
  it('without points, a discount or a decay holds none, and keeps an act without points', () => {
    putStep('factions', 'faction-ashen-order', 'Standing & Rep Tiers', { tiers: [{ tier: 'Neutral' }, { tier: 'Friend', minPoints: 0, maxPoints: 9, discountPct: 0, decayPerDay: 0, tradeAllowed: true }] });
    putStep('factions', 'faction-ashen-order', 'Action \u2192 Reputation', { actionDeltas: [{ action: 'Help' }, { action: 'Rob', delta: -5 }] });
    const f = sheetOf('faction-ashen-order', 'faction');
    expect(f.ladder[0]).toEqual({ tier: 'Neutral' });
    expect(f.ladder[1]).toMatchObject({ from: 0, to: 9, trade: true, discountPct: 0, decayPerDay: 0 });
    expect(f.moves.map((m) => [m.action, m.delta])).toEqual([['Rob', -5], ['Help', undefined]]);
  });
});

describe('the other figures of a record', () => {
  const overview = (catalog: string, s: Record<string, Json>) => JSON.stringify(overviewOf(stored(catalog, s)).blocks);
  it('a beat without an end, a model without a distance and a clip without a length say so', () => {
    expect(overview('cutscenes', { 'Beat Sheet & Shot List': { beats: [{ description: 'Black.', tcIn: 8 }] } })).toContain('From 0:08, end not recorded');
    expect(overview('props', { '3D & LODs': { triBudget: { LOD0: { tris: 10 }, LOD1: { tris: 5 } } } })).toContain('Distance not recorded');
    expect(overview('character-pipeline', { 'Rig & Clips': { clipCensus: { clips: [{ preset: 'run' }] } } })).toContain('["Run","Not recorded","Not recorded"]');
    expect(overview('cutscenes', { 'Beat Sheet & Shot List': { beats: [{ description: 'Black.', tcIn: 8, tcOut: 12 }] } })).toContain('0:08 to 0:12');
  });
  it('a family without a count is left off the sheet and named', () => {
    const atlas = (members: Json[]) => overview('icon-sets', { Atlas: { atlas: { slots: 16 } }, Taxonomy: { taxonomy: { members } } });
    expect(atlas([{ school: 'Fire', count: 3 }, { school: 'Frost' }])).toContain('The sheet is incomplete: how many icons Frost has is not recorded');
    expect(atlas([{ school: 'Fire', count: 3 }])).not.toContain('incomplete');
  });
});

describe('an answer to a line nobody wrote', () => {
  const talk = (second: Json) => branches((s) => (s === 'Branch Graph'
    ? { graph: { nodes: [{ id: 'a', label: 'Guard: "Halt."' }, second], edges: [{ from: 'a', to: 'b', label: 'Player selects Run' }] } } : undefined));
  it('is named, and is no way out', () => {
    const g = talk({ id: 'b' });
    if (!g) throw new Error('no talk');
    expect(g.edges).toEqual([]);
    expect(g.missing?.map((e) => e.to)).toEqual(['b']);
    const checks = new Map(graphChecks(g, { lines: true }).map((c) => [c.key, c]));
    expect(checks.get('missing')).toMatchObject({ tone: 'warn', nodes: ['a'], text: '1 branch names a line that is not written: from \u201CHalt.\u201D. It is no way out.' });
    expect(checks.get('dead')?.nodes).toEqual(['a']);
  });
  it('is nothing to name when the line is there', () => {
    const g = talk({ id: 'b', label: 'Gone.', terminal: true });
    expect(g?.missing).toBeUndefined();
    expect(graphChecks(g!, { lines: true }).some((c) => c.key === 'missing')).toBe(false);
  });
  it('a change to a state nobody wrote is named too', () => {
    const g = stateMachine((s) => (s === 'State Graph' ? { graph: { nodes: [{ id: 'idle' }], edges: [{ from: 'idle', to: 'flee', label: 'guard: hurt' }] } } : undefined));
    expect(g?.missing).toHaveLength(1);
    expect(graphChecks(g!).find((c) => c.key === 'missing')?.title).toBe('Missing states');
  });
});

describe('groups written inside each other', () => {
  const doc = (parent?: string) => ({
    nodes: [{ id: 'one', kind: 'container', title: 'One', ...(parent ? { parent } : {}) }, { id: 'two', kind: 'container', title: 'Two', parent: 'one' }, { id: 'e', kind: 'entry', parent: 'two' }, { id: 'z', kind: 'ending' }],
    edges: [{ id: 'x', from: 'one', to: 'z', kind: 'flow' }, { id: 'y', from: 'e', to: 'one', kind: 'flow' }],
  });
  it('end, and are named', () => {
    expect(storyDoc(doc('two')).nodes.map((n) => n.id)).toEqual(['e', 'z']);
    expect(parentCycles(doc('two')).map((c) => [...c].sort())).toEqual([['one', 'two']]);
  });
  it('are not found in a tree', () => {
    expect(parentCycles(doc())).toEqual([]);
  });
});

describe('a control with a key the page can not read', () => {
  const controls = (mapping: Json) => buildControls({ id: 'i', catalogId: 'input-schemes', name: 'I' }, (s) => (s === 'Action Mapping' ? { mapping } : undefined));
  it('is counted and named, also when it is the only one', () => {
    const b = controls({ jump: { action: 'IA_Jump', primaryBind: 'space bar' }, run: { action: 'IA_Run', key: 'ShiftLeft' } });
    expect(b.checks[0]).toMatchObject({ key: 'unread', tone: 'warn', text: '1 action is missing a key this page can read: Jump (written \u201Cspace bar\u201D).' });
    const only = controls({ jump: { action: 'IA_Jump' } });
    expect(only.checks.map((c) => c.text)).toEqual(['1 action is missing a key this page can read: Jump (no key written).']);
  });
  it('says nothing when every key reads', () => {
    expect(controls({ run: { action: 'IA_Run', key: 'ShiftLeft' } }).checks.some((c) => c.key === 'unread')).toBe(false);
  });
});
