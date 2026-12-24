/**
 * Pipeline pages (`read/l2/pipeline*`): a step's free-form result becomes typed blocks, never raw JSON; the opening
 * views read their numbers from the steps; every catalog no other family draws has a page.
 */
import { describe, expect, it } from 'vitest';
import { BlockSchema, type Block } from '@/lib/floor/model/l2/pipelineBlocks';
import { blocksOf, calm, headline, label, rgbOf } from '@/lib/floor/read/l2/pipelineBlocks';
import { overviewOf } from '@/lib/floor/read/l2/pipelineOverview';
import { pipelineCatalogs } from '@/lib/floor/read/l2/pipeline';
import type { Json, RecordCtx } from '@/lib/floor/read/l2/rules/record';
import { STEP_PARAM, stepSlug, withStep } from '@/lib/floor/url';
import { isInternalWording } from '@/lib/floor/read/internalWords';
import { legible } from '@/lib/floor/read/l2/pipelineWords';
import { runs, stack, ticksOf } from '@/components/floor/l2/pipeline/layout';

const ctx = (catalogId: string, s: Record<string, Json>): RecordCtx => ({
  game: {} as RecordCtx['game'], catalogs: new Set(), catalogId, data: {}, step: (l) => s[l],
  entity: { id: 'x', catalogId, name: 'X' } as RecordCtx['entity'],
});
const blocks = (data: Json, main?: string) => blocksOf(ctx('vfx', {}), data, main);
const ORANGE = `#${'ff8000'}`;
const types = (b: readonly Block[]) => b.map((x) => x.t);

describe('a step result as blocks', () => {
  it('leads with the main field and picks the shape from the data', () => {
    const { blocks: b, left } = blocks({ accentHex: ORANGE, mass: 52, height: 90, rows: [{ name: 'a', count: 1 }, { name: 'b', count: 2 }], brief: 'What it is.', _provenance: {}, wiringContract: { x: 1 } }, 'brief');
    expect(b[0]).toMatchObject({ t: 'prose', lead: true, text: 'What it is.' });
    expect(types(b)).toEqual(expect.arrayContaining(['figures', 'swatches', 'table']));
    expect(b.find((x) => x.t === 'table')).toMatchObject({ columns: ['Name', 'Count'], rows: [['a', '1'], ['b', '2']] });
    expect(left).toBe(1);
    for (const x of b) expect(BlockSchema.safeParse(x).success).toBe(true);
  });
  it('turns wide objects into cards and says how much of a long list is left out', () => {
    const wide = Array.from({ length: 2 }, (_, i) => ({ title: `T${i}`, ...Object.fromEntries('abcdefg'.split('').map((k) => [k, 'words '.repeat(12)])) }));
    expect(blocks({ things: wide }).blocks[0]).toMatchObject({ t: 'cards', items: [{ name: 'T0' }, { name: 'T1' }] });
    expect(blocks({ things: Array.from({ length: 20 }, (_, i) => `thing ${i}`) }).blocks[0]).toMatchObject({ t: 'list', more: 6 });
  });
  it('never prints JSON, and an empty result draws nothing', () => {
    expect(JSON.stringify(blocks({ deep: { a: { b: { c: { d: [{ e: 1 }] } } } } }).blocks)).not.toMatch(/\{\\"/);
    expect(blocks({ empty: [], none: null, ok: true }).blocks).toEqual([]);
  });
  it('reads colours: hex as is, engine tints from linear light', () => {
    expect(rgbOf(ORANGE)).toEqual([255, 128, 0]);
    expect(rgbOf([1, 0, 0.5])).toEqual([255, 0, 188]);
    expect(rgbOf([4, 0, 0])).toBeUndefined();
  });
  it('says engine names as words and ends a headline at a clause', () => {
    expect(label('lightAttackReferenceDamage')).toBe('Light attack reference damage');
    expect(calm('Hold IA_Interact for 0.4 s (see Foo_Bar). PoF waits.')).toBe('Hold interact for 0.4 s. PoF waits.');
    expect(headline(`The bar is the first thing a player reads in the whole HUD: ${'more words '.repeat(20)}`)).toBe('The bar is the first thing a player reads in the whole HUD.');
  });
});

describe('the opening views', () => {
  it('puts a cutscene on one clock', () => {
    const o = overviewOf(ctx('cutscenes', {
      'Beat Sheet & Shot List': { totalDurationSecs: 20, beats: [{ index: 1, tcIn: 0, tcOut: 8, description: 'Black. Then grey.', shots: [{ tcIn: 0, tcOut: 8, note: 'push-in' }] }, { index: 2, tcIn: 8, tcOut: 20, description: 'Ground.' }] },
      'Blocking / Body Anim': { clipTimeline: [{ clip: 'A_Hero_Fall_StandUp', actor: 'player', tcIn: 9, tcOut: 12 }] },
    }));
    const clock = o.blocks.find((b) => b.t === 'timeline');
    expect(clock?.t === 'timeline' && clock.tracks.map((t) => t.label)).toEqual(['Beats', 'Shots', 'Player']);
    expect(o.figures).toEqual([{ label: 'Seconds', value: 20 }, { label: 'Beats', value: 2 }, { label: 'Shots', value: 1 }]);
    const cards = o.blocks.find((b) => b.t === 'cards');
    expect(cards?.t === 'cards' && cards.items[0]).toMatchObject({ name: 'Black.', text: 'Then grey.', tag: '0:00 to 0:08' });
  });
  it('puts material settings on their written ranges, and marks what is not on the asset', () => {
    const o = overviewOf(ctx('materials', { Parameters: { params: { TilingScale: 1, WearAmount: 0.75, Loose: 3, units: { TilingScale: 'UV repeats, working range 0.25-4.0', WearAmount: 'unitless 0-1' }, notAppliedToAsset: ['WearAmount'] } } }));
    const m = o.blocks.find((b) => b.t === 'meters');
    expect(m?.t === 'meters' && m.items).toEqual([{ label: 'Tiling scale', value: 1, min: 0.25, max: 4, text: 'UV repeats' }, { label: 'Wear amount', value: 0.75, min: 0, max: 1, flag: 'Not on the asset yet' }]);
  });
  it('lists a clip that is written at 180 and at -180 degrees once', () => {
    const o = overviewOf(ctx('player-movement', { 'Blend Space Grid': { created: ['Walking@(0.0,200.0)', 'Walking_Backwards@(180.0,200.0)', 'Walking_Backwards@(-180.0,200.0)'] } }));
    const c = o.blocks.find((b) => b.t === 'compass');
    expect(c?.t === 'compass' && c.points).toEqual([{ name: 'Walking', deg: 0, speed: 2 }, { name: 'Walking backwards', deg: 180, speed: 2 }]);
  });
  it('draws nothing for a record nobody has worked on', () => {
    for (const c of ['cutscenes', 'materials', 'player-movement', 'contracts', 'codex', 'hud-elements', 'icon-sets', 'vfx', 'props', 'save-points', 'character-pipeline', 'something-new']) {
      expect(overviewOf(ctx(c, {})).blocks, c).toEqual([]);
    }
  });
});

describe('the safety net', () => {
  it('takes catalogs no other family draws, and none that one does', () => {
    const c: string[] = pipelineCatalogs({ id: 'pof', def: { records: 'all' } } as RecordCtx['game']);
    expect(new Set(c).size).toBe(c.length);
    expect(c).toContain('cutscenes');
    for (const other of ['items', 'spellbook', 'bestiary', 'combat-map', 'quests', 'progression-curves', 'music']) expect(c).not.toContain(other);
  });
});

describe('the drawing', () => {
  it('shares the width between narrow neighbours and gives a wide block its own row', () => {
    const p = (wide?: boolean): Block => ({ t: 'prose', text: 'x', ...(wide ? { wide } : {}) });
    expect(runs([p(), p(), p(true), p()]).map((r) => r.length)).toEqual([2, 1, 1]);
  });
  it('stacks clock items so no label is covered, and turns a label that would leave the clock', () => {
    const r = stack([{ from: 0, to: 1, label: 'a long label here' }, { from: 1, to: 2, label: 'b' }, { from: 99, label: 'near the very end' }], 100);
    expect(r.rows).toEqual([0, 1, 0]);
    expect(r.tab).toEqual(['after', 'after', 'before']);
    expect(ticksOf(90).at(-1)).toBe(90);
    expect(ticksOf(2).length).toBeLessThan(11);
  });
});

describe('what only the engine reads', () => {
  it('leaves code names out of a step and keeps them as notes, with the sentences that read plainly', () => {
    const { blocks: b, left, notes } = blocks({
      latch: 'bLootDispensed on UARPGLootDropComponent', target: '/Script/jinx.JinxLocomotionComponent', rule: 'It drops once. bLootDispensed guards it.',
      drops: [{ item: 'Coin', component: 'UARPGLootDropComponent' }, { item: 'Potion', component: 'AARPGPickup::Spawn' }],
    });
    expect(JSON.stringify(b).split('"').filter((x) => isInternalWording(x))).toEqual([]);
    expect(b.find((x) => x.t === 'table')).toMatchObject({ columns: ['Item'], rows: [['Coin'], ['Potion']] });
    expect(JSON.stringify(b)).toContain('It drops once.');
    expect(notes).toContain('bLootDispensed on UARPGLootDropComponent');
    expect([left, notes.length]).toEqual([0, 4]); // each cause has its own count
  });
  it('says a lone asset name as its words, and keeps the plain clause of a check', () => {
    expect(legible('A_Hero_Fall_StandUp')).toBe('Hero fall stand up');
    expect(legible('COVERED \u00b7 VSArenaBoundsTest: the player driven into the perimeter wall is blocked')).toBe('The player driven into the perimeter wall is blocked.');
    expect(legible('UARPGLootDropComponent')).toBeUndefined();
  });
});

describe('a step in the address', () => {
  it('spells a step as a slug and keeps every other parameter as written', () => {
    expect(stepSlug('Facial / Lipsync')).toBe('facial-lipsync');
    const s = withStep('?v=cockpit&g=pof&at=cutscenes/pipeline:cutscene-prologue', 'Facial / Lipsync');
    expect(s).toBe(`?v=cockpit&g=pof&at=cutscenes/pipeline:cutscene-prologue&${STEP_PARAM}=facial-lipsync`);
    expect(withStep(s, 'Lighting')).toMatch(/:cutscene-prologue&step=lighting$/);
    expect(withStep(s, null)).toBe('?v=cockpit&g=pof&at=cutscenes/pipeline:cutscene-prologue');
  });
});
