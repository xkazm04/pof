/** Titles of the story map as people wrote them. */
import { describe, expect, it } from 'vitest';
import { titleParts } from '@/components/floor/l2/questGraph';

describe('the name of a stop', () => {
  const name = (title: string) => titleParts({ id: 'x', title, kind: 'quest', state: 'done' } as never).name;
  it('leaves out the quest number, whichever it is', () => {
    expect(name('Quest 1: The First Job')).toBe('The First Job');
    expect(name('Quest 12: The Last Job')).toBe('The Last Job');
    expect(name('THE LONG NIGHT')).toBe('The long night');
  });
});
