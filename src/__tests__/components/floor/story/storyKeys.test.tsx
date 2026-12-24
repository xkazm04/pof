/** The Story map from the keyboard, and as panes on a phone. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { bigStory } from './bigStory';
import { chosenInAddress, click, mark, mountMap, press, settle } from './mapRoom';
import { forgetStoryViews } from '@/components/floor/story/session';
import { shortcutsFor } from '@/components/floor/keys/describe';

const story = bigStory(240);
const real = window.matchMedia;
const realRect = Element.prototype.getBoundingClientRect;
beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'); });
afterEach(() => { cleanup(); forgetStoryViews(); window.matchMedia = real; Element.prototype.getBoundingClientRect = realRect; });

const stops = (c: Element) => [...c.querySelectorAll('[data-role="story-board"] [tabindex="0"]')];
const marks = (c: Element) => [...c.querySelectorAll('[data-role="story-board"] button')].filter((b) => b.getAttribute('tabindex') !== '-1');

describe('the keys of the map', () => {
  it('keeps the board one tab stop, and the arrows walk the row', async () => {
    const c = await mountMap(story);
    expect(stops(c)).toHaveLength(1);
    expect(marks(c)).toHaveLength(1);
    const main = story.quests.filter((q) => q.kind === 'main');
    act(() => mark(c, main[0].id).focus());
    await press('ArrowRight');
    expect(document.activeElement).toBe(mark(c, main[1].id));
    expect(stops(c)).toEqual([mark(c, main[1].id)]);
    await press('ArrowLeft');
    expect(document.activeElement).toBe(mark(c, main[0].id));
  });

  it('goes to the nearest mark below, also where a cell wraps', async () => {
    const c = await mountMap(story);
    // Three marks on a line and one below it, under the second.
    const [a, b, d, e] = story.quests.map((q) => mark(c, q.id));
    const at = new Map<Element, [number, number]>([[a, [0, 0]], [b, [26, 0]], [d, [52, 0]], [e, [26, 26]]]);
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const [x, y] = at.get(this) ?? [0, -999];
      return { left: x, top: y, width: 22, height: 22, right: x + 22, bottom: y + 22, x, y, toJSON: () => ({}) } as DOMRect;
    };
    act(() => b.focus());
    await press('ArrowDown');
    expect(document.activeElement).toBe(e);
    await press('ArrowUp');
    expect(document.activeElement).toBe(b);
  });

  it('F goes to the search field, Enter takes the first found, N goes to the next problem', async () => {
    const c = await mountMap(story);
    await press('f');
    const field = c.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(document.activeElement).toBe(field);
    const q = story.quests[40];
    fireEvent.change(field, { target: { value: q.title } });
    await press('Enter');
    expect(chosenInAddress()).toBe(`story-map/quest:${q.id}`);
    act(() => field.blur());
    await press('n');
    expect(chosenInAddress()).toBe(`story-map/quest:${story.problems[0].quests[0]}`);
  });

  it('Esc steps back once: the chosen quest, the filter, then the map', async () => {
    let left = 0;
    const c = await mountMap(story, () => { left += 1; });
    await click(c.querySelector('[data-chip="you"]')!);
    await click(mark(c, story.quests[30].id));
    await press('Escape');
    expect([chosenInAddress(), c.querySelector('[data-chip="you"]')?.getAttribute('aria-pressed'), left]).toEqual(['story-map', 'true', 0]);
    await press('Escape');
    expect([c.querySelector('[data-chip="you"]')?.getAttribute('aria-pressed'), left]).toEqual(['false', 0]);
    await press('Escape');
    expect(left).toBe(1);
  });

  it('names its keys in the list of shortcuts', () => {
    const rows = shortcutsFor({ scopes: ['map', 'room'], surfaces: { room: 'story' } })[0];
    expect(rows.title).toBe('On the Story map');
    expect(rows.rows.flatMap((r) => r.keys)).toEqual(expect.arrayContaining(['F', 'N', 'Shift N', 'Enter', 'Esc', '\u2190']));
  });
});

describe('the map on a phone', () => {
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ matches: q.includes('720px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  });
  const pane = (c: Element) => c.querySelector('[data-testid="floor-story"]')?.getAttribute('data-pane');
  const heads = (c: Element) => [...c.querySelectorAll('[data-act-head]')].map((e) => e.firstChild?.textContent);
  const acts = (c: Element) => [...c.querySelectorAll<HTMLButtonElement>('nav[aria-label="Acts"] button')];

  it('shows one act at a time, and each quest of every act can be reached', async () => {
    const c = await mountMap(story);
    expect(acts(c)).toHaveLength(8);
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      await click(acts(c)[i]);
      expect(heads(c)).toHaveLength(1);
      for (const e of c.querySelectorAll('[data-role="story-board"] [data-q]')) seen.add(e.getAttribute('data-q')!);
    }
    expect(seen.size).toBe(240);
  });

  it('opens the chosen quest as its own pane; Back and Esc step out the way you came', async () => {
    const c = await mountMap(story);
    await click(acts(c)[2]);
    const q = story.quests.find((x) => x.act === 'a2' && x.needs.length)!;
    expect(pane(c)).toBe('board');
    await click(mark(c, q.id));
    expect(pane(c)).toBe('quest');
    const need = c.querySelector<HTMLButtonElement>('[data-list="It needs first"] [data-row-quest]')!;
    const next = need.getAttribute('data-row-quest');
    await click(need);
    expect(chosenInAddress()).toBe(`story-map/quest:${next}`);
    await act(async () => { window.history.back(); });
    await settle();
    expect(chosenInAddress()).toBe(`story-map/quest:${q.id}`);
    await press('Escape');
    await settle();
    expect([pane(c), chosenInAddress()]).toEqual(['board', 'story-map']);
  });
});
