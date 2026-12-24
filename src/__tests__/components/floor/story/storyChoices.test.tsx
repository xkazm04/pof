// @vitest-environment jsdom
/** What each choice changes, in the quest's pane, and the list of endings beside the problems. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { forgetStoryViews } from '@/components/floor/story/session';
import { bigStory } from './bigStory';
import { chosenInAddress, click, mark, mountMap } from './mapRoom';

const story = bigStory(240);
const told = story.quests.find((q) => q.choices)!;
const title = (id: string) => story.quests.find((q) => q.id === id)!.title;
const button = (root: Element, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!;

beforeEach(() => window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'));
afterEach(() => { cleanup(); forgetStoryViews(); vi.restoreAllMocks(); });

describe('what each choice changes', () => {
  it('says what is asked, where each answer goes and what it matters for, six at first', async () => {
    const c = await mountMap(story);
    await click(mark(c, told.id));
    const list = c.querySelector('[data-list="What each choice changes"]')!;
    expect(list.querySelectorAll('[data-choice]')).toHaveLength(6);
    const [money, who, road, wait] = [...list.querySelectorAll('[data-choice]')].map((e) => e.textContent!);
    expect(money).toContain(`Do you take the money?Take itLeads to ${title(told.choices![0].on![0])}, A quiet shrug`);
    expect(money).toContain('It changes something later.');
    expect(money).toContain('3 more');
    expect(who).toContain('Opens the ending: Going home');
    expect(who).toContain('It decides an ending.');
    expect(road).toContain('It changes nothing later.');
    expect(wait).toContain('It also changes something this page can not put into words.');
    expect(wait).not.toContain('It changes');
    await click(button(list, 'Show 1 more'));
    expect(list.querySelectorAll('[data-choice]')).toHaveLength(7);
    await click(list.querySelector('[data-to]')!);
    expect(chosenInAddress()).toContain(told.choices![0].answers[0].to![0]);
  });
});

describe('one quest after another', () => {
  it('keeps one set of actions in the pane, and no key is said twice', async () => {
    const told3 = story.quests.filter((q) => q.kind === 'quest').slice(0, 3);
    const three = { ...story, quests: story.quests.map((q) => (told3.some((t) => t.id === q.id) ? { ...q, choices: told.choices } : q)) };
    const errors = vi.spyOn(console, 'error');
    const c = await mountMap(three);
    for (const q of told3) {
      await click(mark(c, q.id));
      expect(c.querySelectorAll('[data-role="story-acts"]')).toHaveLength(1);
      expect([...c.querySelectorAll('button')].filter((b) => b.textContent === 'Copy a link')).toHaveLength(1);
      expect(c.querySelectorAll('[data-list="What each choice changes"]')).toHaveLength(1);
    }
    expect(errors.mock.calls.filter((a) => String(a[0]).includes('same key'))).toEqual([]);
  });
});

describe('the list of endings', () => {
  it('counts them, names the quests that lead straight there, and says when none does, without adding a problem', async () => {
    const c = await mountMap(story);
    const list = c.querySelector('[data-role="story-endings"]')!;
    expect(list.querySelector('h3')!.textContent).toBe('7 endings');
    expect(list.querySelectorAll('[data-ending]')).toHaveLength(5);
    expect(c.querySelector('[data-role="story-look"]')!.textContent).toContain(`${story.problems.length} problem`);
    await click(button(list, 'Show 2 more'));
    expect(list.querySelector('[data-ending="ending-6"]')!.textContent).toContain('No way leads here.');
    const first = list.querySelector('[data-ending="ending-1"] [data-to]')!;
    expect(first.textContent).toBe(title(story.endings![0].from[0]));
    await click(first);
    expect(chosenInAddress()).toContain(story.endings![0].from[0]);
  });
});
