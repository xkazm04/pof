/** The board of the Story map at the sizes it is built for: every quest on it once, and every number counted from the story. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { bigStory } from './bigStory';
import { click, chosenInAddress, mark, mountMap, Room, sourceOf } from './mapRoom';
import { forgetStoryViews } from '@/components/floor/story/session';
import { buildBoard } from '@/components/floor/story/model';
import { storyLinks } from '@/lib/floor/story/links';
import { UI_TIMEOUTS } from '@/lib/constants';
import { err } from '@/types/result';
import type { FloorStory } from '@/lib/floor/model/story';

const drawn = vi.hoisted(() => ({ marks: 0 }));
vi.mock('@/components/floor/story/Mark', async (load) => {
  const real = await load<typeof import('@/components/floor/story/Mark')>();
  const { createElement, memo } = await import('react');
  const inner = (real.Mark as unknown as { type: (p: object) => unknown }).type;
  return { Mark: memo((p: object) => { drawn.marks += 1; return createElement(inner as never, p); }) };
});

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=story-map'); });
afterEach(() => { cleanup(); forgetStoryViews(); vi.useRealTimers(); });

const ids = (c: Element) => [...c.querySelectorAll('[data-role="story-board"] [data-q]')].map((e) => e.getAttribute('data-q'));
const chip = (c: Element, id: string) => c.querySelector(`[data-chip="${id}"]`);
const num = (c: Element, id: string) => Number(chip(c, id)?.querySelector('b')?.textContent?.replace(/,/g, '') ?? 0);

describe.each([14, 240, 800])('a story of %i quests', (size) => {
  const story = bigStory(size);
  it('draws one mark for each quest, and keeps each one when every place is open', async () => {
    const c = await mountMap(story);
    expect(ids(c).sort()).toEqual(story.quests.map((q) => q.id).sort());
    for (const b of c.querySelectorAll('[data-role="story-board"] [data-open]')) fireEvent.click(b);
    expect(ids(c).sort()).toEqual(story.quests.map((q) => q.id).sort());
    expect(c.querySelector('[data-role="story-board"]')?.getAttribute('data-size')).toBe(size > 400 ? 'small' : null);
  });

  it('counts only what the story holds, and draws no chip that would show 0', async () => {
    const c = await mountMap(story);
    expect(num(c, 'you')).toBe(story.quests.filter((q) => q.you).length);
    expect(num(c, 'stuck')).toBe(story.quests.filter((q) => q.stuck).length);
    for (const state of ['done', 'reported', 'partial', 'missing', 'unknown', 'n/a', 'proposed']) expect(num(c, state)).toBe(story.quests.filter((q) => q.state === state).length);
    expect(chip(c, 'proposed')).toBeNull();
    const head = c.querySelector('[data-role="story-head"]')?.textContent ?? '';
    expect(head).toContain(`${size.toLocaleString('en-US')} quests`);
    const board = buildBoard(story);
    expect(board.columns.reduce((n, x) => n + x.count, 0)).toBe(size);
  });
});

describe('the board', () => {
  const story = bigStory(240);
  it('has acts across, the main story on top, places down and a column and a row only for what is missing', async () => {
    const c = await mountMap(story);
    expect([...c.querySelectorAll('[data-act-head]')].map((e) => e.firstChild?.textContent)).toEqual([...story.acts.map((a) => a.title), 'No act recorded']);
    const names = [...c.querySelectorAll('[data-role="story-board"] [data-kind] b')].map((e) => e.textContent);
    expect(names[0]).toBe('Main story');
    expect(names[names.length - 1]).toBe('No place recorded');
    const plain = bigStory(14);
    expect(buildBoard(plain).columns.map((x) => x.title)).toEqual(plain.acts.map((a) => a.title));
  });

  it('falls back to storylines, then to one row, when places are not recorded', () => {
    const base = bigStory(60);
    const noPlace: FloorStory = { ...base, places: [], quests: base.quests.map((q) => ({ ...q, place: null })) };
    expect(buildBoard(noPlace).rows.map((r) => r.name).slice(0, 2)).toEqual(['Main story', base.lines[0].name]);
    const bare: FloorStory = { ...noPlace, lines: [], quests: noPlace.quests.map((q) => ({ ...q, line: null })) };
    expect(buildBoard(bare).rows.map((r) => r.name)).toEqual(['Main story', 'Quests']);
  });

  it('says of a mark its title, act, storyline, state and whether it is stuck or waits', async () => {
    const c = await mountMap(story);
    const stuck = story.quests.find((q) => q.stuck && q.line)!, you = story.quests.find((q) => q.you)!;
    const line = story.lines.find((l) => l.id === stuck.line)!.name;
    expect(mark(c, stuck.id).getAttribute('aria-label')).toMatch(new RegExp(`^${stuck.title.replace(/\./g, '\\.')}\\. .+, ${line}, .+, can not be reached`));
    expect(mark(c, you.id).getAttribute('aria-label')).toContain('waits for you');
    expect(mark(c, you.id).textContent).toBe('?');
    expect(mark(c, story.quests.find((q) => q.stuck?.kind === 'cause')!.id).textContent).toBe('!');
  });

  it('filters by a chip and counts the same', async () => {
    const c = await mountMap(story);
    await click(chip(c, 'stuck')!);
    expect(c.querySelectorAll('[data-role="story-board"] [data-q]:not([data-dim])')).toHaveLength(num(c, 'stuck'));
  });

  it('chooses a quest: address, pane, outlines; a second press lets it go', async () => {
    const c = await mountMap(story);
    const links = storyLinks(story.quests);
    const q = story.quests.find((x) => x.needs.length > 1 && links.opens(x.id).length)!;
    await click(mark(c, q.id));
    expect(chosenInAddress()).toBe(`story-map/quest:${q.id}`);
    expect(c.querySelector('[data-role="story-quest"]')?.getAttribute('data-quest')).toBe(q.id);
    expect(mark(c, q.id).getAttribute('data-rel')).toBe('me');
    for (const n of q.needs) expect(mark(c, n).getAttribute('data-rel')).toBe('needs');
    for (const n of links.opens(q.id)) expect(mark(c, n).getAttribute('data-rel')).toBe('opens');
    expect(c.querySelectorAll('[data-role="story-wires"] path[data-side="opens"]').length).toBeLessThanOrEqual(12);
    await click(mark(c, q.id));
    expect(chosenInAddress()).toBe('story-map');
    expect(c.querySelector('[data-role="story-look"]')).not.toBeNull();
  });

  it('redraws only the marks whose relation changed when a quest is chosen, at 800', async () => {
    const big = bigStory(800);
    const c = await mountMap(big);
    const links = storyLinks(big.quests);
    const [a, b] = big.quests.filter((q) => q.kind === 'quest' && q.needs.length).slice(30, 32);
    await click(mark(c, a.id));
    drawn.marks = 0;
    await click(mark(c, b.id));
    const related = new Set([a, b].flatMap((q) => [q.id, ...q.needs, ...links.opens(q.id)]));
    process.stdout.write(`story map, 800 quests: ${drawn.marks} of 800 marks redrawn by one choice (${related.size} related)\n`);
    expect(drawn.marks).toBeGreaterThan(0);
    expect(drawn.marks).toBeLessThanOrEqual(related.size);
  });

  it('says only that nothing is recorded to come first, and draws no link between scenes that record none', async () => {
    const plan: FloorStory = { ...story, quests: story.quests.map((q) => (q.kind === 'main' ? { ...q, needs: [] } : q)) };
    const c = await mountMap(plan);
    await click(mark(c, 'main-3'));
    expect(c.querySelector('[data-list="It needs first"]')?.textContent).toContain('Nothing recorded that comes first');
    expect(mark(c, 'main-2').getAttribute('data-rel')).toBeNull();
  });

  it('lists what needs a look, five and then the rest, and what is not recorded', async () => {
    const many: FloorStory = { ...story, quests: story.quests.map((q, i) => (i < 8 ? { ...q, you: { say: 'Pick one.' } } : q)) };
    const c = await mountMap(many);
    const look = () => c.querySelector('[data-role="story-look"]')!;
    const n = many.quests.filter((q) => q.you).length;
    expect(look().textContent).toContain(`${n} quests wait for you`);
    await click([...look().querySelectorAll('button')].find((x) => x.textContent === `Show ${n - 5} more`)!);
    expect(look().querySelectorAll('[data-row-quest]')).toHaveLength(n);
    expect(look().querySelectorAll('[data-problem]')).toHaveLength(many.problems.length);
    expect(look().textContent).toContain('1 quest has no act');
    expect(look().textContent).toContain('1 quest has no place');
  });

  it('finds a quest, a person or a place: eight answers, then how many more', async () => {
    const c = await mountMap(story);
    const field = c.querySelector<HTMLInputElement>('input[type="search"]')!;
    fireEvent.change(field, { target: { value: 'harbour' } });
    const all = story.quests.filter((q) => q.place === 'p0').length;
    expect(c.querySelectorAll('[data-role="story-hits"] [data-row-quest]')).toHaveLength(8);
    expect(c.querySelector('[data-role="story-hits"]')?.textContent).toContain(`and ${all - 8} more`);
    fireEvent.change(field, { target: { value: 'zzz' } });
    expect(c.querySelector('[data-role="story-hits"]')?.textContent).toContain('No quest with these words');
  });

  it('says a link to a quest that is gone, with the board behind it', async () => {
    window.history.replaceState(null, '', '/?g=smoke-run&at=story-map/quest:long-gone');
    const c = await mountMap(story);
    expect(c.querySelector('[data-role="story-gone"]')?.textContent).toContain('not on the map');
    expect(ids(c)).toHaveLength(240);
  });
});

describe('the map without a board', () => {
  it('says that no quest is recorded and hands over the request', async () => {
    const r = render(<Room source={sourceOf(null)} />);
    expect((await r.findByRole('heading', { name: 'Story map' })).parentElement?.textContent).toContain('No quest is recorded');
    expect(r.getByRole('button', { name: 'Copy the request for your agent' })).toBeTruthy();
  });

  it('shows the notes of a source that gave no quest, not "nothing recorded"', async () => {
    const story: FloorStory = { ...bigStory(0), quests: [], notes: ['The quest file could not be read.'] };
    const r = render(<Room source={sourceOf(story)} />);
    expect(await r.findByText('The quest file could not be read.')).toBeTruthy();
    expect(r.container.textContent).not.toContain('No quest is recorded');
  });

  it('says a failed read, and reads again when asked', async () => {
    let fail = true;
    const good = sourceOf(bigStory(14));
    const r = render(<Room source={{ ...good, story: async (g) => (fail ? err('the disk is gone') : good.story(g)) }} />);
    expect((await r.findByRole('alert')).textContent).toContain('the disk is gone');
    fail = false;
    fireEvent.click(r.getByRole('button', { name: 'Try again' }));
    expect(await r.findByTestId('floor-story')).toBeTruthy();
    await r.findByRole('group', { name: 'The story, act by act' });
  });

  it('says that a long read is slow', () => {
    vi.useFakeTimers();
    const r = render(<Room source={{ ...sourceOf(null), story: () => new Promise(() => {}) }} />);
    expect(r.container.textContent).toContain('Reading the story');
    act(() => { vi.advanceTimersByTime(UI_TIMEOUTS.floorReadSlow + 10); });
    expect(r.container.querySelector('[data-role="slow-read"]')).not.toBeNull();
  });
});
