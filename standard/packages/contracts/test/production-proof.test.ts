import { describe, expect, it } from 'vitest';
import { CoverageItemSchema, InventoryItemSchema, StoryBeatSchema } from '../src/production.ts';

/** A beat, a coverage item and an inventory item may name the file that shows it is done. */
describe.each([
  ['a story beat', StoryBeatSchema, { label: 'The bell', state: 'done' }],
  ['a coverage item', CoverageItemSchema, { label: 'Walk', state: 'done' }],
  ['an inventory item', InventoryItemSchema, { name: 'Lantern', state: 'done' }],
])('%s', (_, schema, item) => {
  it('takes an optional proof, and reads as before without one', () => {
    expect(schema.parse(item)).toEqual(item);
    expect(schema.parse({ ...item, proof: 'docs/run.log' })).toEqual({ ...item, proof: 'docs/run.log' });
  });

  it('refuses an empty or an overlong one', () => {
    expect(schema.safeParse({ ...item, proof: '' }).success).toBe(false);
    expect(schema.safeParse({ ...item, proof: 'x'.repeat(401) }).success).toBe(false);
  });
});
