/** One test run against the one before it: which test that is, what counts as a difference, and where the owner reads it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, within } from '@testing-library/react';
import type { CombatResult, CombatValue } from '@/lib/floor/model/combat';
import { changeWords, comparedWith, type Compared } from '@/components/floor/combat/compare';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { bigCombat } from './bigCombat';
import { button, cell, click, mountLab, tiny } from './mapRoom';

const test = (id: string, rows: CombatValue[][], ran: string | null, extra: Partial<CombatResult> = {}): CombatResult =>
  tiny(rows, { id, title: `Test ${id}`, ranAt: ran ? { iso: ran, from: 'file' } : null, ...extra }).results[0];
const OLD = '2026-11-24T10:00:00.000Z', NEW = '2026-12-01T10:00:00.000Z';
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
    expect(part.textContent).toContain('Compared with the test of 24 November 2026');
    expect(part.textContent).toContain('Test was');
    expect([...part.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Alpha against Onefaster, was alive after 30 s10 s', 'Alpha against Twoslower, was 4 s5 s']);
    expect(part.textContent).toContain('Behind: none of 4 pairs');
    expect([cell(c, 0, 0).dataset.way, cell(c, 0, 1).dataset.way, cell(c, 1, 0).dataset.way]).toEqual(['faster', 'slower', undefined]);
    expect(cell(c, 0, 0).getAttribute('aria-label')).toBe('Alpha against One: 10 seconds, was alive after 30 s');
    expect(c.querySelector('[data-role="key-changed"]')?.textContent).toContain('24 November 2026');
    thoughtMemory.change('smoke-run', { canHand: true });
    await click(part.querySelector('button') as HTMLElement);
    const pair = c.querySelector('[data-role="combat-pair"]') as HTMLElement;
    expect(pair.querySelector('dl')?.textContent).toBe('Front10 secondswas alive after 30 sBehind2 secondsthe same before');
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').text).toBe('The Combat lab says: Alpha against One, front: 10 seconds (test of 2026-12-01), before that alive after 30 s (test of 2026-11-24). ');
  });

  it('says nothing of it on the oldest test, and that it can not tell when a date is missing', async () => {
    const c = await mountLab(two());
    fireEvent.change(within(c as HTMLElement).getByLabelText('Test run'), { target: { value: 'was' } });
    expect(c.querySelector('[data-role="combat-changed"], [data-way], [data-role="key-changed"]')).toBeNull();
    cleanup();
    const data = two();
    const d = await mountLab({ ...data, results: [data.results[0], { ...data.results[1], ranAt: null }] });
    expect(d.querySelector('[data-role="combat-changed"]')?.textContent).toContain('not known which test ran first');
    expect(d.querySelector('[data-way]')).toBeNull();
  });
});
