/**
 * Measurements over time: a reading names its device, readings of one indicator stand together, a trend needs two dated
 * readings and places them by time, and the road to launch is counted from the day of reading.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import Database from 'better-sqlite3';
import { LaunchPlan } from '@/components/floor/rooms/report/LaunchPlan';
import { launchOf } from '@/components/floor/rooms/report/launch';
import { ReportView } from '@/components/floor/rooms/report/ReportView';
import { techModel } from '@/components/floor/rooms/report/techModel';
import { trendOf } from '@/components/floor/rooms/report/trend';
import { decisionInfo, techInfo } from '@/lib/floor/read/l1/snapshot';
import type { FloorGame } from '@/lib/floor/read/game';
import { FloorL1Schema } from '@/lib/floor/model/l1';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta } from '@/lib/game-status/writes';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(cleanup);

const base = { gameId: 'x', node: 'tech', title: 'Tech', source: 's', real: true, kindHint: 'info', rows: [], facets: [] } as const;
const tech: FloorL1 = { ...base, rows: [], facets: [], facts: [
  { label: 'Frame', value: 20, unit: 'ms', device: 'Deck', target: 16, better: 'lower', at: '2026-12-11T00:00:00Z', history: [{ at: '2026-12-01T00:00:00Z', value: 30 }, { at: '2026-12-02T00:00:00Z', value: 25 }], source: 's' },
  { label: 'Memory', value: 900, unit: 'MB', at: '2026-12-11T00:00:00Z', source: 's' },
  { label: 'Frame', value: 12, unit: 'ms', device: 'PC', target: 16, better: 'lower', at: '2026-12-11T00:00:00Z', source: 's' },
  { label: 'Frame', value: 40, unit: 'ms', device: 'Phone', at: '2026-12-11T00:00:00Z', source: 's' },
] };

describe('a reading over time', () => {
  it('is placed by time, says first, last and which way it went, and needs two readings', () => {
    const t = trendOf(tech.facts![0])!;
    expect(t.points.map((p) => p.x)).toEqual([0, 0.1, 1]);
    expect(t.words).toBe('First 30 ms on 1 Dec 2026, last 20 ms on 11 Dec 2026: better.');
    expect(t.targetY).toBe(1);
    expect(trendOf(tech.facts![2])).toBeUndefined();
    expect(trendOf({ value: 5, at: '2026-12-02', history: [{ at: '2026-12-01', value: 3 }] })!.words).toBe('First 3 on 1 Dec 2026, last 5 on 2 Dec 2026.');
    expect(trendOf({ value: 5, at: '2026-12-02', better: 'lower', history: [{ at: '2026-12-01', value: 3 }] })!.words).toContain(': worse.');
  });

  it('keeps one indicator\u2019s devices together and draws only the chart there is', () => {
    const m = techModel(tech);
    expect(m.targets.map((x) => x.device)).toEqual(['Deck', 'PC', 'Phone']);
    expect(m.plain.map((x) => x.label)).toEqual(['Memory']);
    const c = render(<ReportView collection={tech} unmeasured={false} info="all" onInfo={vi.fn()} q="" onQuery={vi.fn()} />).container;
    expect(c.querySelector('[role="group"][aria-label="Frame"]')?.textContent).toContain('Deck');
    expect(c.querySelectorAll('[data-role="l1-trend"]').length).toBe(1);
    expect(c.textContent).toContain('1 of 2 missed');
  });
});

describe('the road to launch', () => {
  const timeline = { launchAt: '2026-12-30T00:00:00Z', launchLabel: 'Demo', milestones: [
    { label: 'Slice', date: '2026-12-01', done: true }, { label: 'Page', date: '2026-12-20' }, { label: 'Trailer', date: '2026-12-25' }, { label: 'Build', date: '2026-12-28' },
  ] };
  const now = new Date(2026, 11, 23, 15);

  it('counts from the day of reading: done, overdue, next, later', () => {
    const l = launchOf(timeline, now);
    expect(l.headline).toBe('Demo on 30 Dec 2026: 7 days left.');
    expect(l.steps.map((x) => x.said)).toEqual(['Done', 'Overdue by 3 days', 'Next, in 2 days', 'in 5 days']);
    expect(render(<LaunchPlan timeline={timeline} now={now} />).container.querySelectorAll('li').length).toBe(4);
  });

  it('shows nothing that is not stored', () => {
    expect(render(<LaunchPlan timeline={{}} now={now} />).container.textContent).toBe('');
    expect(launchOf({ launchLabel: 'Demo' }, now).headline).toBe('Demo: no date is set.');
  });
});

describe('the rooms\u2019 read', () => {
  it('passes device, history and the stored timeline on, and no timeline when none is stored', () => {
    const db = new Database(':memory:');
    try {
      const at = (day: number) => ({ db, now: new Date(Date.UTC(2026, 11, day)) });
      const read = () => buildSnapshot('over-time', at(20).now, { db })!;
      const game = { id: 'over-time', db, dataIds: ['over-time'] } as unknown as FloorGame;
      setMeta('over-time', { pitch: 'A game' }, at(1));
      expect(decisionInfo(game, read(), 'vision', 'Vision', ['vision'])!.timeline).toBeUndefined();
      setMeta('over-time', { launchAt: '2027-01-10T00:00:00.000Z', milestones: [{ label: 'Slice', date: '2026-12-30' }] }, at(2));
      const vision = FloorL1Schema.parse(decisionInfo(game, read(), 'vision', 'Vision', ['vision']));
      expect(vision.timeline?.milestones).toEqual([{ label: 'Slice', date: '2026-12-30' }]);
      const metric = { id: 'frame', label: 'Frame', kind: 'perf' as const, value: 20, device: 'Deck', at: '2026-12-02T00:00:00.000Z', history: [{ at: '2026-12-01T00:00:00.000Z', value: 30 }] };
      const r = setProduction('over-time', { acts: [], characters: [], inventory: [], metrics: [metric] }, at(3));
      if (!r.ok) throw new Error(r.error);
      expect(FloorL1Schema.parse(techInfo(game, read(), undefined)).facts![0]).toMatchObject({ device: 'Deck', history: metric.history });
    } finally { db.close(); }
  });
});
