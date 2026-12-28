/** A phone: an enemy or a weapon first, then its list; each is a step Back undoes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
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

  it('shows the name and the seconds of what was chosen first, and Back returns to the row it was chosen from', async () => {
    const c = await mountLab(bigCombat(18, 12));
    const page = c.querySelector('[data-testid="floor-combat"]') as HTMLElement;
    const read = (top: number) => { page.scrollTop = top; fireEvent.scroll(page); };
    read(300);
    await click(c.querySelectorAll('[data-role="combat-list"] button')[9]);
    expect(page.scrollTop).toBe(0);
    read(420);
    await click(c.querySelectorAll('[data-ranked]')[12]);
    expect([at()?.startsWith('combat-lab/pair:'), page.scrollTop]).toEqual([true, 0]);
    expect(c.querySelector('[data-role="combat-back"]')?.textContent).toContain('Back');
    act(() => { window.history.back(); });
    await waitFor(() => expect(at()).toMatch(/^combat-lab\/enemy:/));
    expect(page.scrollTop).toBe(420);
    act(() => { window.history.back(); });
    await waitFor(() => expect(at()).toBe('combat-lab'));
    expect(page.scrollTop).toBe(300);
  });

  it('chooses a weapon first when asked', async () => {
    const c = await mountLab(bigCombat(3, 3));
    await click(button(c, 'A weapon first') as HTMLElement);
    await click(c.querySelector('[data-role="combat-list"] button') as HTMLElement);
    expect(at()).toMatch(/^combat-lab\/weapon:/);
  });
});
