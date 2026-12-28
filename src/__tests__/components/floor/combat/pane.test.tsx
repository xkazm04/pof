/** The pane of the Combat lab: what to know, a pair, a weapon, what is gone, and the way to an agent. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { render, waitFor } from '@testing-library/react';
import { bigCombat } from './bigCombat';
import { button, cell, click, mountLab, Room, sourceOf, tiny, at } from './mapRoom';

beforeEach(() => { window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab'); });
afterEach(() => { cleanup(); forgetCombatViews(); thoughtMemory.forget(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const side = (c: Element) => c.querySelector('aside')?.textContent ?? '';

describe('what to know', () => {
  it('warns first, then says when, how, what is not measured and who is still alive', async () => {
    const c = await mountLab(bigCombat(18, 12));
    const know = c.querySelector('[data-role="combat-know"]') as HTMLElement;
    expect(know.children[1].getAttribute('data-role')).toBe('combat-older');
    expect(know.textContent).toContain('Run on 1 December 2026, as the result file says. Recorded by agent.');
    expect(know.textContent).toContain('Each number is the middle one of 5 runs.');
    expect(know.textContent).toContain('1 enemy of the game is not in this test: Night warden.');
    const living = know.querySelector('[data-role="combat-living"]') as HTMLElement;
    const n = Number(/(\d+) pairs?, alive/.exec(living.textContent ?? '')?.[1]);
    expect(n).toBeGreaterThan(5);
    expect(living.querySelectorAll('button[type="button"]')).toHaveLength(6);
    expect(know.querySelector('[data-role="combat-sessions"]')?.hasAttribute('open')).toBe(false);
    expect(know.querySelector('[data-role="combat-arena"]')).not.toBeNull();
  });

  it('offers the request for a new run where the numbers may be old, else where something was not measured', async () => {
    const written: string[] = [];
    Object.assign(navigator, { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    const c = await mountLab(bigCombat(3, 3));
    await click(c.querySelector('[data-role="combat-older"] [data-copy]') as HTMLElement);
    for (const word of ['"Every weapon against every enemy" (evidence/matrix.json)', 'The enemy table changed on 13 December 2026', 'Night warden', 'new file', 'new id', '"recordCombat"']) expect(written[0]).toContain(word);
    expect(button(c, 'Copy a request to measure them')).toBeUndefined();
    cleanup();
    const names = Array.from({ length: 25 }, (_, i) => `Gun ${i}`);
    const d = await mountLab(tiny([[1]], { unmeasured: { weapons: names, enemies: [] } }));
    await click(button(d, 'Copy a request to measure them') as HTMLElement);
    expect(written[1]).toContain('Gun 19 and 5 more.');
    cleanup();
    expect((await mountLab(tiny([[1]]))).querySelector('[data-copy]')).toBeNull();
  });

  it('says a date that is not recorded, and nothing about files', async () => {
    const c = await mountLab(tiny([[1]]));
    expect(side(c)).toContain('The date of this test is not recorded.');
    expect(side(c)).not.toContain('Run on');
  });
});

describe('a chosen pair, weapon or enemy', () => {
  it('tells the pair in every way of measuring, with its proof, its pages and its neighbours', async () => {
    const data = bigCombat(18, 12);
    const c = await mountLab(data);
    await click(cell(c, 2, 3));
    const pane = c.querySelector('[data-role="combat-pair"]') as HTMLElement;
    expect(pane.textContent).toContain('From the front');
    expect(pane.textContent).toContain('From behind');
    expect(pane.textContent).toContain('read from evidence/matrix.json');
    expect(pane.textContent).toContain('Run on 1 December 2026');
    expect(pane.textContent).toContain('may no longer hold');
    expect(pane.querySelectorAll('[data-list]')).toHaveLength(2);
    expect(pane.textContent).toContain('Fastest five');
    expect(pane.textContent).toContain('Slowest five');
    const links = [...pane.querySelectorAll('[data-role="combat-acts"] a')];
    expect(links.map((a) => a.textContent)).toEqual(['Open the weapon', 'Open the enemy']);
    expect(links[0].getAttribute('href')).toContain('at=weapons/record:weapons-');
    expect(button(pane, 'Copy a request about this')).toBeDefined();
    const row = pane.querySelector('[data-ranked]') as HTMLElement;
    await click(row);
    expect(at()).toContain(`~${row.dataset.ranked}`);
  });

  it('hands the weapon to "Send a thought" with the sentence of the cell, and keeps words already typed', async () => {
    const c = await mountLab(bigCombat(3, 3));
    thoughtMemory.change('smoke-run', { canHand: true });
    await click(cell(c, 0, 0));
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    const kept = thoughtMemory.of('smoke-run');
    expect(kept.records?.items[0].id).toMatch(/^weapons-/);
    expect(kept.text).toMatch(/^The Combat lab says: .+ against .+, from the front: .+ \(test of 2026-12-01\)\. $/);
    thoughtMemory.change('smoke-run', { text: 'mine' });
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').text).toBe('mine');
  });

  it('hands over the second pair with its own sentence, not the first one\u2019s, also by the key', async () => {
    const c = await mountLab(bigCombat(3, 3));
    thoughtMemory.change('smoke-run', { canHand: true });
    const chosen = () => c.querySelector('[data-role="combat-pair"] h2')?.textContent ?? '';
    await click(cell(c, 0, 0));
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    const first = chosen();
    expect(thoughtMemory.of('smoke-run').text).toContain(first);
    await click(cell(c, 1, 2));
    // What `t` and the "+" menu do.
    thoughtMemory.attachOpen('smoke-run');
    const kept = thoughtMemory.of('smoke-run');
    expect(chosen()).not.toBe(first);
    expect(kept.text).toContain(chosen());
    expect(kept.text).not.toContain(first);
    expect(chosen().startsWith(kept.records?.items[0].name ?? 'none')).toBe(true);
    thoughtMemory.change('smoke-run', { text: `${kept.text}Make it 5 seconds.` });
    await click(cell(c, 2, 1));
    await click(button(c, 'Tell an agent about this') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').text).toMatch(/Make it 5 seconds\.$/);
  });

  it('tells a weapon against the enemies', async () => {
    const c = await mountLab(bigCombat(3, 14));
    await click(cell(c, 0, -1));
    expect(side(c)).toContain('Weapon');
    const rows = [...(c.querySelector('[data-list="Against the enemies"]')?.querySelectorAll<HTMLElement>('[data-ranked]') ?? [])];
    expect(rows).toHaveLength(10);
    // A row says the number of its cell in the shade of its cell.
    for (const row of rows) {
      const one = [...c.querySelectorAll<HTMLElement>('[role="gridcell"][data-mark="line"]')].find((x) => x.getAttribute('aria-label')?.includes(`against ${row.querySelector('b')?.textContent}:`));
      const time = row.querySelector<HTMLElement>('[data-look]');
      expect(time?.dataset.look).toBe(one?.dataset.look);
      expect(time?.textContent).toContain(one?.textContent);
    }
    expect([...c.querySelectorAll('[data-role="combat-acts"] a')].map((a) => a.textContent)).toEqual(['Open the weapon']);
  });

  it('opens what is chosen at its top, and comes back to the list as it was left', async () => {
    const c = await mountLab(bigCombat(18, 12));
    const pane = c.querySelector('aside') as HTMLElement;
    const read = (top: number) => { pane.scrollTop = top; fireEvent.scroll(pane); };
    const living = () => c.querySelectorAll('[data-role="combat-living"] button');
    await click([...living()].find((b) => b.textContent?.startsWith('Show')) as HTMLElement);
    const all = living().length;
    expect(all).toBeGreaterThan(6);
    read(240);
    await click(living()[3]);
    expect([c.querySelector('[data-role="combat-pair"]') !== null, pane.scrollTop]).toEqual([true, 0]);
    read(500);
    await click(c.querySelector('[data-list] [data-ranked]') as HTMLElement);
    expect(pane.scrollTop).toBe(0);
    await click(c.querySelector('[data-role="combat-back"]') as HTMLElement);
    expect([living().length, pane.scrollTop]).toEqual([all, 240]);
  });

  it('says a thing that is no longer in the test, with the way back', async () => {
    window.history.replaceState(null, '', '/?g=smoke-run&at=combat-lab/pair:gone~e-0');
    const c = await mountLab(tiny([[1]]));
    expect(c.querySelector('[data-role="combat-gone"]')?.textContent).toContain('not in the test');
    await click(c.querySelector('[data-role="combat-back"]') as HTMLElement);
    expect(at()).toBe('combat-lab');
    expect(c.querySelector('[data-role="combat-know"]')).not.toBeNull();
  });
});

describe('without a grid', () => {
  it('says it is being read, and that it could not be read with Try again', async () => {
    let fail = true;
    const source = { ...sourceOf(null), combat: async () => (fail ? { ok: false as const, error: 'offline' } : { ok: true as const, data: tiny([[1]]) }) };
    const r = render(<Room source={source} />);
    expect(r.container.textContent).toContain('Reading the combat tests');
    await waitFor(() => expect(r.container.textContent).toContain('could not be read'));
    fail = false;
    await click(button(r.container, 'Try again') as HTMLElement);
    await waitFor(() => expect(r.container.querySelector('[data-role="combat-grid"]')).not.toBeNull());
  });

  it('says what the place is for when the game has no combat test, with the request for the agent', async () => {
    const written: string[] = [];
    Object.assign(navigator, { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    const r = render(<Room source={sourceOf(null)} />);
    await waitFor(() => expect(r.container.textContent).toContain('how long each weapon takes'));
    thoughtMemory.change('smoke-run', { canHand: true });
    await click(button(r.container, 'Copy the request for your agent') as HTMLElement);
    expect(written[0]).toContain('guide topic "combat"');
    expect(written[0]).toContain('"recordCombat"');
    await click(button(r.container, 'Send a thought about it') as HTMLElement);
    expect(thoughtMemory.of('smoke-run').asked).toBe(true);
  });
});
