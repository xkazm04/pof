import { describe, expect, it } from 'vitest';
import { candidates } from '../../../../games/gtai/quest/concepts.mjs';

const zed = { id: 'zed', name: 'Zed', role: 'giver', status: 'new' };

describe('gtai concept sheets: which characters get one', () => {
  it('uses the design note of whichever proposal has it, in either order', () => {
    const noted = { ...zed, designNote: 'tall, chrome jaw' };
    for (const order of [[zed, noted], [noted, zed]]) {
      const list = candidates(order.map((c) => ({ characters: [c] })), {});
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: 'zed', designNote: 'tall, chrome jaw' });
      expect(list[0]).not.toHaveProperty('skip');
    }
  });

  it('skips a character nobody described, a voice and an approved look', () => {
    const list = candidates([{ characters: [zed, { ...zed, id: 'radio', role: 'voice' }, { ...zed, id: 'rivet', designNote: 'x' }] }], { rivet: { status: 'approved' } });
    expect(list).toMatchObject([{ id: 'zed', skip: 'no designNote' }]);
  });
});
