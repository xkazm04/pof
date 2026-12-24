/** A phone: an enemy or a weapon first, then its list; each is a step Back undoes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { bigCombat } from './bigCombat';
import { at, button, click, mountLab, phone } from './mapRoom';

beforeEach(() => { phone(); window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
afterEach(() => { cleanup(); forgetCombatViews(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

describe('the Combat lab on a phone', () => {
  it('shows no grid: a list to choose from, then every weapon against the enemy, then the pair', async () => {
    const c = await mountLab(bigCombat(18, 12));
    expect(c.querySelector('[data-role="combat-grid"]')).toBeNull();
    expect(c.querySelectorAll('[data-role="combat-list"] button')).toHaveLength(12);
    expect(c.querySelector('[data-role="combat-older"]')).not.toBeNull();
    await click(c.querySelector('[data-role="combat-list"] button') as HTMLElement);
    expect(at()).toMatch(/^combat-lab\/enemy:/);
    expect(c.querySelector('[data-role="combat-list"]')).toBeNull();
    const rows = c.querySelectorAll('[data-list="The weapons against it"] [data-ranked]');
    expect(rows.length).toBeGreaterThan(10);
    await click(rows[0]);
    expect(at()).toMatch(/^combat-lab\/pair:/);
    act(() => { window.history.back(); });
    await waitFor(() => expect(at()).toMatch(/^combat-lab\/enemy:/));
    act(() => { window.history.back(); });
    await waitFor(() => expect(at()).toBe('combat-lab'));
  });

  it('chooses a weapon first when asked', async () => {
    const c = await mountLab(bigCombat(3, 3));
    await click(button(c, 'A weapon first') as HTMLElement);
    await click(c.querySelector('[data-role="combat-list"] button') as HTMLElement);
    expect(at()).toMatch(/^combat-lab\/weapon:/);
  });
});
