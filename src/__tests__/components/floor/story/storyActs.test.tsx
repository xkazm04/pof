/** Acting from the Story map: a thought about a quest or a problem, the quest's page and back, its link, and the ways in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { OnStoryMap } from '@/components/floor/story/OnStoryMap';
import { forgetStoryViews, viewOf } from '@/components/floor/story/session';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { RoomRail } from '@/components/floor/rooms/rail/RoomRail';
import { doorsOf } from '@/components/floor/rooms/model/doors';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorStory } from '@/lib/floor/model/story';
import { bigStory } from './bigStory';
import { chosenInAddress, click, mark, mountMap, settle, sourceOf } from './mapRoom';

const story = bigStory(60);
const withRecord = story.quests.find((q) => q.tell && q.page && q.kind === 'quest')!;
const acts = (c: Element) => c.querySelector('[data-role="story-acts"]')!;
const button = (root: Element, text: string) => [...root.querySelectorAll<HTMLElement>('button, a')].find((b) => b.textContent === text)!;
let wrote: string[] = [];

beforeEach(() => {
  window.history.replaceState(null, '', '/?g=smoke-run&at=story-map');
  wrote = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { wrote.push(t); } } });
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('nothing is written from the map'))));
  thoughtMemory.change('smoke-run', { canHand: true });
});
afterEach(() => {
  // Nothing on the map writes to the server by itself.
  expect(fetch).not.toHaveBeenCalled();
  cleanup(); forgetStoryViews(); thoughtMemory.forget(); vi.unstubAllGlobals();
});

describe('a chosen quest', () => {
  it('opens the thought composer about its record, and the shortcut speaks about it while it is chosen', async () => {
    const c = await mountMap(story);
    await click(mark(c, withRecord.id));
    act(() => thoughtMemory.attachOpen('smoke-run'));
    expect(thoughtMemory.of('smoke-run').records?.items.map((i) => i.id)).toEqual([withRecord.tell!.id]);
    thoughtMemory.change('smoke-run', { records: null });
    await click(button(acts(c), 'Tell an agent about this'));
    const k = thoughtMemory.of('smoke-run');
    expect([k.asked, k.records?.room, k.records?.page?.key]).toEqual([true, 'quests', withRecord.page!.key]);
    // Let go of the quest: the composer is about nothing again.
    await click(mark(c, withRecord.id));
    thoughtMemory.change('smoke-run', { records: null });
    act(() => thoughtMemory.attachOpen('smoke-run'));
    expect(thoughtMemory.of('smoke-run').records).toBeNull();
  });

  it('that can not be reached says why, by the button and by the shortcut; one with nothing wrong says nothing', async () => {
    const c = await mountMap(story);
    const stuck = story.quests.find((q) => q.stuck && q.tell)!, fine = story.quests.find((q) => !q.stuck && q.tell)!, text = () => thoughtMemory.of('smoke-run').text;
    await click(mark(c, stuck.id));
    act(() => thoughtMemory.attachOpen('smoke-run'));
    const says = `The Story map says: \u201C${stuck.title}\u201D can not be reached. ${stuck.stuck!.say} `;
    expect(text()).toBe(says);
    await click(button(acts(c), 'Tell an agent about this'));
    expect(text()).toBe(says);
    // Its sentence is not carried over to a quest it does not speak of, nor to a list of records.
    await click(mark(c, fine.id));
    await click(button(acts(c), 'Tell an agent about this'));
    expect(text()).toBe('');
    await click(mark(c, stuck.id));
    act(() => thoughtMemory.attachOpen('smoke-run'));
    act(() => thoughtMemory.handOver('smoke-run', { room: 'quests', roomName: 'Quests', items: [{ id: fine.id, name: fine.title, open: [] }] }));
    expect(text()).toBe('');
  });

  it('that is no record offers the request to copy instead', async () => {
    const bare: FloorStory = { ...story, quests: story.quests.map((q) => (q.id === withRecord.id ? { ...q, tell: undefined, page: undefined } : q)) };
    const c = await mountMap(bare);
    await click(mark(c, withRecord.id));
    expect(button(acts(c), 'Open the quest')).toBeUndefined();
    await click(button(acts(c), 'Copy a request about this'));
    expect(wrote[0]).toContain(withRecord.title);
  });

  it('copies the address of exactly this quest', async () => {
    const c = await mountMap(story);
    await click(mark(c, withRecord.id));
    await click(button(acts(c), 'Copy a link'));
    expect(wrote).toEqual([`${window.location.origin}/?g=smoke-run&at=story-map/quest:${withRecord.id}`]);
  });

  it('opens its own page, and Back returns with the quest chosen and the open places kept', async () => {
    const c = await mountMap(story);
    await click(c.querySelector('[data-role="story-board"] [data-open]')!);
    fireEvent.scroll(c.querySelector('[data-role="story-board"]')!, { target: { scrollTop: 240 } });
    await click(mark(c, withRecord.id));
    await click(button(acts(c), 'Open the quest'));
    expect(chosenInAddress()).toBe(`quests/record:${withRecord.page!.key}`);
    cleanup();
    await act(async () => { window.history.back(); });
    await settle();
    expect(chosenInAddress()).toBe(`story-map/quest:${withRecord.id}`);
    const again = await mountMap(story);
    expect(again.querySelector('[data-role="story-quest"]')?.getAttribute('data-quest')).toBe(withRecord.id);
    expect(again.querySelector('[data-open][aria-expanded="true"]')).not.toBeNull();
    expect(viewOf('smoke-run').top).toBe(240);
  });
});

describe('a problem', () => {
  it('hands the first quest it is about to the composer', async () => {
    const c = await mountMap(story);
    const problem = c.querySelector(`[data-problem="${story.problems[0].id}"]`)!;
    await click(button(problem, 'Tell an agent about this'));
    expect(thoughtMemory.of('smoke-run').records?.items[0].id).toBe(story.problems[0].quests[0]);
    expect(thoughtMemory.of('smoke-run').text).toContain(story.problems[0].say);
    expect(thoughtMemory.of('smoke-run').asked).toBe(true);
  });

  it('looked at after another one brings its own sentence; words the owner wrote stay', async () => {
    const [a, b] = story.quests.filter((q) => q.tell).slice(3, 5);
    const c = await mountMap({ ...story, problems: [a, b].map((q) => ({ id: q.id, kind: 'lost-need' as const, say: `${q.title} waits for nothing.`, quests: [q.id] })) });
    const tell = (id: string) => click(button(c.querySelector(`[data-problem="${id}"]`)!, 'Tell an agent about this'));
    const kept = () => { const k = thoughtMemory.of('smoke-run'); return [k.records?.items[0].id, k.text]; };
    await tell(a.id);
    await tell(b.id);
    expect(kept()).toEqual([b.tell!.id, `The Story map says: ${b.title} waits for nothing. `]);
    thoughtMemory.change('smoke-run', { text: `${kept()[1]}Leave it out.` });
    await tell(a.id);
    expect(kept()).toEqual([a.tell!.id, `The Story map says: ${b.title} waits for nothing. Leave it out.`]);
  });

  it('that names no record offers the request to copy', async () => {
    const lost: FloorStory = { ...story, problems: [{ id: 'x', kind: 'story-check', say: 'The ending is never reached.', quests: [] }] };
    const c = await mountMap(lost);
    await click(button(c.querySelector('[data-problem="x"]')!, 'Copy a request about this'));
    expect(wrote[0]).toContain('The ending is never reached.');
  });
});

describe('the ways in', () => {
  it('a room\u2019s rail opens the map in the app', () => {
    const doors = doorsOf(floorFixture('rtai').l0, 'rtai', 'acts');
    const r = render(<RoomRail current="acts" group={null} wing="" rooms={[]} plan={null} art={() => ({ src: '', fallback: '' }) as never} graphics={false} onBack={() => {}} doors={doors} />);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => { r.getByTestId('room-story-map').dispatchEvent(click); });
    expect([click.defaultPrevented, chosenInAddress()]).toEqual([true, 'story-map']);
  });

  it('a quest\u2019s own page links to it chosen; a page no quest names has no link', async () => {
    const r = render(<OnStoryMap source={sourceOf(story)} gameId="smoke-run" pages={[{ kind: 'record', key: withRecord.page!.key }]} />);
    const link = await r.findByRole('link', { name: 'On the Story map' });
    expect(link.getAttribute('href')).toContain(`at=story-map/quest:${withRecord.id}`);
    fireEvent.click(link);
    expect(chosenInAddress()).toBe(`story-map/quest:${withRecord.id}`);
    cleanup();
    const none = render(<OnStoryMap source={sourceOf(story)} gameId="smoke-run" pages={[{ kind: 'quest', key: 'nobody' }]} />);
    await settle();
    expect(none.container.innerHTML).toBe('');
    cleanup();
    const map = render(<OnStoryMap source={sourceOf(story)} gameId="smoke-run" pages={[{ kind: 'questmap', key: 'act-1' }]} orMap />);
    expect((await map.findByRole('link', { name: 'On the Story map' })).getAttribute('href')).toContain('at=story-map');
  });
});
