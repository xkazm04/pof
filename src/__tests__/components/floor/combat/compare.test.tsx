/** One test run against the one before it: which test that is, what counts as a difference, and where the owner reads it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, within } from '@testing-library/react';
import type { CombatResult, CombatValue } from '@/lib/floor/model/combat';
import { changeWords, comparisons, type Compared } from '@/components/floor/combat/compare';
import { runLabel, testMark, testOf } from '@/components/floor/combat/runName';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { bigCombat } from './bigCombat';
import { button, cell, click, mountLab, phone, tiny } from './mapRoom';

const test = (id: string, rows: CombatValue[][], ran: string | null, extra: Partial<CombatResult> = {}): CombatResult =>
  tiny(rows, { id, title: `Test ${id}`, ranAt: ran ? { iso: ran, from: 'file' } : null, ...extra }).results[0];
const OLD = '2026-11-24T10:00:00.000Z', NEW = '2026-12-01T10:00:00.000Z';
const comparedWith = (...a: Parameters<typeof comparisons>) => comparisons(...a).with;
const found = (x: ReturnType<typeof comparedWith>): Compared => { if (!x || x === 'unknown') throw new Error(`no comparison: ${x}`); return x; };
const ways = (now: CombatValue[][], was: CombatValue[][], limits: [number | null, number | null] = [30, 30]) => {
  const a = test('now', now, NEW, { limit: limits[0] }), b = test('was', was, OLD, { limit: limits[1] });
  return found(comparedWith([a, b], a)).views.get('v')!;
};

describe('which test is the one before', () => {
  const now = test('now', [[1, 2], [3, 4]], NEW);
  it('is the newest one that ran earlier, wherever it stands in the list', () => {
    const old = test('old', [[1, 2], [3, 4]], OLD), older = test('older', [[1, 2], [3, 4]], '2026-11-01T10:00:00.000Z'), later = test('later', [[1, 2], [3, 4]], '2026-12-05T10:00:00.000Z');
    expect(found(comparedWith([older, later, now, old], now)).before.id).toBe('old');
    expect(comparedWith([older, later, now, old], older)).toBeNull();
  });

  it('is not a short run of one pair in between', () => {
    const full = test('full', [[1, 2], [3, 4]], OLD), short = test('short', [[9]], '2026-11-30T10:00:00.000Z');
    expect(found(comparedWith([now, short, full], now)).before.id).toBe('full');
  });

  it('is not told when a date is missing, or two of one day do not both say the hour', () => {
    expect(comparedWith([now, test('x', [[1]], null)], now)).toBe('unknown');
    expect(comparedWith([now, test('x', [[1]], '2026-12-01T00:00:00.000Z')], now)).toBe('unknown');
    expect(comparedWith([now], now)).toBeNull();
  });

  it('is none when no pair is in both', () => {
    const other = test('other', [[1]], OLD, { weapons: [{ id: 'spoon', name: 'Spoon' }] });
    expect(comparedWith([now, other], now)).toBeNull();
  });
});

describe('which test the owner picks', () => {
  const now = test('now', [[1, 2], [3, 4]], NEW), old = test('old', [[1, 2], [3, 4]], OLD), older = test('older', [[1, 2], [3, 4]], '2026-11-01T10:00:00.000Z');
  it('stands in place of the one before, also one without a date, or none', () => {
    const undated = test('undated', [[9, 2], [3, 4]], null), later = test('later', [[1, 2], [3, 4]], '2026-12-05T10:00:00.000Z');
    const other = test('other', [[1]], OLD, { weapons: [{ id: 'spoon', name: 'Spoon' }] });
    const all = [later, now, old, older, undated, other];
    // One known to be newer, and one without a pair of this test, are no choice.
    expect(comparisons(all, now).others.map((r) => r.id)).toEqual(['old', 'older', 'undated']);
    expect(found(comparedWith(all, now, 'older')).before.id).toBe('older');
    expect(found(comparedWith(all, now, 'undated')).views.get('v')?.changes).toHaveLength(1);
    expect(comparedWith(all, now, '')).toBeNull();
    expect(comparisons(all, now, '').others).toHaveLength(3);
  });

  it('that is gone gives way to the one before', () => { expect(found(comparedWith([now, old, older], now, 'deleted')).before.id).toBe('old'); });
});

describe('what a test run is called', () => {
  const run = (id: string, title: string, iso: string | null) => ({ id, title, ranAt: iso ? { iso, from: 'file' as const } : null });
  const names = (...all: ReturnType<typeof run>[]) => all.map((r) => testOf(r, all));
  it('is its day while no other run has it', () => {
    expect(names(run('a', 'Matrix', NEW), run('b', 'Matrix', OLD))).toEqual(['the test of 1 December 2026', 'the test of 24 November 2026']);
  });

  it('is never the name of another run: the title tells two of one day apart, else the time, else the id', () => {
    const day = '2026-12-28';
    expect(names(run('a', 'Matrix', `${day}T09:00:00.000Z`), run('b', 'After the claw change', `${day}T15:30:00.000Z`)))
      .toEqual(['the test of 28 December 2026 \u201CMatrix\u201D', 'the test of 28 December 2026 \u201CAfter the claw change\u201D']);
    const same = [run('a', 'Matrix', `${day}T09:00:00.000Z`), run('b', 'Matrix', `${day}T15:30:00.000Z`)];
    expect(names(...same)).toEqual(['the test of 28 December 2026 at 09:00 UTC', 'the test of 28 December 2026 at 15:30 UTC']);
    expect(same.map((r) => testMark(r, same))).toEqual(['test of 2026-12-28 at 09:00 UTC', 'test of 2026-12-28 at 15:30 UTC']);
    expect(same.map((r) => runLabel(r, same))).toEqual(['28 December 2026 at 09:00 UTC: Matrix', '28 December 2026 at 15:30 UTC: Matrix']);
    // Only the day is known, or no day at all.
    const bare = [run('a', 'Matrix', `${day}T00:00:00.000Z`), run('b', 'Matrix', `${day}T15:30:00.000Z`), run('c', 'Matrix', null), run('d', 'Matrix', null)];
    expect(names(...bare)).toEqual(['the test of 28 December 2026 \u201CMatrix\u201D (a)', 'the test of 28 December 2026 at 15:30 UTC', 'the test without a date \u201CMatrix\u201D (c)', 'the test without a date \u201CMatrix\u201D (d)']);
    for (const named of [testOf, testMark, runLabel]) expect(new Set(bare.map((r) => named(r, bare))).size).toBe(4);
  });
});

describe('what is different', () => {
  it('puts the largest difference first, and an enemy that can now be killed counts as one', () => {
    const v = ways([[11.1, 0.5], [10, 6]], [[28.8, 0.4], ['alive', 6]]);
    expect(v.changes.map((c) => [c.weapon, c.enemy, c.way, c.was])).toEqual([[1, 0, 'faster', 'alive after 30 s'], [0, 0, 'faster', '28.8 s'], [0, 1, 'slower', '0.4 s']]);
    expect(changeWords(v)).toBe('3 of 4 pairs measured in both tests are different: 2 killed faster, 1 killed slower.');
  });

  it('leaves out a pair one test did not measure, and what only rounding tells apart', () => {
    const v = ways([[null, 0.151, 3]], [[2, 0.149, null]]);
    expect([v.pairs, v.changes.length, v.pair(0, 0), v.pair(0, 1)?.way]).toEqual([1, 0, null, 'same']);
    expect(changeWords(v)).toBe('None of 1 pair measured in both tests is different.');
    // What reads differently is a difference once half of its last digit lies between: hundredths under a second, tenths above.
    expect(ways([[0.156, 0.16, 1.06, 1.1]], [[0.154, 0.15, 1.04, 1.04]]).changes.map((c) => c.enemy)).toEqual([3, 1]);
  });

  it('does not call an enemy faster to kill when the first fight was only too short to see it', () => {
    expect(ways([[45]], [['alive']], [60, 30])).toMatchObject({ unsure: 1, changes: [] });
    expect(ways([['alive']], [[45]], [30, 60])).toMatchObject({ unsure: 1, changes: [] });
    expect(ways([[10]], [['alive']], [30, null])).toMatchObject({ unsure: 1, changes: [] });
    expect(ways([['alive']], [['alive']], [30, 60])).toMatchObject({ unsure: 0, changes: [] });
    expect(changeWords(ways([[45]], [['alive']], [60, 30]))).toContain('1 pair can not be compared');
  });

  it('matches weapons, enemies and ways of measuring by what they are, not by their place', () => {
    const now = bigCombat(18, 12).results[0];
    const was: CombatResult = {
      ...now, id: 'was', ranAt: { iso: OLD, from: 'history' }, weapons: [...now.weapons].reverse(), enemies: [...now.enemies].reverse(),
      views: [...now.views].reverse().map((v) => ({ ...v, id: `old-${v.id}`, rows: [...v.rows].reverse().map((r) => [...r].reverse()) })),
    };
    const c = found(comparedWith([now, was], now));
    expect([...c.views.keys()]).toEqual(['front', 'rear']);
    expect([...c.views.values()].map((v) => v.changes.length)).toEqual([0, 0]);
  });
});

describe('on the page', () => {
  beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
  afterEach(() => { cleanup(); forgetCombatViews(); thoughtMemory.forget(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
  const two = () => ({ ...tiny([[1]]), results: [
    test('now', [[10, 5], [1, 1]], NEW, { views: [{ id: 'v', label: 'Front', rows: [[10, 5], [1, 1]] }, { id: 'b', label: 'Behind', rows: [[2, 2], [2, 2]] }], weapons: [{ id: 'w-0', name: 'Alpha', tell: { room: 'weapons', id: 'w-0', name: 'Alpha' } }, { id: 'w-1', name: 'Bravo' }] }),
    test('was', [['alive', 4], [1, 1]], OLD, { views: [{ id: 'v', label: 'Front', rows: [['alive', 4], [1, 1]] }, { id: 'b', label: 'Behind', rows: [[2, 2], [2, 2]] }] }),
  ] });

  it('lists the pairs with both numbers, marks them in the grid, and says the other way of measuring', async () => {
    const c = await mountLab(two());
    const part = c.querySelector('[data-role="combat-changed"]') as HTMLElement;
    expect(within(part).getByLabelText<HTMLSelectElement>('Compared with').selectedOptions[0].textContent).toBe('24 November 2026: Test was');
    expect([...part.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Alpha against Onefaster, was alive after 30 s10 s', 'Alpha against Twoslower, was 4 s5 s']);
    expect(part.textContent).toContain('Behind: none of 4 pairs');
    expect([cell(c, 0, 0).dataset.way, cell(c, 0, 1).dataset.way, cell(c, 1, 0).dataset.way]).toEqual(['faster', 'slower', undefined]);
    expect(cell(c, 0, 0).getAttribute('aria-label')).toBe('Alpha against One: 10 seconds, was alive after 30 s');
    expect(c.querySelector('[data-role="key-changed"]')?.textContent).toContain('24 November 2026');
    thoughtMemory.change('smoke-run', { canHand: true });
    await click(part.querySelector('button') as HTMLElement);
    const pair = c.querySelector('[data-role="combat-pair"]') as HTMLElement;
    expect(pair.querySelector('dl')?.textContent).toBe('Front10 secondswas alive after 30 sBehind2 secondsthe same');
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').text).toBe('The Combat lab says: Alpha against One, front: 10 seconds (test of 2026-12-01). In the test of 2026-11-24 it was alive after 30 s. ');
  });

  it('tells two runs of one day apart wherever it names one, also to an agent', async () => {
    const data = two(), [now, was] = data.results;
    const c = await mountLab({ ...data, results: [{ ...now, title: 'After the claw change' }, { ...was, title: 'Matrix', ranAt: { iso: '2026-12-01T08:00:00.000Z', from: 'file' as const } }] });
    expect(c.querySelector('[data-role="key-changed"]')?.textContent).toContain('in the test of 1 December 2026 \u201CMatrix\u201D');
    thoughtMemory.change('smoke-run', { canHand: true });
    await click(cell(c, 0, 0));
    expect(c.querySelector('[data-role="combat-before"]')?.textContent).toBe('Compared with the test of 1 December 2026 \u201CMatrix\u201D.');
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').text).toBe('The Combat lab says: Alpha against One, front: 10 seconds (test of 2026-12-01 \u201CAfter the claw change\u201D). In the test of 2026-12-01 \u201CMatrix\u201D it was alive after 30 s. ');
  });

  it('compares with nothing when asked, and the marks and the words go', async () => {
    const c = await mountLab(two());
    fireEvent.change(within(c as HTMLElement).getByLabelText('Compared with'), { target: { value: '' } });
    expect(c.querySelector('[data-way], [data-changed], [data-role="key-changed"]')).toBeNull();
    await click(cell(c, 0, 0));
    expect(c.querySelector('[data-role="combat-pair"] dd small, [data-role="combat-before"], [data-role="combat-steps"]')).toBeNull();
    await click(button(c, '\u2190 What to know') as HTMLElement);
    fireEvent.change(within(c as HTMLElement).getByLabelText('Compared with'), { target: { value: 'was' } });
    expect(cell(c, 0, 0).dataset.way).toBe('faster');
  });

  it('counts the pairs that are different for each one in the list of a phone', async () => {
    phone();
    const c = await mountLab(two());
    expect([...c.querySelectorAll('[data-role="combat-list"] button')].map((x) => x.querySelector('small')?.textContent)).toEqual(['1 pair different', '1 pair different']);
  });

  it('says nothing of it on the oldest test, and that it can not tell when a date is missing', async () => {
    const c = await mountLab(two());
    fireEvent.change(within(c as HTMLElement).getByLabelText('Test run'), { target: { value: 'was' } });
    expect(c.querySelector('[data-role="combat-changed"], [data-way], [data-role="key-changed"]')).toBeNull();
    cleanup();
    forgetCombatViews();
    const data = two();
    const d = await mountLab({ ...data, results: [data.results[0], { ...data.results[1], ranAt: null }] });
    expect(d.querySelector('[data-role="combat-changed"]')?.textContent).toContain('not known which test ran first');
    expect(d.querySelector('[data-way]')).toBeNull();
    // The owner knows which one they mean.
    fireEvent.change(within(d as HTMLElement).getByLabelText('Compared with'), { target: { value: 'was' } });
    expect(cell(d, 0, 0).dataset.way).toBe('faster');
  });
});
