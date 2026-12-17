import { describe, expect, it } from 'vitest';
import {
  STATUS_SNAPSHOT_FORMAT,
  parseInboxItem,
  parseStatusSnapshot,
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
  ...over,
});

describe('pof.status-snapshot/3', () => {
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
