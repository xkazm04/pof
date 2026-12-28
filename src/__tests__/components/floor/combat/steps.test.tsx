/** Going through a list of the pane one pair after the other, without going back to the list, and the marks of what is chosen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { at, button, cell, click, mountLab, phone, press, tiny } from './mapRoom';

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
afterEach(() => { cleanup(); forgetCombatViews(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const where = (c: Element) => c.querySelector('[data-role="combat-steps"] [role="status"]')?.textContent ?? null;
const living = () => tiny([['alive', 1, 'alive'], [1, 'alive', 1]]);
/** The same test before: Bravo against One took 9 seconds, Alpha against Two 5. */
const both = () => {
  const now = living();
  const was = tiny([['alive', 5, 'alive'], [9, 'alive', 1]], { id: 'was', title: 'Before', ranAt: { iso: '2026-11-24T10:00:00.000Z', from: 'file' } });
  return { ...now, results: [{ ...now.results[0], ranAt: { iso: '2026-12-01T10:00:00.000Z', from: 'file' as const } }, was.results[0]] };
};

describe('the pairs still alive', () => {
  it('are gone through with Next and Previous, round and round, and each says which one it is', async () => {
    const c = await mountLab(living());
    await click(c.querySelectorAll('[data-role="combat-living"] button')[1]);
    expect([where(c), at()]).toEqual(['Still alive when the time ran out: 2 of 3', 'combat-lab/pair:w-0~e-2']);
    await click(button(c, 'Next') as HTMLElement);
    expect([where(c), at()]).toEqual(['Still alive when the time ran out: 3 of 3', 'combat-lab/pair:w-1~e-1']);
    await click(button(c, 'Next') as HTMLElement);
    expect(at()).toBe('combat-lab/pair:w-0~e-0');
    await click(button(c, 'Previous') as HTMLElement);
    expect(at()).toBe('combat-lab/pair:w-1~e-1');
  });

  it('go on by the key from where they were, also after a look at something else', async () => {
    const c = await mountLab(living());
    await press('n');
    expect(at()).toBe('combat-lab/pair:w-0~e-0');
    await press('n');
    expect(at()).toBe('combat-lab/pair:w-0~e-2');
    // Not in the list: a pair with a number, then a weapon.
    await click(cell(c, 0, 2));
    expect([at(), where(c)]).toEqual(['combat-lab/pair:w-0~e-1', null]);
    await click(cell(c, 1, -1));
    await press('n');
    expect(where(c)).toBe('Still alive when the time ran out: 3 of 3');
    await press('N', { shiftKey: true });
    expect(where(c)).toBe('Still alive when the time ran out: 2 of 3');
  });

  it('are one step on a phone: Back leads to the list, not through every pair', async () => {
    phone();
    const c = await mountLab(living());
    await click(c.querySelectorAll('[data-role="combat-living"] button')[0]);
    await click(button(c, 'Next') as HTMLElement);
    await click(button(c, 'Next') as HTMLElement);
    expect(at()).toBe('combat-lab/pair:w-1~e-1');
    act(() => { window.history.back(); });
    await waitFor(() => expect(at()).toBe('combat-lab'));
  });
});

it('the pairs that are different come first, and the list the owner chose from is the one gone through', async () => {
  const c = await mountLab(both());
  await press('n');
  expect([where(c), at()]).toEqual(['Different in the test before: 1 of 2', 'combat-lab/pair:w-1~e-0']);
  await press('n');
  expect(at()).toBe('combat-lab/pair:w-0~e-1');
  await press('Escape');
  await click(c.querySelectorAll('[data-role="combat-living"] button')[0]);
  await press('n');
  expect(where(c)).toBe('Still alive when the time ran out: 2 of 3');
});

it('nothing to go through: the key does nothing, and a pair has no Next', async () => {
  const c = await mountLab(tiny([[1, 2]]));
  await press('n');
  expect(at()).toBe('combat-lab');
  await click(cell(c, 0, 0));
  expect(c.querySelector('[data-role="combat-steps"]')).toBeNull();
});
