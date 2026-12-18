/**
 * The Floor Plan's scope blocks: `progress` (built vs designed vs the estimated whole, on one track) and `tally`
 * (designed vs built per group, a tile per group with something designed), their place first in `restBlockOf`, and
 * the room badges that replaced the unreadable segbar and keynote ("1 needs you", "4 to confirm", nothing at zero).
 * The sample vision and story views below are the shapes the agent guide teaches.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StatusViewSchema, ViewBlockSchema, type ViewBlock } from '@pof-std/contracts';
import { Block, isWide } from '@/components/layout-lab/game/floorplan/blocks/Block';
import { estimateWords, progressSentence, tallyWords, trackOf, type ProgressB } from '@/components/layout-lab/game/floorplan/blocks/scopeWords';
import { badgesOf, planRooms, REST_ORDER, restBlockOf } from '@/components/layout-lab/game/floorplan/planModel';
import { snapshot } from './fixture';

afterEach(cleanup);

const progress: ProgressB = { type: 'progress', title: 'Playtime toward the ~5 h', unit: 'min', built: 9, designed: 60, estimate: 274, label: 'pitch.md:44-50' };
const tally: ViewBlock = {
  type: 'tally', title: 'Quests per act', unit: 'quests',
  items: [
    { label: 'Prologue', designed: 1, built: 1, state: 'done', entries: [{ label: 'Line accident', state: 'done' }] },
    { label: 'Clock-Out', designed: 1, built: 0, state: 'todo' },
    { label: 'Act 1', designed: 3, built: 1, state: 'partial', note: 'robot bosses hire Rivet',
      entries: [{ label: 'Collect Call', state: 'done' }, { label: 'Second job', state: 'todo' }, { label: 'Soul 1', state: 'todo' }] },
    { label: 'Act 2', designed: 0, built: 0 },
  ],
};
const fig: ViewBlock = { type: 'figure', value: '~5 h', unit: 'of play' };
const spine: ViewBlock = { type: 'steps', shape: 'spine', items: [{ label: 'Act 1', state: 'done' }] };
const check: ViewBlock = { type: 'checklist', items: [{ label: 'CI', state: 'failing' }] };

/** The vision and story views the lead agent writes with these blocks. */
export const SAMPLE_VIEWS = {
  vision: { room: [progress], hall: [progress, fig], by: 'Claude Code', updatedAt: '2026-12-18T00:00:00.000Z' },
  story: { room: [tally], hall: [tally, spine], by: 'Claude Code', updatedAt: '2026-12-18T00:00:00.000Z' },
};

describe('the contract', () => {
  it('parses progress and tally, and the sample views', () => {
    expect(ViewBlockSchema.safeParse(progress).success).toBe(true);
    expect(ViewBlockSchema.safeParse({ ...progress, estimateMax: 300, firm: false }).success).toBe(true);
    expect(ViewBlockSchema.safeParse(tally).success).toBe(true);
    for (const v of Object.values(SAMPLE_VIEWS)) expect(StatusViewSchema.safeParse(v).success).toBe(true);
  });

  it('refuses built over designed, an inverted range, a missing unit or a zero estimate', () => {
    expect(ViewBlockSchema.safeParse({ ...progress, built: 61 }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ ...progress, estimateMax: 200 }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ type: 'progress', built: 1, estimate: 5 }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ ...progress, estimate: 0 }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ type: 'tally', items: [{ label: 'A', designed: 2, built: 3 }] }).success).toBe(false);
    expect(ViewBlockSchema.safeParse({ type: 'tally', items: [{ label: 'A', designed: 1.5, built: 0 }] }).success).toBe(false);
  });
});

describe('restBlockOf', () => {
  it('puts progress, then tally, then a measured trend, ahead of every other block', () => {
    expect(REST_ORDER.slice(0, 4)).toEqual(['progress', 'tally', 'trend', 'figure']);
    expect(restBlockOf([fig, spine, tally, progress])).toBe(progress);
    expect(restBlockOf([check, fig, tally])).toBe(tally);
  });

  it('skips a tally with nothing designed', () => {
    const empty: ViewBlock = { type: 'tally', items: [{ label: 'Act 2', designed: 0, built: 0 }] };
    expect(restBlockOf([empty, fig])).toBe(fig);
    expect(restBlockOf([empty])).toBeUndefined();
  });
});

describe('progress', () => {
  it('words the estimate honestly: ~, a range, or firm', () => {
    expect(estimateWords(progress)).toBe('~274');
    expect(estimateWords({ ...progress, estimateMax: 300 })).toBe('~274-300');
    expect(estimateWords({ ...progress, firm: true })).toBe('274');
  });

  it('lays the track out on one scale, and says when the scope grew past the estimate', () => {
    const t = trackOf(progress);
    expect(t.built + t.designed + t.remaining + t.range).toBeCloseTo(100);
    expect(t.over).toBe(false);
    expect(trackOf({ ...progress, built: 300, designed: 300 }).over).toBe(true);
    expect(progressSentence(progress)).toBe('9 of ~274 min built, 3%; 60 min designed (51 not built yet); the total is an estimate');
  });

  it('draws the track and the caption in a room, and a keyed track in the hall', () => {
    const r = render(<Block b={progress} density="room" />);
    expect(r.container.textContent).toContain('3% 9 of ~274 min built');
    expect(r.container.textContent).toContain('60 designed');
    expect(r.container.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('the total is an estimate');
    expect([...r.container.querySelectorAll('.fp-track > i')].map((i) => i.getAttribute('data-part'))).toEqual(['built', 'designed', 'remaining']);
    cleanup();
    const h = render(<Block b={{ ...progress, estimateMax: 300 }} density="hall" />);
    expect(h.container.querySelector('.fp-track > [data-part="range"]')).toBeTruthy();
    expect(h.container.querySelector('.fp-progress-key')?.textContent).toContain('Designed, not built51 min');
    expect(h.container.querySelector('.fp-progress-key')?.textContent).toContain('Total (estimate)~274-300 min');
  });
});

describe('tally', () => {
  it('omits groups with nothing designed, in the room and in the hall', () => {
    const r = render(<Block b={tally} density="room" />);
    expect([...r.container.querySelectorAll('.fp-tally-tile .fp-tally-label')].map((l) => l.textContent)).toEqual(['Prologue', 'Clock-Out', 'Act 1']);
    expect(r.container.textContent).toContain('2 of 5 quests built');
    expect(r.container.textContent).not.toContain('Act 2');
    cleanup();
    const h = render(<Block b={tally} density="hall" />);
    expect(h.container.querySelectorAll('.fp-tally-card')).toHaveLength(3);
    expect(h.container.textContent).not.toContain('Act 2');
    expect(h.container.textContent).toContain('Collect Call');
    expect(h.container.querySelectorAll('.fp-tally-card')[2].querySelectorAll('.fp-tally-cells i[data-on]')).toHaveLength(1);
  });

  it('says so when nothing is designed, draws seven acts as a compact grid, and folds past eight into +N', () => {
    const none: ViewBlock = { type: 'tally', unit: 'quests', items: [{ label: 'Act 2', designed: 0, built: 0 }] };
    expect(render(<Block b={none} density="room" />).container.textContent).toBe('Nothing designed yet (quests)');
    cleanup();
    const many: ViewBlock = { type: 'tally', items: Array.from({ length: 7 }, (_, i) => ({ label: `Act ${i}`, designed: 2, built: 1 })) };
    const r = render(<Block b={many} density="room" />);
    expect(r.container.querySelectorAll('.fp-tally-tile')).toHaveLength(7);
    expect(r.container.querySelector('[data-compact]')).toBeTruthy();
    expect(tallyWords(many as Extract<ViewBlock, { type: 'tally' }>)).toBe('7 of 14 built');
    expect(isWide(many)).toBe(true);
    cleanup();
    const ten: ViewBlock = { type: 'tally', items: Array.from({ length: 10 }, (_, i) => ({ label: `W${i}`, designed: 2, built: 1 })) };
    const t = render(<Block b={ten} density="room" />);
    expect(t.container.querySelectorAll('.fp-tally-tile')).toHaveLength(7);
    expect(t.container.querySelector('.fp-tally-more')?.textContent).toBe('+3');
  });

  it('opens one group at a time in the hall: first the one with work in flight, then the one clicked', () => {
    const h = render(<Block b={tally} density="hall" />);
    const detail = () => h.container.querySelector('[data-testid="fp-tally-detail"]')?.textContent ?? '';
    expect(detail()).toContain('Act 1');
    expect(detail()).toContain('Second job');
    fireEvent.click(h.container.querySelectorAll('.fp-tally-card')[0]);
    expect(detail()).toContain('Line accident');
    expect(h.container.querySelectorAll('.fp-tally-card[aria-pressed="true"]')).toHaveLength(1);
  });
});

describe('room badges', () => {
  it('say what waits on the owner in words, and nothing when nothing waits', () => {
    const rooms = planRooms(snapshot());
    const tech = rooms.find((r) => r.area.id === 'tech')!;
    expect(badgesOf(tech).map((b) => b.text)).toEqual(['1 needs you', '1 to confirm']);
    const quiet = rooms.find((r) => r.drafts === 0 && r.area.problems.length === 0 && !r.area.decisions.some((d) => d.state === 'asked'));
    expect(quiet && badgesOf(quiet)).toEqual([]);
  });
});
