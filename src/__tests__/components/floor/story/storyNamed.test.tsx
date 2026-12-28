/** Names on the board of the Story map: a small story and a phone name every quest, a large one shows its shape first. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { bigStory } from './bigStory';
import { click, mark, mountMap, press } from './mapRoom';
import { forgetStoryViews, viewOf } from '@/components/floor/story/session';
import { NAMED_UP_TO } from '@/components/floor/story/model';

const real = window.matchMedia;
const realRect = Element.prototype.getBoundingClientRect;
beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'); });
afterEach(() => { cleanup(); forgetStoryViews(); window.matchMedia = real; Element.prototype.getBoundingClientRect = realRect; });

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
  });

  it('a mark says all of it at once; a name says the rest when the pointer rests on it', async () => {
    const story = bigStory(60), c = await mountMap(story), q = story.quests.find((x) => x.you)!;
    const tip = () => c.querySelector('[data-role="story-tip"]')?.textContent;
    fireEvent.pointerOver(mark(c, q.id).querySelector('span:last-child')!);
    expect(tip()).toBeUndefined();
    await waitFor(() => expect(tip()).toMatch(/^Act \d, .+, waits for you$/));
    expect(tip()).not.toContain(q.title);
    fireEvent.pointerLeave(board(c));
    expect(tip()).toBeUndefined();
    await click(toggle(c));
    fireEvent.pointerOver(mark(c, q.id));
    expect(tip()).toBe(mark(c, q.id).getAttribute('aria-label'));
    expect(tip()).toContain(q.title);
  });

  it('up and down stay in the act, however high the names are', async () => {
    const story = bigStory(60), c = await mountMap(story);
    const inAct = (a: string) => story.quests.filter((q) => q.kind === 'main' && q.act === a).map((q) => mark(c, q.id));
    const [first, second] = inAct('a1'), [long, after] = inAct('a2');
    // Side by side: two names of one line, then a name of three lines and one below it. The next row starts under them.
    const under = story.quests.filter((q) => q.kind === 'quest'), row = under.find((q) => q.act === 'a1')!, other = under.find((q) => q.place === row.place && q.act === 'a2');
    const at = new Map<Element, [number, number, number]>([[first, [0, 0, 26]], [second, [0, 27, 26]], [long, [200, 0, 58]], [after, [200, 59, 26]], [mark(c, row.id), [0, 120, 58]]]);
    if (other) at.set(mark(c, other.id), [200, 120, 26]);
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const [x, y, h] = at.get(this) ?? [0, -9999, 0];
      return { left: x, top: y, width: 180, height: h, right: x + 180, bottom: y + h, x, y, toJSON: () => ({}) } as DOMRect;
    };
    const walk = async (from: HTMLElement, key: string) => { act(() => from.focus()); await press(key); return document.activeElement; };
    expect(await walk(first, 'ArrowDown')).toBe(second);
    expect(await walk(second, 'ArrowDown')).toBe(mark(c, row.id));
    expect(await walk(long, 'ArrowDown')).toBe(after);
    expect(await walk(after, 'ArrowUp')).toBe(long);
    expect(await walk(mark(c, row.id), 'ArrowUp')).toBe(second);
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
