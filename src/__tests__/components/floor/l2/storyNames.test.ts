/** Titles of the story map as people wrote them. */
import { describe, expect, it } from 'vitest';
import { titleParts } from '@/components/floor/l2/questGraph';
import { groupOf } from '@/components/floor/l2/QuestDetail';
import { L2_KINDS } from '@/lib/floor/model/l2';

describe('the name of a stop', () => {
  const name = (title: string) => titleParts({ id: 'x', title, kind: 'quest', state: 'done' } as never).name;
  it('leaves out the quest number, whichever it is', () => {
    expect(name('Quest 1: The First Job')).toBe('The First Job');
    expect(name('Quest 12: The Last Job')).toBe('The Last Job');
    expect(name('THE LONG NIGHT')).toBe('The long night');
  });
});

describe('the groups of connected records', () => {
  it('name every kind of record, so none is filed under Other', () => {
    expect(L2_KINDS.filter((k) => !groupOf(k) || groupOf(k) === 'Other')).toEqual([]);
    expect(groupOf('quest')).toBe('Story');
    expect(groupOf('enemy')).toBe('Cast');
  });
});
