/** The links of a story and the invented story the map's tests use. */
import { describe, expect, it } from 'vitest';
import { FloorStorySchema } from '@/lib/floor/model/story';
import { storyLinks } from '@/lib/floor/story/links';
import { bigStory } from '@/__tests__/components/floor/story/bigStory';

describe('storyLinks', () => {
  const q = (id: string, needs: string[] = [], after: string[] = []) => ({ ...bigStory(1).quests[0], id, needs, after });
  it('goes both ways, further on, and stops in a loop', () => {
    const l = storyLinks([q('a', ['c']), q('b', ['a'], ['a']), q('c', ['b']), q('d', ['c', 'gone']), q('e')]);
    expect(l.opens('a')).toEqual(['b']);
    expect([...l.later('a')].sort()).toEqual(['b', 'c', 'd']);
    expect(l.later('e').size).toBe(0);
    expect(l.opens('gone')).toEqual([]);
  });
});

describe('the invented story', () => {
  it.each([1, 14, 240, 800])('has %i quests and fits the contract', (n) => {
    const s = bigStory(n);
    expect(FloorStorySchema.parse(s)).toEqual(s);
    expect(new Set(s.quests.map((x) => x.id)).size).toBe(n);
    expect(bigStory(n)).toEqual(s);
  });
});
