/** A tile adds only counts of one thing, counts every failing check, and never says an internal word. */
import { describe, expect, it } from 'vitest';
import { summarize } from '@/components/floor/plan/summary';
import { targetRows } from '@/components/floor/plan/planFit';
import { subWordings } from '@/components/floor/plan/words';
import { ariaFor } from '@/components/floor/plan/RoomTile';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL0Area } from '@/lib/floor/types';

const room = (metrics: FloorL0Area['metrics']) => summarize({ id: 'x', group: 'core', label: 'X', state: 'measured', metrics }, undefined);

describe('a tile with several metrics', () => {
  it('adds no two measurements, whatever their units', () => {
    for (const units of [['fps', 'MB'], ['fps', 'fps']]) {
      const s = room([{ label: 'City drive', value: 60, unit: units[0] }, { label: 'VRAM', value: 850, unit: units[1] }]);
      expect([s.valueText, s.unit, s.sub]).toEqual(['2', 'indicators', 'recorded, no targets']);
    }
  });

  it('adds no two numbers nobody calls counts of one thing', () => {
    const s = room([{ label: 'builds', value: 42 }, { label: 'open bugs', value: 7 }]);
    expect([s.valueText, s.unit, s.sub]).toEqual(['42', 'builds', '7 open bugs']);
  });

  it('keeps the measured games\u2019 words where they were right', () => {
    const rtai = floorFixture('rtai').l0;
    const s = summarize(rtai.areas.find((a) => a.id === 'abilities') as FloorL0Area, rtai.images);
    expect([s.valueText, s.unit, s.sub]).toEqual(['8', 'moves', '4 powers \u00b7 4 melee moves']);
  });

  it('adds every count of the same thing, and names what is lost first when the tile is narrow', () => {
    const s = room([
      { label: 'in the game', value: 3, unit: 'files', counts: 'files' }, { label: 'kept by Poof', value: 2, unit: 'files', counts: 'files' },
      { label: 'in neither folder', value: 1, unit: 'files', counts: 'files', kind: 'alert' }, { label: 'no longer found', value: 2, unit: 'files', kind: 'alert' },
    ]);
    expect([s.valueText, s.unit, s.sub]).toEqual(['6', 'files', '3 in the game \u00b7 2 kept by Poof \u00b7 1 in neither folder \u00b7 2 no longer found']);
    expect(subWordings(s)).toEqual([s.sub, '1 in neither folder \u00b7 2 no longer found']);
  });
});

describe('a failing check', () => {
  const target = { label: 'Frame', value: 10, unit: 'ms', target: 16, better: 'lower' as const };

  it('is counted whatever it is called, and nothing beside it says all is met', () => {
    const s = room([target, { label: 'Smoke run', value: 'fail' }]);
    expect(s.sub).toBe('1 check fails \u00b7 1 target met');
    expect(s.sub).not.toMatch(/all/);
    expect(subWordings(s)).toEqual([s.sub, '1 check fails']);
    expect(s.progress).toMatchObject({ done: 1, todo: 1 });
    expect(targetRows(s)[0]).toEqual({ k: 'Smoke run', ok: false, v: '\u00d7 fails' });
    expect(ariaFor(s, 'Core')).toContain('1 check fails');
  });

  it('stands beside the missed targets, and on a room without targets', () => {
    expect(room([{ ...target, value: 30 }, { label: 'A', value: 'fail' }, { label: 'B', value: 'fail' }]).sub).toBe('1 of 1 targets missed \u00b7 2 checks fail');
    expect(room([{ label: 'A', value: 'fail' }]).sub).toMatch(/^1 check fails/);
    expect(room([target, { label: 'Second', value: 1, unit: 'ms', target: 2, better: 'lower' }]).sub).toBe('all 2 targets met');
  });

  it('is on the tile of the measured game that has one', () => {
    const rtai = floorFixture('rtai').l0;
    const s = summarize(rtai.areas.find((a) => a.id === 'tech') as FloorL0Area, rtai.images);
    expect(s.sub).toContain('1 check fails');
  });
});

describe('records nobody needs', () => {
  it.each([[5, 'all 5 not needed'], [1, 'not needed']])('%i are said in words', (n, words) => {
    const s = room([{ label: 'Tides', value: n, breakdown: { na: n } }]);
    expect(s.sub).toBe(words);
    expect(ariaFor(s, 'Core')).not.toMatch(/\bna\b/);
  });
});
