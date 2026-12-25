import { afterAll, describe, expect, it } from 'vitest';
import { parseStatusSnapshot, STATUS_RANKING_RULE } from '@pof-std/contracts';
import { buildSnapshot, rankProblems } from '@/lib/game-status/snapshot';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { INBOX_TTL_MS, fixProblem, importAssets, openProblem, recordOwnerAction, setMeta, writeDecision } from '@/lib/game-status/writes';
import { dropReports, keptReport } from '@/__tests__/helpers/keptReport';

let n = 0;
const freshGame = () => `gs-s-${process.pid}-${Date.now().toString(36)}-${++n}`;
const T0 = new Date('2026-12-17T10:00:00.000Z');
const day = (d: number) => new Date(T0.getTime() + d * 86_400_000);

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

afterAll(dropReports);

describe('buildSnapshot', () => {
  it('is null for a game with no status', () => {
    expect(buildSnapshot(freshGame(), T0)).toBeNull();
  });

  it('case A: readiness = (settled + proven) / (2 x total) over the decisions that apply', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'A keeper trades memories with the sea.', engine: 'Godot', phase: 'production', launchAt: '2027-04-16T00:00:00.000Z' }, { now: T0 }));
    for (const d of ['vision.pitch', 'vision.feeling', 'vision.scope', 'vision.goal', 'play.loop', 'play.genre']) {
      must(writeDecision(g, { dimension: d, action: 'confirm', value: `answer for ${d}`, by: 'you' }, { now: T0 }));
    }
    const runRef = keptReport(g);
    for (const d of ['play.loop', 'play.genre']) {
      must(writeDecision(g, { dimension: d, action: 'evidence', evidence: { name: 'Bot run', runRef, passed: true } }, { now: T0 }));
    }
    must(writeDecision(g, { dimension: 'look.art', action: 'lock', value: 'Hand-drawn', by: 'you' }, { now: T0 }));
    must(writeDecision(g, { dimension: 'systems.multiplayer', action: 'na', reason: 'Single player' }, { now: T0 }));
    must(writeDecision(g, { dimension: 'tech.online', action: 'na', reason: 'Offline game' }, { now: T0 }));
    must(writeDecision(g, { dimension: 'ship.rating', action: 'propose', proposal: 'PEGI 12' }, { now: T0 }));

    const s = buildSnapshot(g, T0)!;
    // 65 decisions, 2 not needed -> 63 apply; settled 4 confirmed + 2 proven + 1 locked = 7; proven 2.
    // pct = 100 x 9 / 126 = 7.14 -> 7.
    expect(s.readiness).toEqual({ total: 63, settled: 7, proven: 2, pct: 7 });
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    expect(s.meta).toMatchObject({ pitch: 'A keeper trades memories with the sea.', engine: 'Godot', phase: 'production', launchAt: '2027-04-16T00:00:00.000Z' });
    expect(s.dimensions['play.loop']).toMatchObject({ state: 'evidenced', provenance: { decidedBy: 'you', evidence: { name: 'Bot run', runRef: 'report.json', passed: true } } });
    expect(s.dimensions['ship.rating']).toEqual({
      area: 'ship', label: 'Content rating', question: 'Everyone, teen or mature, and why?', who: 'propose', state: 'proposed', proposal: 'PEGI 12',
    });
    expect(s.dimensions['tech.online']).toMatchObject({ state: 'na', reason: 'Offline game' });
    // Absent values are omitted keys, never null.
    expect(JSON.stringify(s)).not.toContain('null');

    const vision = s.areas.find((a) => a.id === 'vision')!;
    expect(vision).toMatchObject({ dimensions: 6, status: 'partial' });
    expect(vision.counts).toMatchObject({ confirmed: 4, open: 2 });
    expect(s.areas.find((a) => a.id === 'rights')!.status).toBe('waiting');
    // No problem and nothing asked: the first open `ask` decision in display order.
    expect(s.dominant).toEqual({ kind: 'question', dimension: 'play.difficulty', title: 'Can the player fail, and what happens when they do?' });

    // An open problem on a proven decision withdraws the proof (derived, not stored): proven 1 -> pct = 800 / 126 = 6.35 -> 6.
    const p = must(openProblem(g, { kind: 'parry', dimension: 'play.loop', severity: 'attention', title: 'Loop stalls in act 2' }, { now: day(1) }));
    expect(buildSnapshot(g, day(1))!.readiness).toEqual({ total: 63, settled: 7, proven: 1, pct: 6 });
    must(fixProblem(g, { id: p.id }, { now: day(2) }));
    expect(buildSnapshot(g, day(2))!.readiness).toEqual({ total: 63, settled: 7, proven: 2, pct: 7 });
  });

  it('case B: ranking is blocked first, then impact by kind, then oldest first; rank 1 dominates', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'Racing on rooftops.' }, { now: day(-20) }));
    const open = (id: string, kind: string, dimension: string, severity: 'blocked' | 'attention', d: number) =>
      must(openProblem(g, { id, kind, dimension, severity, title: `${id} title`, detail: `${id} detail` }, { now: day(d) }));
    open('p-fps-new', 'fps', 'tech.performance', 'attention', 1);
    open('p-licence', 'unlicensed', 'rights.provenance', 'blocked', 3);
    open('p-build', 'buildfail', 'tech.build', 'blocked', 5);
    open('p-fps-old', 'fps', 'tech.performance', 'attention', 0);
    open('p-odd', 'weird', 'look.ui', 'attention', -10);
    open('p-trailer', 'trailer', 'ship.storePage', 'attention', 2);

    const s = buildSnapshot(g, day(6))!;
    expect(s.blockers.map((b) => [b.rank, b.id])).toEqual([
      [1, 'p-build'], [2, 'p-licence'], [3, 'p-fps-old'], [4, 'p-fps-new'], [5, 'p-trailer'], [6, 'p-odd'],
    ]);
    expect(s.ranking).toBe(STATUS_RANKING_RULE);
    expect(s.dominant).toEqual({ kind: 'blocker', dimension: 'tech.build', title: 'p-build title', detail: 'p-build detail', blocker: 'p-build' });
    expect(s.dimensions['tech.build'].state).toBe('blocked');
    expect(s.areas.find((a) => a.id === 'tech')!.status).toBe('blocked');
    expect(s.areas.find((a) => a.id === 'look')!.status).toBe('attention');
    expect(s.blockers[0]).toMatchObject({ area: 'tech', severity: 'blocked', openedAt: day(5).toISOString() });
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });

    // Fixing rank 1 promotes the next one.
    must(fixProblem(g, { id: 'p-build' }, { now: day(7) }));
    const s2 = buildSnapshot(g, day(7))!;
    expect(s2.blockers[0]).toMatchObject({ rank: 1, id: 'p-licence' });
    expect(s2.dimensions['tech.build'].state).toBe('open');
    expect(s2.history[0]).toMatchObject({ kind: 'problem-fixed', what: 'Fixed: p-build title' });
  });

  it('rankProblems breaks a full tie by id', () => {
    const t = '2026-12-01T00:00:00.000Z';
    expect(rankProblems([
      { id: 'b', kind: 'fps', severity: 'attention', opened_at: t },
      { id: 'a', kind: 'fps', severity: 'attention', opened_at: t },
    ]).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('an asked decision dominates over open ones and carries its proposal', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'x' }, { now: T0 }));
    must(writeDecision(g, { dimension: 'ship.stores', action: 'ask', proposal: 'Steam and itch.io', reason: 'Fits a short game' }, { now: T0 }));
    expect(buildSnapshot(g, T0)!.dominant).toEqual({
      kind: 'question', dimension: 'ship.stores', title: 'Poof marketplace, itch.io, Steam, mobile stores, consoles?',
      proposal: 'Steam and itch.io', reason: 'Fits a short game',
    });
  });

  it('runs inbox expiry first and summarises the inbox and assets', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'x' }, { now: T0 }));
    must(recordOwnerAction(g, { kind: 'answer', dimension: 'ship.price', value: 'Free' }, { now: T0 }));
    must(recordOwnerAction(g, { kind: 'answer', dimension: 'ship.stores', value: 'Steam' }, { now: day(1) }));
    must(importAssets(g, [{ id: 'a1', name: 'Lantern', stage: 'in-engine', category: 'Props' }, { id: 'a2', name: 'Keeper' }], { now: T0 }));
    expect(buildSnapshot(g, day(1))!.inbox).toEqual({ pending: 2, oldestPendingAt: T0.toISOString(), pendingDimensions: ['ship.price', 'ship.stores'] });
    const later = buildSnapshot(g, new Date(T0.getTime() + INBOX_TTL_MS))!;
    expect(later.inbox).toEqual({ pending: 1, oldestPendingAt: day(1).toISOString(), pendingDimensions: ['ship.stores'] });
    expect(later.history[0]).toMatchObject({ kind: 'inbox-expired', dimension: 'ship.price' });
    const expired = getStatusDb().prepare(`SELECT count(*) AS c FROM gs_inbox WHERE game_id = ? AND state = 'expired'`).get(g) as { c: number };
    expect(expired.c).toBe(1);
    // This game has no folder, so nothing can say whether the two files are there.
    expect(later.assets).toEqual({ total: 2, notKnown: 2, byStage: { 'in-engine': 1, unknown: 1 }, byCategory: { Props: 1, unknown: 1 } });
  });
});
