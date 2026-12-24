// @vitest-environment jsdom
/** What is broken is said by name: on the tile, in the tooltip, in the spoken label and first in line. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { firstAttention } from '@/components/floor/plan/attention';
import { placeBlockers, type Problem } from '@/components/floor/plan/blockers';
import { hallSpec } from '@/components/floor/plan/hallFit';
import { planSpec } from '@/components/floor/plan/planFit';
import { detailSpec } from '@/components/floor/plan/detailFit';
import { PlanTip } from '@/components/floor/plan/PlanTip';
import { ariaFor } from '@/components/floor/plan/RoomTile';
import { summarize, type RoomSummary } from '@/components/floor/plan/summary';
import { approxMeasure as m } from '@/components/floor/plan/text';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';

afterEach(cleanup);

const DAMAGE = 'Story acts can not be read: the stored file is cut off.';
const room = (more: Partial<FloorL0Area> & { id?: string } = {}) =>
  summarize({ id: 'x', group: 'core', label: 'Enemies', state: 'measured', metrics: [{ label: 'entities', value: 12 }], ...more }, undefined);
const failing = () => room({ id: 'f', label: 'Tech', metrics: [{ label: 'Smoke run', value: 'fail' }] });
const damaged = () => room({ id: 'd', label: 'Acts', damage: DAMAGE, note: DAMAGE });
const missed = () => room({ id: 'm', label: 'Frame', metrics: [{ label: 'Frame', value: 30, unit: 'ms', target: 16, better: 'lower' }] });
const ask: Problem = { id: 'g:problem:b', name: 'Pick the camera', title: 'Camera', asks: true, who: 'You act', openedAt: '2026-12-01' };

describe('what to look at first', () => {
  it('is, in order: your problem, a failing check, lost data, a missed target', () => {
    const all = [missed(), damaged(), failing()];
    const kinds = [firstAttention(all, [ask]), firstAttention(all, []), firstAttention([missed(), damaged()], []), firstAttention([missed()], [])];
    expect(kinds.map((a) => a?.kind)).toEqual(['needs', 'fails', 'damaged', 'missed']);
    expect(kinds.map((a) => a?.id)).toEqual([null, 'f', 'd', 'm']);
    expect([kinds[1]?.why, kinds[2]?.why]).toEqual(['Smoke run fails', DAMAGE]);
  });
});

describe('lost data on a tile', () => {
  it('is said where there is room, before the symbol', () => {
    const spec = planSpec(damaged(), { w: 2, h: 1 }, 260, 96, undefined, m);
    expect(spec.notes[0]?.kind).toBe('damage');
    expect(spec.marks).toEqual([]);
  });
  it('is marked where no line fits, and always spoken', () => {
    const needs = { needs: true, asks: 1, held: 0 };
    const spec = planSpec(damaged(), { w: 1, h: 1 }, 74, 60, needs, m);
    expect([...spec.notes.map((n) => n.kind), ...(spec.marks ?? [])]).toContain('damaged');
    expect(ariaFor(damaged(), 'Core')).toContain('the stored file is cut off');
  });
  it('a small tile that needs you says its failing check too, or marks it', () => {
    for (const [W, H] of [[74, 60], [110, 104], [190, 170]]) {
      const spec = planSpec(failing(), { w: 1, h: 1 }, W, H, { needs: true, asks: 1, held: 0 }, m);
      const words = spec.notes.some((n) => /fails/.test(n.lines.join(' ')));
      expect(spec.mark || spec.notes.some((n) => n.kind === 'needs'), `${W}x${H}`).toBe(true);
      expect(words || spec.marks?.includes('fails'), `${W}x${H}`).toBe(true);
    }
  });
});

describe('the tooltip', () => {
  const l0 = floorFixture('rtai').l0;
  const blocker = (id: string, needsHuman: boolean) => ({ id, rank: 1, kind: 'k', dimension: 'none', area: 'x', severity: 's', title: `Problem ${id}`, openedAt: '2026-01-01', action: { who: 'engine agent', what: 'w', needsHuman, choices: [] } });

  it('names two problems with how long and who, the owner\u2019s first, and counts the rest', () => {
    const placed = placeBlockers({ gameId: l0.gameId, blockers: [blocker('1', false), blocker('2', true), blocker('3', false)] as FloorL0['blockers'] }, [damaged(), room()]);
    const s = room({ damage: DAMAGE });
    const site = { anchor: { x: 0, y: 0, w: 10, h: 10 }, hall: { x: 50, y: 50, w: 10, h: 10 }, rooms: [], stage: { width: 800, height: 600 } };
    render(<PlanTip s={s} groupLabel="Core" problems={placed.byRoom.get('x')} level="plan" art={() => ({ src: '' }) as never} site={site} />);
    const text = screen.getByRole('tooltip', { hidden: true }).textContent ?? '';
    expect(text).toMatch(/Problem 2open \d+ days \u00B7 You act/);
    expect(text).toMatch(/Problem 1open \d+ days \u00B7 engine agent acts/);
    expect(text).not.toContain('Problem 3');
    expect(text).toContain('and 1 more problem here');
    expect(text).toContain(DAMAGE);
  });
});

it('a small Hall shortens the first waiting thing instead of dropping it', () => {
  const { hall, asOf } = floorFixture('rtai').l0;
  const name = 'Decide: which of the three camera designs the whole game should be built around from now on';
  const s = hallSpec({ W: 190, H: 190, hall, asOf, demo: false, waiting: { count: 3, top: { kind: 'decision', id: 'a', name } }, asks: [], held: 0, m });
  expect(s.top.first.length).toBeGreaterThan(0);
  expect(s.top.first.join(' ').startsWith('Decide:')).toBe(true);
});

describe('a decision\u2019s failed check', () => {
  it('at Detail a failed check and what is lost are said by name', () => {
    const lines = (s: RoomSummary) => detailSpec(s, 300, 240, undefined, m).notes.map((n) => n.lines.join(' '));
    expect(lines(decided())).toContain('Load after quit fails');
    const lost = room({ id: 'c', label: 'Characters', metrics: [{ label: 'characters', value: 2 }], damage: '1 of 2 picture files are gone from the game folder' });
    expect(lines(lost)).toContain('1 of 2 picture files are gone from the game folder');
  });
  const decided = () => room({ id: 's', label: 'Saving', state: 'decision-only', metrics: [], decisions: { area: 'Saving', status: 'done', counts: { confirmed: 1 }, dimensions: 1, failing: { names: ['Load after quit'] } } });

  it('is on the tile, in the spoken label and first in line', () => {
    const spec = planSpec(decided(), { w: 2, h: 1 }, 260, 110, undefined, m);
    expect(spec.notes.flatMap((n) => n.lines).join(' ')).toContain('1 check fails');
    const small = planSpec(decided(), { w: 1, h: 1 }, 74, 60, undefined, m);
    expect(small.notes.some((n) => /fails/.test(n.lines.join(' '))) || small.marks?.includes('fails')).toBe(true);
    expect(ariaFor(decided(), 'Core')).toContain('1 check fails');
    expect(firstAttention([decided()], [])).toMatchObject({ kind: 'fails', id: 's', why: 'Load after quit fails' });
  });
});
