/** The ways into the Combat lab: from a weapon's and an enemy's page, the old address, and what an arena run says of its weapon. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { OnCombatLab } from '@/components/floor/combat/OnCombatLab';
import { sourceWords } from '@/components/floor/l2/parts';
import { forgetCombatViews } from '@/components/floor/combat/session';
import { sessionFacts } from '@/lib/floor/read/combat/words';
import { bigCombat } from './bigCombat';
import { at, click, sourceOf } from './mapRoom';

vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));
afterEach(() => { cleanup(); forgetCombatViews(); window.history.replaceState(null, '', '/'); });

const link = (c: Element) => c.querySelector<HTMLAnchorElement>('[data-role="on-combat-lab"]');

describe('the way from a record to the Combat lab', () => {
  it('leads to the row of a weapon and to the column of an enemy that the test has', async () => {
    const source = sourceOf(bigCombat(3, 3));
    window.history.replaceState(null, '', '/?g=smoke-run&at=weapons/weapon:weapons-1');
    const w = render(<OnCombatLab source={source} gameId="smoke-run" page={{ kind: 'record', key: 'weapons-1' }} />);
    await waitFor(() => expect(link(w.container)).not.toBeNull());
    await click(link(w.container) as HTMLElement);
    expect(at()).toBe('combat-lab/weapon:weapons-1');
    cleanup();
    const e = render(<OnCombatLab source={source} gameId="smoke-run" page={{ kind: 'record', key: 'enemies-2' }} />);
    await waitFor(() => expect(link(e.container)?.getAttribute('href')).toContain('at=combat-lab/enemy:enemies-2'));
  });

  it('is not there for a record the test has not, nor for a game without a test', async () => {
    const none = render(<OnCombatLab source={sourceOf(bigCombat(3, 3))} gameId="smoke-run" page={{ kind: 'record', key: 'weapons-9' }} />);
    const empty = render(<OnCombatLab source={sourceOf(null)} gameId="smoke-run" page={{ kind: 'record', key: 'weapons-1' }} />);
    await new Promise((r) => setTimeout(r, 25));
    expect(link(none.container)).toBeNull();
    expect(link(empty.container)).toBeNull();
  });
});

describe('the old address', () => {
  it('leads to the Combat lab of the game it names, else to the plan', async () => {
    const { default: Sim } = await import('@/app/sim/page');
    await expect(Sim({ searchParams: Promise.resolve({ g: 'rtai', from: 'enemies' }) })).rejects.toThrow('to /?g=rtai&at=combat-lab');
    await expect(Sim({ searchParams: Promise.resolve({ g: '../x' }) })).rejects.toThrow(/to \/$/);
  });
});

describe('the words of a source that names the combat lab', () => {
  it('stay plain for a reader', () => {
    expect(sourceWords('combat lab (the game tables of rtai) tables.enemies')).toBe('Read from the game\u2019s own combat tables.');
  });
});

describe('an arena run', () => {
  it('names the weapon it fired, and reads the other shapes of a time to kill', () => {
    const said = (doc: unknown) => sessionFacts(doc).map((f) => `${f.label}: ${f.value}`);
    expect(said({ weapon: 'pistol', ttk_s: { static_05m: [0.5, 0.7] } })).toEqual(['Time to kill a target standing still, 5 m away, with the pistol: 0.6 s (average of 2 kills)']);
    expect(said({ ttk: { rail_rifle: { '10m': 1.25 } } })).toEqual(['Time to kill, 10 m away, with the rail rifle: 1.25 s']);
  });
});
