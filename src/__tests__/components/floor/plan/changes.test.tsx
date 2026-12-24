/** What changed since the owner last looked: one comparison, a rule for each kind of change, and the list. */
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { compare, headline, type RoomChange } from '@/components/floor/plan/changes/compare';
import { ChangesList } from '@/components/floor/plan/changes/ChangesList';
import { COUNTING, HALL, firstNotes, readNotes, readingsOf, recounted, writeNotes, type Notes } from '@/components/floor/plan/changes/notes';
import { KEY, marksOf, settled, useSeen } from '@/components/floor/plan/seen';
import { summarize } from '@/components/floor/plan/summary';
import { navigate } from '@/components/floor/shell/route';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });

const DAY = new Date(2026, 11, 22, 12);
const room = (n: number, states: Record<string, number> = {}, more: Partial<FloorL0Area> = {}): FloorL0Area => ({ id: 'crates', group: 'assets', label: 'Crates', state: 'measured', metrics: [{ label: 'crates', value: n, breakdown: { done: 0, ...states } }], ...more });
const tech = (value: string | number, target?: number): FloorL0Area => ({ id: 'tech', group: 'core', label: 'Tech', state: 'measured', metrics: [{ label: 'frame time', value, ...(target ? { target, better: 'lower' as const } : {}) }] });
const problem = (id: string, title: string) => ({ id, rank: 1, kind: 'bug', dimension: 'x', area: 'crates', severity: 'high', title, openedAt: '2026-12-20' });
type L0 = Pick<FloorL0, 'gameId' | 'blockers'>;
const sumsOf = (areas: readonly FloorL0Area[]) => areas.map((a) => summarize(a, undefined));
const read = (areas: readonly FloorL0Area[], l0?: L0) => readingsOf(sumsOf(areas), l0);
const diff = (before: readonly FloorL0Area[], after: readonly FloorL0Area[], l0?: { was?: L0; is?: L0 }): RoomChange[] =>
  compare(read(after, l0?.is), firstNotes(read(before, l0?.was), DAY), new Set(after.map((a) => a.id)));
const lines = (list: RoomChange[]) => list.flatMap((x) => x.lines.map((l) => `${l.tone}: ${l.text}`));

describe('each kind of change', () => {
  it('nothing changed is no line', () => { expect(diff([room(9)], [room(9)])).toEqual([]); });
  it('more entries are new, fewer are worse', () => {
    expect(lines(diff([room(9)], [room(12)]))).toEqual(['new: 3 more crates: 9 to 12']);
    expect(lines(diff([room(12)], [room(9)]))).toEqual(['worse: 3 fewer crates: 12 to 9']);
  });
  it('done that fell is worse, even while the count rose', () => {
    expect(lines(diff([room(9, { done: 9 })], [room(14, { done: 4, todo: 10 })]))).toEqual(['worse: done fell from 9 to 4', 'worse: missing: 0 to 10', 'new: 5 more crates: 9 to 14']);
  });
  it('records that went from missing to partial are better', () => {
    expect(lines(diff([room(12, { todo: 12 })], [room(12, { partial: 12 })]))).toEqual(['better: missing: 12 to 0', 'better: partial: 0 to 12']);
  });
  it('reported work that got proven moved up, not away', () => {
    expect(lines(diff([room(4, { reported: 4 })], [room(4, { done: 4 })]))).toEqual(['better: done: 0 to 4']);
  });
  it('a check that now fails, and one that passes again', () => {
    expect(lines(diff([tech('pass')], [tech('fail')]))).toEqual(['worse: check \u201Cframe time\u201D fails now']);
    expect(lines(diff([tech(20, 16)], [tech(12, 16)]))).toEqual(['better: check \u201Cframe time\u201D passes now']);
  });
  it('a failing check of a decision, in a room that counts nothing', () => {
    const ai = (names: string[]): FloorL0Area => ({ id: 'saving', group: 'gameplay', label: 'Saving', state: 'decision-only', metrics: [], decisions: { area: 'Saving', status: 'partial', counts: {}, dimensions: 1, ...(names.length ? { failing: { names } } : {}) } });
    expect(lines(diff([ai([])], [ai(['loads'])]))).toEqual(['worse: check \u201Cloads\u201D fails now']);
    expect(lines(diff([ai(['loads'])], [ai([])]))).toEqual(['better: check \u201Cloads\u201D no longer fails']);
  });
  it('a room that lost its source, and one that is gone', () => {
    expect(lines(diff([room(9)], [room(9, {}, { state: 'no-source', metrics: [] })]))).toEqual(['worse: not counted any more: was Measured, now No source yet']);
    const [gone] = diff([room(9), tech('pass')], [tech('pass')]);
    expect(gone).toMatchObject({ label: 'Crates', gone: true, lines: [{ tone: 'worse', text: 'no longer on the plan' }] });
  });
  it('a new room is new, also one with decisions only', () => {
    const ai: FloorL0Area = { id: 'saving', group: 'gameplay', label: 'Saving', state: 'decision-only', metrics: [] };
    expect(lines(diff([], [ai]))).toEqual(['new: new room: Decided, not counted']);
  });
  it('a new problem is worse, a closed one better', () => {
    const l0 = (b: ReturnType<typeof problem>[]): L0 => ({ gameId: 'g', blockers: b });
    expect(lines(diff([room(9)], [room(9)], { was: l0([]), is: l0([problem('a', 'Crates fall through')]) }))).toEqual(['worse: new problem: Crates fall through']);
    expect(lines(diff([room(9)], [room(9)], { was: l0([problem('a', 'x')]), is: l0([]) }))).toEqual(['better: 1 problem closed']);
  });
  it('a room that can not be read is never a loss, and reading it again is not a first count', () => {
    const broken = room(9, {}, { state: 'no-source', metrics: [], damage: 'Its records could not be read.' });
    expect(lines(diff([room(9, { done: 9 })], [broken]))).toEqual(['worse: could not be read: Its records could not be read.']);
    // Opened while unreadable, then readable again: compared with what it was before.
    const before = firstNotes(read([room(9, { done: 9 })]), DAY), seen = settled(before.rooms.get('crates'), read([broken]).get('crates')!, '2026-12-23');
    const after: Notes = { ...before, rooms: new Map([['crates', seen]]) };
    expect(compare(read([broken]), after, new Set(['crates']))).toEqual([]);
    expect(lines(compare(read([room(9, { done: 9 })]), after, new Set(['crates'])))).toEqual(['better: can be read again']);
    // A lost picture explains no fall, and damage already noted hides none.
    const gone = '1 of 2 picture files are gone from the game folder';
    expect(lines(diff([room(9, { done: 9 })], [room(9, { done: 8, todo: 1 }, { damage: gone })]))).toContain('worse: done fell from 9 to 8');
    expect(lines(diff([room(9, { done: 9 }, { damage: gone })], [room(9, { done: 8, todo: 1 }, { damage: gone })]))).toContain('worse: done fell from 9 to 8');
    // Never read before.
    expect(lines(diff([broken], [room(9)]))).toEqual(['better: can be read again']);
  });
});

describe('the list, the marks and the line', () => {
  const list = diff([room(9), tech('pass')], [room(12), tech('fail')]);
  it('put the worst room first and agree with the marks', () => {
    expect(list.map((x) => x.id)).toEqual(['tech', 'crates']);
    expect([...marksOf(list).keys()].sort()).toEqual(['crates', 'tech']);
    expect(marksOf(list).get('crates')).toEqual({ more: 3, words: '3 more crates: 9 to 12 since 22 Dec' });
    expect(headline(list, '2026-12-22')).toBe('2 changes in 2 rooms since 22 Dec');
  });
});

describe('the notes', () => {
  it('survive storage; a damaged line only loses its own room', () => {
    const notes = firstNotes(read([room(9), tech('pass')]), DAY);
    expect(readNotes(writeNotes(notes))).toEqual(notes);
    expect([...readNotes(`${writeNotes(notes)}\nnonsense`).rooms.keys()]).toEqual(['crates', 'tech']);
  });
  it('from before are read, and a change of counting is not shown as a change of the game', () => {
    const readings = read([room(12, { done: 2, reported: 5 })]);
    const notes = recounted(readNotes('crates\t9\tcrates\t7\tmeasured\t2026-12-01'), readings, '2026-12-22');
    expect(notes).toMatchObject({ counting: COUNTING, notice: true });
    expect(lines(compare(readings, notes, new Set(['crates'])))).toEqual(['new: 3 more crates: 9 to 12']);
    expect(recounted(notes, readings, '2026-12-23')).toBe(notes);
  });
});

describe('in the browser', () => {
  const cache = new WeakMap<FloorL0Area[], ReturnType<typeof sumsOf>>();
  const sumsOfKept = (a: FloorL0Area[]) => cache.get(a) ?? (cache.set(a, sumsOf(a)), cache.get(a)!);
  const useRooms = (a: FloorL0Area[]) => useSeen('g', sumsOfKept(a), true);
  const open = (areas: FloorL0Area[]) => renderHook(useRooms, { initialProps: areas });

  it('an empty game keeps an empty note, so its first rooms are new', () => {
    const { result, rerender } = open([]);
    rerender([room(9)]);
    expect(result.current.list.map((x) => x.lines[0].text)).toEqual(['new room: 9 crates']);
  });
  it('keeps a change until the room is opened, and does not settle what changes while it is open', () => {
    const first = [room(9)], more = [room(12)], again = [room(15)];
    const { result, rerender } = open(first);
    rerender(more);
    expect(result.current.list).toHaveLength(1);
    act(() => navigate({ layer: 'room', room: 'crates' }));
    expect(result.current.list).toEqual([]);
    rerender(again);
    expect(result.current.list).toHaveLength(1);
    act(() => navigate({ layer: 'plan' }, 'replace'));
    expect(result.current.list).toHaveLength(1);
  });
  it('marks all as seen, and takes it back once', () => {
    const { result, rerender } = open([room(9)]);
    rerender([room(12)]);
    act(() => result.current.markAll());
    expect(result.current.list).toEqual([]);
    act(() => result.current.undo?.());
    expect(result.current.list).toHaveLength(1);
    expect(result.current.undo).toBeNull();
  });
  it('storage that is off breaks nothing', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new Error('off'); } });
    try {
      const { result } = open([room(9)]);
      expect(result.current.list).toEqual([]);
      act(() => result.current.markAll());
    }
    finally { Object.defineProperty(window, 'localStorage', real); }
    expect(window.localStorage.getItem(`${KEY}g`)).toBeNull();
  });
  it('draws no line without a change; with one, a button that opens the list and each room', () => {
    const none = { changes: new Map(), list: [], since: '2026-12-22', notice: false, dismiss: () => {}, markAll: () => {}, undo: null };
    expect(render(<ChangesList seen={none} onOpen={() => {}} />).container.textContent).toBe('');
    cleanup();
    const opened: string[] = [];
    const { container } = render(<ChangesList seen={{ ...none, list: diff([room(9)], [room(12)]) }} onOpen={(id) => opened.push(id)} />);
    fireEvent.click(container.querySelector('button')!);
    expect(container.querySelector('dialog')?.textContent).toContain('this browser only');
    fireEvent.click([...container.querySelectorAll('dialog li button')][0]);
    expect(opened).toEqual(['crates']);
    expect(container.querySelector('dialog')).toBeNull();
  });
  it('the Hall is where a problem without a room is listed', () => {
    const l0: L0 = { gameId: 'g', blockers: [{ ...problem('a', 'Nothing holds this'), area: 'nowhere' }] };
    expect(diff([room(9)], [room(9)], { was: { gameId: 'g', blockers: [] }, is: l0 }).map((x) => x.id)).toEqual([HALL]);
  });
});
