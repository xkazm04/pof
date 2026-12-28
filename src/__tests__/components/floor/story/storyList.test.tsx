/** The filter as a list one can walk: what the pane shows, what stays lit, where a step goes, and where one comes back to. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { bigStory } from './bigStory';
import { chosenInAddress, click, mark, mountMap, press, settle } from './mapRoom';
import { forgetStoryViews } from '@/components/floor/story/session';
import type { FloorStory } from '@/lib/floor/model/story';

const story = bigStory(240);
const real = window.matchMedia;
beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'); });
afterEach(() => { cleanup(); forgetStoryViews(); window.matchMedia = real; });

const chip = (c: Element, id: string) => c.querySelector<HTMLElement>(`[data-chip="${id}"]`)!;
const listed = (c: Element) => [...c.querySelectorAll<HTMLElement>('[data-role="story-listed"] [data-row-quest]')];
const lit = (c: Element) => [...c.querySelectorAll<HTMLElement>('[data-role="story-board"] [data-q]:not([data-dim])')].map((e) => e.dataset.q!);
const pane = (c: Element) => c.querySelector<HTMLElement>('aside')!;
const at = (id: string | undefined) => `story-map/quest:${id}`;

describe('a filter', () => {
  it('lists the quests it leaves, act by act, and says what it is about', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'missing'));
    const missing = story.quests.filter((q) => q.state === 'missing').map((q) => q.id);
    expect(listed(c).map((e) => e.dataset.rowQuest).sort()).toEqual([...missing].sort());
    expect([...c.querySelectorAll<HTMLElement>('[data-role="story-listed"] [data-act]')].map((e) => e.dataset.act)).toEqual([...story.acts.map((a) => a.title).filter((t) => story.quests.some((q) => q.state === 'missing' && story.acts.find((a) => a.id === q.act)?.title === t)), 'No act recorded']);
    await click(chip(c, 'stuck'));
    expect(pane(c).textContent).toContain(story.quests.find((q) => q.stuck?.kind === 'cause')!.stuck!.say);
  });

  it('is walked with N and with the buttons of a quest, round and round, and says where one is', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'missing'));
    const ids = listed(c).map((e) => e.dataset.rowQuest);
    await click(listed(c)[1]);
    expect(pane(c).textContent).toContain(`2 of ${ids.length}`);
    await press('n');
    expect(chosenInAddress()).toBe(at(ids[2]));
    await click(c.querySelector('[aria-label="Previous quest"]')!);
    await click(c.querySelector('[aria-label="Previous quest"]')!);
    await press('n', { shiftKey: true });
    expect(chosenInAddress()).toBe(at(ids[ids.length - 1]));
    await press('n');
    expect(chosenInAddress()).toBe(at(ids[0]));
  });

  it('goes on from where the walk stopped after a look at a quest outside the list', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'missing'));
    const ids = listed(c).map((e) => e.dataset.rowQuest);
    await click(listed(c)[4]);
    await click(mark(c, story.quests.find((q) => q.state === 'done')!.id));
    expect(c.querySelector('[aria-label="Next quest"]')).toBeNull();
    await press('n');
    expect(chosenInAddress()).toBe(at(ids[5]));
  });

  it('comes back to the row that was opened, with the list where it was', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'missing'));
    pane(c).scrollTop = 640;
    fireEvent.scroll(pane(c));
    const row = listed(c)[12], id = row.dataset.rowQuest;
    act(() => row.focus());
    await click(row);
    expect(pane(c).scrollTop).toBe(0);
    expect(document.activeElement?.tagName).toBe('H2');
    await press('Escape');
    expect(pane(c).scrollTop).toBe(640);
    expect((document.activeElement as HTMLElement).dataset.rowQuest).toBe(id);
    await click(chip(c, 'done'));
    expect(pane(c).scrollTop).toBe(0);
  });
});

describe('the search', () => {
  it('lights what it finds on the board, over a filter and over a chosen quest', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'missing'));
    await click(listed(c)[0]);
    fireEvent.change(c.querySelector('input[type="search"]')!, { target: { value: 'harbour' } });
    expect(lit(c).sort()).toEqual(story.quests.filter((q) => q.place === 'p0').map((q) => q.id).sort());
    expect(c.querySelector('[data-role="story-board"] [data-chosen]')).toBeNull();
    fireEvent.change(c.querySelector('input[type="search"]')!, { target: { value: '' } });
    expect(lit(c)).toHaveLength(story.quests.filter((q) => q.state === 'missing').length);
  });
});

describe('a quest with a problem', () => {
  it('says what the story check found in it, and names the circle it waits in', async () => {
    const [a, b, x] = story.quests.filter((q) => q.kind === 'quest' && !q.stuck);
    const say = `\u201C${a.title}\u201D and \u201C${b.title}\u201D wait for each other, so none of them can start.`;
    const wrong: FloorStory = {
      ...story,
      quests: story.quests.map((q) => (q.id === a.id || q.id === b.id ? { ...q, stuck: { kind: 'cause' as const, say: 'It is part of a circle.' } } : q)),
      problems: [...story.problems, { id: 'loop', kind: 'loop', say, quests: [a.id, b.id] }, { id: 'check', kind: 'story-check', say: `\u201C${x.title}\u201D leads to no ending.`, quests: [x.id] }],
    };
    const c = await mountMap(wrong), said = () => [...c.querySelectorAll('[data-role="story-wrong"]')].map((e) => e.textContent);
    await click(mark(c, b.id));
    expect(said()).toEqual([say]);
    await click(mark(c, x.id));
    expect(said()).toEqual([`\u201C${x.title}\u201D leads to no ending.`]);
    // Its one reason is said once, by the line that it can not be reached.
    await click(mark(c, story.problems[0].quests[0]));
    expect(said()).toEqual([]);
    expect(pane(c).textContent).toContain('1 of 3 with a problem');
  });
});

describe('the list on a phone', () => {
  it('stands in the place of the board, and Back returns to it however many quests were walked', async () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes('720px'), addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    const c = await mountMap(story), room = () => c.querySelector('[data-testid="floor-story"]')?.getAttribute('data-pane');
    await click(chip(c, 'missing'));
    expect(room()).toBe('list');
    await click(listed(c)[3]);
    await click(c.querySelector('[aria-label="Next quest"]')!);
    await click(c.querySelector('[aria-label="Next quest"]')!);
    expect(room()).toBe('quest');
    await act(async () => { window.history.back(); });
    await settle();
    expect([room(), chosenInAddress()]).toEqual(['list', 'story-map']);
  });
});
