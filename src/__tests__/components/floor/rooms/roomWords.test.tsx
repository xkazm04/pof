/** The words the plan and the rooms print: one is one, and a state has its own word. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { HallCell } from '@/components/floor/plan/HallCell';
import { artResolver } from '@/components/floor/plan/symbols';
import { economyKpis, ledgerItems } from '@/components/floor/rooms/model/story';
import { marginOf } from '@/components/floor/rooms/roomFacts';
import { StoryCell } from '@/components/floor/rooms/punchcard/StoryCells';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(cleanup);
const coll = (node: string) => floorFixture('rtai').l1.find((c) => c.node === node) as FloorL1;

describe('counts and states in words', () => {
  it('the economy\u2019s decisions: the state\u2019s word, and one decision', () => {
    const items = ledgerItems(coll('economy')), dec = items.find((x) => x.item.kind === 'decision');
    if (!dec) throw new Error('no decision in the fixture');
    const as = (state: string) => ({ ...dec, item: { ...dec.item, state } });
    expect(economyKpis([as('na')])[0].label).toBe('decision \u00B7 not needed');
    expect(economyKpis([as('evidenced'), as('open')])[0].label).toBe('decisions \u00B7 proven, not started');
  });

  it('the Hall\u2019s figures say one decision and one agent', () => {
    const l0 = floorFixture('pof').l0, no = () => {};
    const hall = { ...l0.hall, pendingDecisions: { ...l0.hall.pendingDecisions, state: 'measured' as const, value: 1, of: 9 }, workingAgents: { ...l0.hall.workingAgents, value: 1 } };
    const { container: c } = render(<HallCell cell={{ x: 0, y: 0, w: 4, h: 3 }} hall={hall as typeof l0.hall} asOf="" demo={false} art={artResolver(null, (p) => p)} focusFig="waiting" ping={false} onOpen={no} onFocusFig={no} />);
    expect(c.querySelector('[data-fig="decisions"]')?.getAttribute('aria-label')).toContain('1 pending decision of 9');
    expect(c.querySelector('[data-fig="agents"]')?.getAttribute('aria-label')).toContain('1 agent working');
  });

  it('a quest\u2019s count says final voice, the words every other surface uses', () => {
    const quests = coll('quests'), row = quests.rows.find((r) => { const { container } = render(<StoryCell col="lines" row={r} ctx={{ dialogue: coll('dialogue'), voice: null }} />); const hit = /\d lines?,/.test(container.textContent ?? ''); cleanup(); return hit; });
    if (!row) throw new Error('no quest with lines');
    const { container } = render(<StoryCell col="lines" row={row} ctx={{ dialogue: coll('dialogue'), voice: null }} />);
    expect(container.textContent).toMatch(/^\d+ lines?, \d+ with a final voice$/);
  });

  it('a trimmed room says how many it lists, without a word of ours', () => {
    expect(marginOf({ ...coll('characters'), total: 900 }, null)).toMatch(/^8 of 900 records are listed here$/);
  });
});
