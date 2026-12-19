/**
 * The Floor Plan's room content: which room each decision and problem is drawn in (`planRoomAreas` over `PLAN_ROOMS`),
 * `timelineOf` (the ship milestone line, drawn in Vision), the `trend` block (Poof reads the points; stale points never pass for current),
 * scope `parts` and drift, the agent's `asks` (after the open room's blocks, never at rest), and the open room's layout.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ViewBlockSchema, type StatusSnapshot, type ViewBlock } from '@pof-std/contracts';
import { Block } from '@/components/layout-lab/game/floorplan/blocks/Block';
import { BlockEnvContext } from '@/components/layout-lab/game/floorplan/blocks/blockContext';
import { readTrend, type TrendB } from '@/components/layout-lab/game/floorplan/blocks/trendModel';
import { driftWords, partSpans, type ProgressB } from '@/components/layout-lab/game/floorplan/blocks/scopeWords';
import { hallLayoutOf, planRooms, restBlockOf } from '@/components/layout-lab/game/floorplan/planModel';
import { planDecisions, planRoomAreas } from '@/components/layout-lab/game/floorplan/model';
import { timelineOf } from '@/components/layout-lab/game/floorplan/pulseModel';
import { snapshot } from './fixture';

afterEach(cleanup);

const fps: TrendB = {
  type: 'trend', title: '1 % low frame rate', unit: 'fps', better: 'up', target: 60,
  points: [{ at: '2027-07-01', value: 66 }, { at: '2027-07-15', value: 64 }, { at: '2027-08-01', value: 52, fail: true }, { at: '2027-08-14', value: 48 }],
};
const asks: ViewBlock = { type: 'asks', items: [{ question: 'How many quests should Act 2 hold?', unlocks: 'the Act 2 estimate', dimension: 'vision.scope' }] };
const scope: ProgressB = {
  type: 'progress', unit: 'min', built: 9, designed: 24, estimate: 274, was: 240, wasOn: '2026-12-01',
  parts: [{ label: 'Prologue', built: 4, designed: 4, estimate: 4 }, { label: 'Act 1', built: 5, designed: 20, estimate: 55 }, { label: 'Finale', built: 0, estimate: 30 }],
};

describe('the contract', () => {
  it('parses trend, asks and scope parts, and refuses a part built past its design or a one-point trend', () => {
    expect(ViewBlockSchema.safeParse(fps).success).toBe(true);
    expect(ViewBlockSchema.safeParse(asks).success).toBe(true);
    expect(ViewBlockSchema.safeParse(scope).success).toBe(true);
    expect(ViewBlockSchema.safeParse({ ...scope, parts: [{ label: 'A', built: 5, designed: 2, estimate: 9 }] }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ ...fps, points: [fps.points[0]] }).success).toBe(false);
  });
});

describe('trend', () => {
  it('reads the newest point against the target and the direction, all by Poof', () => {
    const r = readTrend(fps, '2027-08-15T09:00:00.000Z');
    expect(r.newest.value).toBe(48);
    expect(r.meets).toBe(false);
    expect(r.moved).toBe('worse');
    expect(r.ageDays).toBe(1);
    expect(r.stale).toBe(false);
    expect(r.fails).toBe(1);
    expect(readTrend(fps, '2027-10-01T00:00:00.000Z').stale).toBe(true);
  });

  it('says it in words in a room, and says stale instead of passing an old point for current', () => {
    const env = (asOf: string) => ({ gameId: 'g', blockers: [], asOf });
    const r = render(<BlockEnvContext.Provider value={env('2027-08-15T09:00:00.000Z')}><Block b={fps} density="room" /></BlockEnvContext.Provider>);
    expect(r.container.textContent).toContain('misses 60');
    expect(r.container.textContent).toContain('2 of the last 4 missed');
    expect(r.container.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('misses the 60 fps target');
    cleanup();
    const s = render(<BlockEnvContext.Provider value={env('2027-10-15T09:00:00.000Z')}><Block b={fps} density="room" /></BlockEnvContext.Provider>);
    expect(s.container.textContent).toContain('stale');
    expect(s.container.textContent).not.toContain('misses');
  });
});

describe('scope parts and drift', () => {
  it('lays each part as wide as its estimate and says how the scope moved', () => {
    const spans = partSpans(scope);
    expect(spans.map((x) => Math.round(x.width))).toEqual([4, 62, 34]);
    expect(spans[0].built).toBe(100);
    expect(driftWords(scope)).toBe('scope up from ~240');
    expect(driftWords({ ...scope, was: 274 })).toBe('');
    const h = render(<Block b={scope} density="hall" />);
    expect(h.container.querySelectorAll('.fp-parts-table tbody tr')).toHaveLength(3);
  });
});

describe('asks', () => {
  it('never draws at rest, and goes after the blocks of an open room', () => {
    expect(restBlockOf([asks])).toBeUndefined();
    const lay = hallLayoutOf({ room: [scope], hall: [asks, scope, fps], by: 'Claude Code', updatedAt: '2027-08-15T00:00:00.000Z' });
    expect(lay.asks).toHaveLength(1);
    expect(lay.lead).toBe(scope);
    expect(lay.rest).toEqual([fps]);
  });
});

describe('the rooms over the decision areas', () => {
  it('gathers the charter in Vision, moves the ROOM_OF_DIMENSION decisions, and draws each problem in its decision’s room', () => {
    const snap = snapshot();
    const rooms = planRoomAreas(snap, planDecisions(snap));
    expect(rooms.map((r) => r.id)).toEqual(['vision', 'story', 'characters', 'run', 'art', 'sound', 'tech']);
    const of = (id: string) => rooms.find((r) => r.id === id)!;
    const ids = (id: string) => of(id).decisions.map((d) => d.id);
    expect(ids('vision')).toEqual([
      'vision.pitch', 'vision.scope', 'vision.audience', 'play.genre', 'play.loop', 'systems.save', 'systems.combat',
      'ship.storePage', 'ship.price', 'rights.ip', 'rights.licences',
    ]);
    expect(ids('story')).toEqual(['story.setting', 'story.structure']);
    expect(ids('characters')).toEqual(['story.cast']);
    expect(ids('sound')).toEqual(['story.dialogue']);
    expect(ids('art')).toEqual(['look.art', 'look.sources']);
    expect(ids('run')).toEqual([]);
    expect(of('run').status).toBe('na');
    expect(of('run').mode).toBe('ghost');
    expect(of('characters').decisions[0].room).toBe('characters');
    expect(of('characters').decisions[0].area).toBe('story');
    expect(of('sound').problems.map((b) => b.id)).toEqual(['p-voice']);
    expect(of('story').problems).toEqual([]);
    expect(of('vision').problems.map((b) => b.id)).toEqual(['p-trailer']);
    expect(of('tech').problems.map((b) => b.id)).toEqual(['p-fps', 'p-deck']);
    expect(of('tech').counts).toMatchObject({ confirmed: 2, proposed: 1 });
    expect(of('art').status).toBe('asked');
  });
});

describe('the ship milestone line', () => {
  it('draws Ship from meta milestones, with today placed and a passed undone milestone late', () => {
    const base = snapshot();
    const snap: StatusSnapshot = {
      ...base, asOf: '2027-08-15T09:00:00.000Z',
      meta: { ...base.meta, launchAt: '2027-11-15T00:00:00.000Z', launchLabel: 'Release',
        milestones: [{ label: 'Slice exit', date: '2027-02-28', done: true }, { label: 'Acts 3-4', date: '2027-08-01' }, { label: 'Release', date: '2027-11-15' }] },
    };
    const t = timelineOf(snap)!;
    expect(t.marks.map((m) => m.late)).toEqual([false, true, false]);
    expect(t.today).toBeGreaterThan(0);
    expect(t.today).toBeLessThan(100);
    // Vision holds ship, so it carries the line; no other room does.
    expect(planRooms(snap).find((r) => r.area.id === 'vision')?.timeline).toBeTruthy();
    expect(planRooms(snap).filter((r) => r.timeline).map((r) => r.area.id)).toEqual(['vision']);
    expect(timelineOf({ ...base, meta: { ...base.meta, milestones: undefined } })).toBeNull();
  });
});
