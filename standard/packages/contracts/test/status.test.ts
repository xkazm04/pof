import { describe, expect, it } from 'vitest';
import {
  STATUS_SNAPSHOT_FORMAT,
  parseInboxItem,
  parseStatusSnapshot,
  StatusViewSchema,
  readinessPct,
  type ParseResult,
} from '@pof-std/contracts';

const pathsOf = (r: ParseResult<unknown>) => (r.ok ? [] : r.issues.map((i) => i.path));
const T = '2026-12-17T10:00:00.000Z';

const snapshot = (over: Record<string, unknown> = {}) => ({
  format: STATUS_SNAPSHOT_FORMAT,
  gameId: 'lanternfall',
  asOf: T,
  meta: { pitch: 'A keeper trades memories with the sea.', engine: 'Godot', phase: 'production', onboardedAt: T, updatedAt: T },
  readiness: { total: 57, settled: 52, proven: 20, pct: 63 },
  areas: [{
    id: 'tech', label: 'Engine and tech', dimensions: 1,
    counts: { open: 0, asked: 0, proposed: 0, confirmed: 1, locked: 0, evidenced: 0, blocked: 0 }, status: 'attention',
  }],
  dimensions: {
    'tech.performance': {
      area: 'tech', label: 'Performance budget', question: 'Which frame rate and memory on which machine?', who: 'propose',
      state: 'confirmed', answer: '60 fps on desktop',
      provenance: { decidedBy: 'Claude Code', decidedAt: T, source: 'chat', evidence: { name: 'Performance capture', runRef: '#12', passed: false, at: T } },
    },
  },
  dominant: { kind: 'blocker', dimension: 'tech.performance', title: 'Linux runs at 42 fps (target 60)', blocker: 'p-fps' },
  blockers: [{
    id: 'p-fps', rank: 1, kind: 'fps', dimension: 'tech.performance', area: 'tech', severity: 'attention',
    title: 'Linux runs at 42 fps (target 60)', owner: 'Claude Code', openedAt: T,
    action: { who: 'Claude Code', what: 'Profiling the busiest level', needsHuman: false, choices: [] },
  }],
  history: [{ id: 1, at: T, who: 'Claude Code', kind: 'problem-opened', dimension: 'tech.performance', what: 'Problem found: Linux runs at 42 fps' }],
  ranking: 'rule',
  inbox: { pending: 0 },
  assets: { total: 0, byStage: {}, byCategory: {} },
  views: {},
  ...over,
});

describe('pof.status-snapshot/4', () => {
  it('a well-formed snapshot parses', () => {
    expect(pathsOf(parseStatusSnapshot(snapshot()))).toEqual([]);
  });

  it('absent values are omitted keys: null is refused', () => {
    const s = snapshot();
    (s.dimensions['tech.performance'] as Record<string, unknown>).proposal = null;
    expect(pathsOf(parseStatusSnapshot(s))).toEqual(['dimensions.tech.performance.proposal']);
  });

  it('refuses a state outside the wire values', () => {
    const s = snapshot();
    (s.dimensions['tech.performance'] as Record<string, unknown>).state = 'done';
    expect(pathsOf(parseStatusSnapshot(s))).toEqual(['dimensions.tech.performance.state']);
  });

  it('pct must agree with the readiness formula', () => {
    expect(pathsOf(parseStatusSnapshot(snapshot({ readiness: { total: 57, settled: 52, proven: 20, pct: 64 } })))).toEqual(['readiness.pct']);
  });

  it('blockers are in rank order and a blocker dominant is rank 1', () => {
    const s = snapshot();
    (s.blockers[0] as Record<string, unknown>).rank = 2;
    expect(pathsOf(parseStatusSnapshot(s))).toEqual(['blockers.0.rank']);
    expect(pathsOf(parseStatusSnapshot(snapshot({ dominant: { kind: 'blocker', dimension: 'tech.performance', title: 'x', blocker: 'other' } }))))
      .toEqual(['dominant.blocker']);
  });

  it('refuses a severity outside blocked | attention', () => {
    const s = snapshot();
    (s.blockers[0] as Record<string, unknown>).severity = 'critical';
    expect(pathsOf(parseStatusSnapshot(s))).toEqual(['blockers.0.severity']);
  });
});

describe('readinessPct', () => {
  it('matches the generator: (settled + proven) / (2 x total), Python round', () => {
    expect(readinessPct(52, 20, 57)).toBe(63); // the lanternfall production snapshot
    expect(readinessPct(6, 4, 8)).toBe(62); // 62.5 rounds half to even
    expect(readinessPct(200, 54, 200)).toBe(64); // 63.5 rounds half to even
    expect(readinessPct(0, 0, 0)).toBe(0);
  });
});

describe('views', () => {
  const view = (blocks: unknown[], where: 'room' | 'hall' = 'hall') => ({ [where]: blocks, by: 'Claude Code', updatedAt: T });
  const ok = (v: unknown) => StatusViewSchema.safeParse(v).success;

  it('a room and a hall made of every block type parse', () => {
    const img = { path: 'art/rivet.png' };
    expect(ok({
      room: [{ type: 'figure', value: '5/10', unit: 'ready' }, { type: 'chips', items: [{ label: 'Godot 4.7.2', state: 'done' }] }],
      hall: [
        { type: 'text', text: 'A factory robot survives.', quote: true },
        { type: 'facts', rows: [{ label: 'Scope', value: 'about 5 hours' }] },
        { type: 'steps', shape: 'spine', items: [{ label: 'Quest 1', state: 'done', image: img, steps: [{ label: 'Dock 9' }] }, { label: 'Act 1', state: 'missing' }] },
        { type: 'checklist', source: 'Godot knowledge pack', items: [{ label: 'Measured on a Steam Deck', state: 'todo', problem: 'deck' }] },
        { type: 'images', items: [{ ref: { asset: 'characters/rivet.png' }, tag: 'in game' }] },
        { type: 'cards', items: [{ name: 'Don Fax', role: 'hires him', state: 'missing', lines: ['Profile written'] }] },
        { type: 'bars', unit: 'files', items: [{ label: 'impacts', value: 5, highlight: true }] },
        { type: 'swatches', items: [{ name: 'Vermilion', color: '#e0482b', rule: 'accent' }] },
      ],
      by: 'Claude Code', updatedAt: T,
    })).toBe(true);
  });

  it('refuses an unknown block, an empty view part, too many room blocks, and a bad colour', () => {
    expect(ok(view([{ type: 'gauge', value: 3 }]))).toBe(false);
    expect(ok(view([]))).toBe(false);
    expect(ok(view([1, 2, 3, 4].map((n) => ({ type: 'figure', value: String(n) })), 'room'))).toBe(false);
    expect(ok(view([{ type: 'swatches', items: [{ name: 'Red', color: 'red' }] }]))).toBe(false);
  });

  it('an image path stays inside the game folder and is an image', () => {
    const img = (path: string) => ok(view([{ type: 'images', items: [{ ref: { path } }] }]));
    expect(img('project/art/rivet.png')).toBe(true);
    expect(img('../secrets/rivet.png')).toBe(false);
    expect(img('art/../../x.png')).toBe(false);
    expect(img('/etc/rivet.png')).toBe(false);
    expect(img('C:/art/rivet.png')).toBe(false);
    expect(img('art/notes.txt')).toBe(false);
  });

  it('the snapshot carries views keyed by area or dimension id', () => {
    const views = { tech: view([{ type: 'figure', value: '5/10' }], 'room'), 'story.cast': view([{ type: 'text', text: 'Cast' }]) };
    expect(pathsOf(parseStatusSnapshot(snapshot({ views })))).toEqual([]);
    expect(pathsOf(parseStatusSnapshot(snapshot({ views: { 'Bad Target': views.tech } })))).not.toEqual([]);
  });

  it('meta takes a launch label and milestones as calendar dates', () => {
    const meta = { onboardedAt: T, updatedAt: T, launchAt: T, launchLabel: 'Steam Next Fest', milestones: [{ label: 'Act 1 outline', date: '2027-01-31' }] };
    expect(pathsOf(parseStatusSnapshot(snapshot({ meta })))).toEqual([]);
    expect(pathsOf(parseStatusSnapshot(snapshot({ meta: { ...meta, milestones: [{ label: 'x', date: '31 Jan' }] } })))).not.toEqual([]);
  });
});
