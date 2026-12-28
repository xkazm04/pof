/** Names on the board of the Story map: a small story and a phone name every quest, a large one shows its shape first. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup } from '@testing-library/react';
import { bigStory } from './bigStory';
import { click, mark, mountMap } from './mapRoom';
import { forgetStoryViews, viewOf } from '@/components/floor/story/session';
import { NAMED_UP_TO } from '@/components/floor/story/model';

const real = window.matchMedia;
beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'); });
afterEach(() => { cleanup(); forgetStoryViews(); window.matchMedia = real; });

const board = (c: Element) => c.querySelector('[data-role="story-board"]') as HTMLElement;
const toggle = (c: Element) => c.querySelector<HTMLButtonElement>('[data-role="story-names"]')!;
const named = (c: Element) => [...board(c).querySelectorAll('[data-q][data-named]')].map((e) => e.getAttribute('data-q'));

describe('names on the board', () => {
  it('names every quest of a small story, and none of a large one until asked', async () => {
    const small = bigStory(NAMED_UP_TO), c = await mountMap(small);
    expect(toggle(c).getAttribute('aria-pressed')).toBe('true');
    expect(named(c)).toHaveLength(NAMED_UP_TO);
    for (const q of small.quests) expect(mark(c, q.id).textContent).toContain(q.title);
    cleanup();
    const large = await mountMap(bigStory(240));
    expect(toggle(large).getAttribute('aria-pressed')).toBe('false');
    expect(named(large)).toHaveLength(0);
    await click(toggle(large));
    expect(named(large)).toHaveLength(240);
    expect(viewOf('smoke-run').names).toBe(true);
  });

  it('names the quests of an open place while the rest stay marks', async () => {
    const story = bigStory(240), c = await mountMap(story);
    await click(c.querySelector('[data-open="p:p1"]')!);
    expect(named(c).sort()).toEqual(story.quests.filter((q) => q.place === 'p1').map((q) => q.id).sort());
  });

  it('keeps what a mark says to a screen reader, and lets a name be pressed like a mark', async () => {
    const story = bigStory(60), c = await mountMap(story), q = story.quests[4];
    expect(mark(c, q.id).getAttribute('aria-label')).toMatch(/^Scene 5: .+\. Act 1, Main story, /);
    await click(mark(c, q.id).querySelector('span:last-child')!);
    expect(c.querySelector('[data-role="story-quest"]')?.getAttribute('data-quest')).toBe(q.id);
    expect(c.querySelector('[data-role="story-legend"]')?.textContent).toContain('Comes before the chosen quest');
  });

  it('is on by itself on a phone, where a row counts the act shown', async () => {
    window.matchMedia = ((m: string) => ({ matches: m.includes('720px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    const story = bigStory(240), c = await mountMap(story);
    expect(toggle(c).getAttribute('aria-pressed')).toBe('true');
    const here = story.quests.filter((q) => q.place === 'p0' && q.act === 'a0').length, all = story.quests.filter((q) => q.place === 'p0').length;
    expect(c.querySelector('[data-open="p:p0"] small')?.textContent).toContain(`${here} of ${all} quests`);
    await click(toggle(c));
    expect(named(c)).toHaveLength(0);
  });
});
