/** The grid and the heading of the Combat lab: what a cell says, choosing into the address, keys, orders and the search. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, within } from '@testing-library/react';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { bigCombat } from './bigCombat';
import { at, button, cell, click, mountLab, press, tiny } from './mapRoom';

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
afterEach(() => { cleanup(); forgetCombatViews(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const names = (c: Element, role: 'rowheader' | 'columnheader') => [...c.querySelectorAll(`[role="${role}"][data-r], [role="${role}"][data-c]`)].map((x) => x.textContent);

describe('the grid', () => {
  it('gives a number, alive and not measured three different looks, words and labels', async () => {
    const c = await mountLab(tiny([[0.4, 'alive', null]]));
    // By name the enemies stand: One, Three, Two.
    const [n, u, a] = [0, 1, 2].map((i) => cell(c, 0, i));
    expect([n.textContent, a.textContent, u.textContent]).toEqual(['0.4', 'alive', '\u2013']);
    expect([n.dataset.look, a.dataset.look, u.dataset.look]).toEqual(['1', 'alive', 'none']);
    expect(a.getAttribute('aria-label')).toBe('Alpha against Two: alive after 30 s');
    expect(u.getAttribute('aria-label')).toBe('Alpha against Three: not measured');
    const key = c.querySelector('[data-role="combat-key"]')?.textContent ?? '';
    expect(key).toContain('alive after 30 s');
    expect(key).toContain('not measured');
  });

  it('puts a pressed cell, weapon or enemy into the address and marks it', async () => {
    const c = await mountLab(tiny([[1, 2], [3, 4]]));
    await click(cell(c, 1, 0));
    expect(at()).toBe('combat-lab/pair:w-1~e-0');
    expect(cell(c, 1, 0).getAttribute('aria-current')).toBe('true');
    expect([cell(c, 1, 1).dataset.mark, cell(c, 0, 0).dataset.mark]).toEqual(['line', 'column']);
    await click(cell(c, -1, 1));
    expect(at()).toBe('combat-lab/enemy:e-1');
    await click(cell(c, 0, -1));
    expect(at()).toBe('combat-lab/weapon:w-0');
    expect(cell(c, 1, 0).hasAttribute('aria-current')).toBe(false);
  });

  it('walks the grid with the arrows, chooses with Enter and steps back once with Esc', async () => {
    const onBack = vi.fn();
    const c = await mountLab(tiny([[1, 2], [3, 4]]), onBack);
    expect(cell(c, 0, 0).tabIndex).toBe(0);
    cell(c, 0, 0).focus();
    await press('ArrowRight');
    expect(document.activeElement).toBe(cell(c, 0, 1));
    await press('ArrowDown');
    expect(document.activeElement).toBe(cell(c, 1, 1));
    await press('Home');
    expect(document.activeElement).toBe(cell(c, 1, -1));
    await press('End');
    await click(document.activeElement as HTMLElement);
    expect(at()).toBe('combat-lab/pair:w-1~e-1');
    await press('Escape');
    expect(at()).toBe('combat-lab');
    expect(onBack).not.toHaveBeenCalled();
    await press('Escape');
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('offers a way of measuring and a test run only when there is more than one', async () => {
    const one = await mountLab(tiny([[1]]));
    expect(one.querySelector('[role="group"][aria-label="Way of measuring"]')).toBeNull();
    expect(one.textContent).not.toContain('Test run');
    cleanup();
    const data = bigCombat(3, 3);
    const older = { ...data.results[0], id: 'old', title: 'First try', ranAt: { iso: '2026-11-01T00:00:00.000Z', from: 'file' as const } };
    const c = await mountLab({ ...data, results: [data.results[0], older] });
    const run = within(c as HTMLElement).getByLabelText('Test run') as HTMLSelectElement;
    expect([...run.options].map((o) => o.textContent)).toEqual(['1 December 2026: Every weapon against every enemy', '1 November 2026: First try']);
    const front = cell(c, 0, 0).getAttribute('aria-label');
    await click(button(c, 'From behind') as HTMLElement);
    expect(button(c, 'From behind')?.getAttribute('aria-pressed')).toBe('true');
    expect(cell(c, 0, 0).getAttribute('aria-label')?.split(':')[0]).toBe(front?.split(':')[0]);
  });

  it('gives the same seconds the same shade from the front and from behind', async () => {
    const views = [{ id: 'f', label: 'Front', rows: [[1, 2, 3, 4]] }, { id: 'r', label: 'Rear', rows: [[1, 20, 30, 40]] }];
    const c = await mountLab(tiny([[1, 2, 3, 4]], { views }));
    const slowest = () => Math.max(...[0, 1, 2, 3].map((i) => Number(cell(c, 0, i).dataset.look)));
    const key = c.querySelector('[data-role="combat-key"]')?.textContent;
    expect(slowest()).toBe(3);
    await click(button(c, 'Rear') as HTMLElement);
    expect(slowest()).toBe(5);
    expect(c.querySelector('[data-role="combat-key"]')?.textContent).toBe(key);
  });

  it('orders weapons by the chosen enemy, else by the middle value of the row, and keeps the order when a pair is pressed', async () => {
    const c = await mountLab(tiny([[9, 1], [2, 8], [null, null]]));
    fireEvent.change(within(c as HTMLElement).getByLabelText(/^Weapons/), { target: { value: 'fastest' } });
    expect(names(c, 'rowheader')).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(c.querySelector('[data-role="sort-against"]')?.textContent).toBe('by the middle value');
    expect(c.querySelector('[data-role="sort-words"]')?.textContent).toContain('alive counts as the slowest and not measured comes last');
    await click(cell(c, -1, 0));
    expect(names(c, 'rowheader')).toEqual(['Bravo', 'Alpha', 'Charlie']);
    expect(c.querySelector('[data-role="sort-against"]')?.textContent).toBe('against One');
    await click(cell(c, 0, 1));
    expect(at()).toBe('combat-lab/pair:w-1~e-1');
    expect(names(c, 'rowheader')).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await press('Escape');
    expect(names(c, 'rowheader')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('orders enemies the same way', async () => {
    const c = await mountLab(tiny([[9, 1, 'alive']]));
    fireEvent.change(within(c as HTMLElement).getByLabelText(/^Enemies/), { target: { value: 'slowest' } });
    expect(names(c, 'columnheader').slice(-3)).toEqual(['Three', 'One', 'Two']);
  });

  it('finds a weapon or an enemy and chooses it, also with Enter', async () => {
    const c = await mountLab(tiny([[1, 2], [3, 4]]));
    const box = within(c as HTMLElement).getByLabelText('Find a weapon or an enemy') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'brav' } });
    expect(c.querySelector('[data-role="combat-hits"]')?.textContent).toBe('BravoWeapon');
    box.focus();
    await press('Enter');
    expect(at()).toBe('combat-lab/weapon:w-1');
    fireEvent.change(box, { target: { value: 'zzz' } });
    expect(c.querySelector('[data-role="combat-hits"]')?.textContent).toContain('No weapon or enemy');
    await press('Escape');
    expect(box.value).toBe('');
    expect(at()).toBe('combat-lab/weapon:w-1');
  });
});
