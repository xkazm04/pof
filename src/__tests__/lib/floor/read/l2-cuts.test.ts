/** Nothing of a record is dropped without a number: what the page draws, plus what it says is left, is all of it. */
import { describe, expect, it } from 'vitest';
import { BlockSchema, type Block } from '@/lib/floor/model/l2/pipelineBlocks';
import { blocksOf, plainBlocks } from '@/lib/floor/read/l2/pipelineBlocks';
import { sentences } from '@/lib/floor/read/l2/pipelineWords';
import type { Json, RecordCtx } from '@/lib/floor/read/l2/rules/record';

const many = (n: number, f: (i: number) => unknown) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`field${i}`, f(i)]));
const of = <T extends Block['t']>(blocks: readonly Block[], t: T) => blocks.find((b): b is Extract<Block, { t: T }> => b.t === t);
const valid = (blocks: readonly Block[]) => blocks.forEach((b) => expect(BlockSchema.safeParse(b).error).toBeUndefined());

describe("a game's own data", () => {
  it('holds 30 numbers and 30 texts', () => {
    const b = plainBlocks({ ...many(30, (i) => i), ...Object.fromEntries(Object.entries(many(30, (i) => `text ${i}`)).map(([k, v]) => [`t${k}`, v])) });
    expect(of(b, 'figures')?.items).toHaveLength(30);
    expect(of(b, 'facts')?.rows).toHaveLength(30);
    expect([of(b, 'figures')?.more, of(b, 'facts')?.more]).toEqual([undefined, undefined]);
    valid(b);
  });
  it('counts what is past the page', () => {
    const b = plainBlocks({ ...many(70, (i) => i), ...Object.fromEntries(Array.from({ length: 75 }, (_, i) => [`t${i}`, `text ${i}`])) });
    expect([of(b, 'figures')?.items.length, of(b, 'figures')?.more]).toEqual([48, 22]);
    expect([of(b, 'facts')?.rows.length, of(b, 'facts')?.more]).toEqual([60, 15]);
    valid(b);
  });
  it('keeps the other fields of a deep object beside its note, and counts past what one line holds', () => {
    const deep = (n: number) => ({ a: { b: { c: { note: 'Read me.', ...many(n, (i) => i), list: Array.from({ length: 35 }, (_, i) => `x${i}`) } } } });
    const short = JSON.stringify(plainBlocks(deep(3)));
    expect(short).toContain('Field 2: 2');
    expect(short).toContain('and 5 more');
    expect(JSON.stringify(plainBlocks(deep(40)))).toContain('more fields');
    valid(plainBlocks(deep(40)));
  });
  it('keeps a repeated entry, and ends a shortened text with an ellipsis', () => {
    expect(of(plainBlocks({ drops: ['Coin', 'Coin'] }), 'list')?.items).toEqual(['Coin', 'Coin']);
    const long = 'This sentence is one of many. '.repeat(200);
    const b = plainBlocks({ story: long });
    expect(of(b, 'prose')?.text.endsWith('\u2026')).toBe(true);
    valid(b);
    expect(sentences('Short. Text.', 100)).toBe('Short. Text.');
  });
  it('counts the facts of a card past what it holds', () => {
    const wide = (i: number) => ({ name: `T${i}`, ...many(20, () => 'words '.repeat(12)) });
    const cards = of(plainBlocks({ things: [wide(0), wide(1)] }), 'cards');
    expect([cards?.items[0].facts?.length, cards?.items[0].more]).toEqual([16, 4]);
    expect(of(plainBlocks({ things: Array.from({ length: 70 }, (_, i) => `thing ${i}`) }), 'list')?.more).toBe(10);
  });
});

describe("a step's result", () => {
  const ctx = { game: {}, catalogs: new Set(), catalogId: 'vfx', data: {}, step: () => undefined, entity: { id: 'x', catalogId: 'vfx', name: 'X' } } as unknown as RecordCtx;
  const read = (data: Json) => blocksOf(ctx, data, undefined);
  it('counts its figures, and what is left out by why it is left out', () => {
    expect(of(read(many(20, (i) => i) as Json).blocks, 'figures')?.more).toBe(8);
    const parts = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`part${i}`, ['one', 'two']]));
    expect(read({ ...parts, wiringContract: { x: 1 }, brief: 'See UARPGLootDropComponent::ExecuteDrop.' })).toMatchObject({ left: 1, cut: 2, notes: ['See UARPGLootDropComponent::ExecuteDrop.'] });
    expect(read({ mass: 2 })).toMatchObject({ left: 0, cut: 0, notes: [] });
  });
});
