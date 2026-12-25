/** The quest page: what it shows of a quest that is only partly written, and where the reader is in its script. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import QuestPage from '@/components/floor/l2/quest';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { QuestSchema, type QuestItem } from '@/lib/floor/model/l2/quest';
import type { FloorL2 } from '@/lib/floor/types';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const ctx: DeskContext = {
  source: {} as DeskContext['source'], gameId: 'gtai', room: 'quests', page: { key: 'q' } as FloorL2, dir: null,
  media: (p) => p, open: () => undefined, dialog: () => undefined, sources: () => undefined, close: () => undefined,
};
const beat = (key: string) => ({ step: { key, title: `Beat ${key}`, state: 'unknown', lines: 0 }, scene: { lines: [] }, twins: [] });
const quest = (more: Record<string, unknown> = {}): QuestItem => QuestSchema.parse({
  kind: 'quest', l1: { node: 'quests', id: 'q' }, title: 'The job', state: 'todo', beats: [beat('a'), beat('b')], cast: [], production: [],
  voice: { lines: 0, final: 0, approved: 0, outdated: 0, recorded: 0, temporary: 0, none: 0 }, systems: [], blockers: [], ...more,
});

describe('the beat rail of a script', () => {
  it('follows the reader as the script scrolls', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest()} />);
    const current = () => container.querySelector('nav [aria-current="true"]')?.textContent ?? '';
    expect(current()).toContain('Beat a');
    const [first, second] = [...container.querySelectorAll('article')];
    const at = (el: Element, top: number) => { el.getBoundingClientRect = () => ({ top, bottom: top + 400, height: 400, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => '' }); };
    at(first, -390); at(second, 10);
    act(() => { second.parentElement?.parentElement?.dispatchEvent(new Event('scroll')); });
    expect(current()).toContain('Beat b');
  });
});

describe('a quest with little written', () => {
  it('says nobody is cast, and leaves no empty paragraph for a missing reason', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest({ goal: 'Teach the claw.' })} />);
    expect(container.textContent).toContain('Nobody is cast yet');
    expect(container.textContent).not.toContain('Cast0');
    expect([...container.querySelectorAll('details p')].every((p) => p.textContent)).toBe(true);
  });
  it('says so when no beat is written', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest({ beats: [] })} />);
    expect(container.textContent).toContain('No beats are written yet');
    expect(container.textContent).not.toContain('In play order');
  });
});

describe('a quest whose reward and fail states are open', () => {
  it('leaves no heading or sentence with nothing after it', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest({ reward: { unlocks: [] }, challenge: { minutes: 5, enemies: 2, waves: 0, heatPeak: 1, fails: [] } })} />);
    expect(container.textContent).not.toContain('It fails when: .');
    expect(container.textContent).toContain('Nothing says yet how it can fail.');
    expect(container.textContent).not.toMatch(/Reward(?!s)/);
  });
});

describe('what the checks said', () => {
  it('shows what stops the quest, what was let through and what stops nothing apart', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest({
      allowed: [{ title: 'The lines read well', detail: 'Let through with a written reason: good enough.' }], warnings: [{ title: 'Says where the game saves', rows: ['only the end saves', 'two', 'three', 'four', 'five', 'six'] }],
    })} />);
    expect(container.textContent).toContain('Did not pass, let through');
    expect(container.textContent).toContain('Let through with a written reason: good enough.');
    expect(container.textContent).toContain('Worth a look, stops nothing');
    expect(container.textContent).not.toContain('What stops it');
    expect(container.querySelector('details summary')?.textContent).toBe('and 2 more');
  });
  it('says only why a quest can not be read, with no count of anything', () => {
    const { container } = render(<QuestPage ctx={ctx} item={quest({ beats: [], state: 'unknown', unreadable: 'The file is not finished.' })} />);
    expect(container.textContent).toContain('This quest can not be read');
    expect(container.textContent).toContain('The file is not finished.');
    expect(container.textContent).not.toMatch(/No beats are written|Nobody is cast|Beats|Lines|steps done|Nothing records/);
  });
});
