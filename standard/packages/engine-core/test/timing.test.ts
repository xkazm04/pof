import { describe, expect, it } from 'vitest';
import {
  cleanHalfWidth,
  createRng,
  gradePress,
  makeBot,
  openBattle,
  step,
  type BattleEvent,
  type BattleState,
  type Content,
} from '../src/index.ts';
import { sampleContent } from './fixtures/load.ts';

const content = sampleContent();
const W = { perfect: 2, clean: 6 };

describe('timing grades by frame', () => {
  it('exact boundaries: perfect <= 2, clean <= 6, miss beyond (both sides of impact)', () => {
    const at = (d: number) => gradePress(100 + d, 100, W);
    expect([0, 1, 2, -1, -2].map(at)).toEqual(['perfect', 'perfect', 'perfect', 'perfect', 'perfect']);
    expect([3, 6, -3, -6].map(at)).toEqual(['clean', 'clean', 'clean', 'clean']);
    expect([7, -7, 40].map(at)).toEqual(['miss', 'miss', 'miss']);
  });

  it('assist widens clean only (x2 by default); perfect is unchanged', () => {
    const at = (d: number) => gradePress(100 + d, 100, W, true);
    expect(cleanHalfWidth(W, true, 2)).toBe(12);
    expect([2, -2].map(at)).toEqual(['perfect', 'perfect']);
    expect([3, -3].map(at)).toEqual(['clean', 'clean']); // not promoted to perfect
    expect([7, 12, -12].map(at)).toEqual(['clean', 'clean', 'clean']);
    expect([13, -13].map(at)).toEqual(['miss', 'miss']);
    expect(cleanHalfWidth(W, false, 2)).toBe(6);
  });
});

/** Play greedy moves until `pred` holds. */
function until(c: Content, s: BattleState, pred: (s: BattleState) => boolean): BattleState {
  const bot = makeBot('greedy');
  let rng = createRng(1);
  for (let i = 0; i < 500 && !pred(s); i++) {
    const m = bot(s, c, rng);
    if (m === undefined) break;
    rng = m.rng;
    s = step(s, m.command, c).state;
  }
  return s;
}

function knightWindow(assist: boolean): BattleState {
  const opened = openBattle(content, 'first-gate', 5, { assist });
  if (!opened.ok) throw new Error('open failed');
  let s = until(content, opened.value.state, (x) => x.phase === 'command' && x.active === 'a0');
  const target = s.units.find((u) => u.side === 'foes' && u.hp > 0)?.uid as string;
  const r = step(s, { kind: 'choose', actor: 'a0', skill: 'power-strike', targets: [target] }, content);
  s = r.state;
  const open = r.events.find((e) => e.kind === 'timingWindowOpen');
  expect(open).toMatchObject({ timing: 'attack', perfect: 2, clean: assist ? 12 : 6 });
  expect(s.phase).toBe('timing');
  return s;
}

function graded(events: BattleEvent[]) {
  return events.find((e) => e.kind === 'timingGraded') as Extract<BattleEvent, { kind: 'timingGraded' }>;
}

describe('timed attack in a battle', () => {
  it('a press is graded by its own frame against the impact frame', () => {
    const s = knightWindow(false);
    const impact = s.timing?.impactFrame as number;
    expect(impact).toBe(s.timing!.openFrame + 24);
    const cases: [number, string][] = [[0, 'perfect'], [2, 'perfect'], [-2, 'perfect'], [3, 'clean'], [6, 'clean'], [-6, 'clean'], [7, 'miss'], [-7, 'miss']];
    for (const [d, want] of cases) {
      const g = graded(step(s, { kind: 'press', frame: impact + d }, content).events);
      expect(g).toMatchObject({ grade: want, pressFrame: impact + d, delta: d });
    }
  });

  it('assist: 3 frames off is still clean (not perfect), 12 is clean, 13 is a miss', () => {
    const s = knightWindow(true);
    const impact = s.timing?.impactFrame as number;
    expect(graded(step(s, { kind: 'press', frame: impact + 2 }, content).events).grade).toBe('perfect');
    expect(graded(step(s, { kind: 'press', frame: impact + 3 }, content).events).grade).toBe('clean');
    expect(graded(step(s, { kind: 'press', frame: impact + 12 }, content).events).grade).toBe('clean');
    expect(graded(step(s, { kind: 'press', frame: impact + 13 }, content).events).grade).toBe('miss');
  });

  it('no press: a tick past the window grades miss at the close frame', () => {
    const s = knightWindow(false);
    const impact = s.timing!.impactFrame;
    const early = step(s, { kind: 'tick', frames: impact + 6 - s.frame }, content);
    expect(early.state.phase).toBe('timing');
    expect(early.events).toEqual([]);
    const late = step(early.state, { kind: 'tick', frames: 1 }, content);
    expect(graded(late.events)).toMatchObject({ grade: 'miss' });
    expect(graded(late.events).pressFrame).toBeUndefined();
  });

  it('a perfect hit deals x1.5 of a miss, a clean one x1.2 (same spread draw)', () => {
    const s = knightWindow(false);
    const impact = s.timing!.impactFrame;
    const dmg = (frame: number) => {
      const ev = step(s, { kind: 'press', frame }, content).events.find((e) => e.kind === 'damage');
      return (ev as Extract<BattleEvent, { kind: 'damage' }>).amount;
    };
    const miss = dmg(impact + 30);
    expect(dmg(impact) / miss).toBeCloseTo(1.5, 1);
    expect(dmg(impact + 4) / miss).toBeCloseTo(1.2, 1);
  });

  it('a press before the window opened is refused and does not burn the window', () => {
    const s = knightWindow(false);
    const r = step(s, { kind: 'press', frame: s.timing!.openFrame - 1 }, content);
    expect(r.events[0]).toMatchObject({ kind: 'refused', command: 'press' });
    expect(r.state).toBe(s);
  });
});

describe('timed defence', () => {
  it("a perfect defend press cuts the foe's hit to about a quarter", () => {
    const opened = openBattle(content, 'first-gate', 3);
    if (!opened.ok) throw new Error('open failed');
    // The wolf (fastest) opens: tick through its telegraph to its bite's defend window.
    let s = opened.value.state;
    expect(s.phase).toBe('intent');
    expect(s.intent).toMatchObject({ actor: 'f0', skill: 'bite' });
    s = step(s, { kind: 'tick', frames: 30 }, content).state;
    expect(s.phase).toBe('timing');
    expect(s.timing?.kind).toBe('defend');
    const impact = s.timing!.impactFrame;
    const hit = (cmd: Parameters<typeof step>[1]) => {
      const r = step(s, cmd, content);
      return (r.events.find((e) => e.kind === 'damage') as Extract<BattleEvent, { kind: 'damage' }>);
    };
    const perfect = hit({ kind: 'press', frame: impact });
    const missed = hit({ kind: 'tick', frames: 100 });
    expect(perfect.grade).toBe('perfect');
    expect(missed.grade).toBe('miss');
    expect(perfect.amount / missed.amount).toBeCloseTo(0.25, 1);
  });
});
