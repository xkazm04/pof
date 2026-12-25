/** The breach words on a review card, through the real store: the thought stays readable, also when the part is full. */
import { describe, expect, it } from 'vitest';
import { ThoughtItemSchema, ThoughtPartSchema } from '@pof-std/contracts';
import { OUTSIDE_ITEM_ID, withOutsideNote } from '@/lib/dispatch/outsideNote';
import { createThought, getThought, patchThought } from '@/lib/dispatch/thoughtStore';

const item = (n: number) => ({ id: `item-${n}`, label: `Item ${n}`, type: 'text' as const, text: 'x' });

describe('what changed outside, on the card', () => {
  it('is a valid first item, said once however often', () => {
    const once = withOutsideNote([item(1)], 'STRAY.md');
    const twice = withOutsideNote(once, 'OTHER.md');
    expect(twice.map((i) => i.id)).toEqual([OUTSIDE_ITEM_ID, 'item-1']);
    expect(twice[0].text).toContain('OTHER.md');
    expect(ThoughtItemSchema.safeParse(twice[0]).success).toBe(true);
  });

  it('goes on top of the first item of a full part', () => {
    const full = withOutsideNote(Array.from({ length: 12 }, (_, n) => item(n)), 'STRAY.md');
    expect(full).toHaveLength(12);
    expect(full[0].text).toContain('STRAY.md');
    expect(ThoughtPartSchema.shape.items.safeParse(full).success).toBe(true);
  });

  it('is stored on the current part and the thought still reads back', () => {
    const game = `test-outside-${process.pid}`;
    const made = createThought(game, { kind: 'quest', text: 'a quest about a lost map', worker: 'poof' });
    if (!made.ok) throw new Error(made.error);
    const id = made.data.thought.id;
    expect(patchThought(game, id, { outside: 'STRAY.md' }).ok).toBe(true);
    const t = getThought(game, id);
    expect(t?.parts[t.partIndex].items[0]?.text).toContain('STRAY.md');
  });
});
