import { describe, expect, it } from 'vitest';
import { fromSavePayload, openBattle, step, toSavePayload, type BattleState } from '../src/index.ts';
import { sampleContent } from './fixtures/load.ts';

const content = sampleContent();

/** The sample battle at its first command. */
function atCommand(): BattleState {
  const r = openBattle(content, 'first-gate', 3);
  if (!r.ok) throw new Error('open failed');
  let s = r.value.state;
  for (let i = 0; i < 20 && s.phase !== 'command'; i++) s = step(s, { kind: 'tick', frames: 60 }, content).state;
  return s;
}

const pathsOf = (state: unknown): string[] => {
  const r = fromSavePayload({ v: 1, state }, content);
  return r.ok ? [] : r.issues.map((i) => i.path);
};

describe('a battle save must be one somebody can continue', () => {
  it('reads back a battle waiting for a command', () => {
    const s = atCommand();
    expect(s.phase).toBe('command');
    expect(fromSavePayload(toSavePayload(s), content)).toEqual({ ok: true, value: s });
  });

  it('refuses a command phase with nobody, a foe or a fallen ally to act', () => {
    const { active, ...nobody } = atCommand();
    expect(pathsOf(nobody)).toEqual(['state.active']);
    expect(pathsOf({ ...nobody, active: 'f0' })).toEqual(['state.active']);
    expect(pathsOf({ ...nobody, active, units: nobody.units.map((u) => (u.uid === active ? { ...u, hp: 0 } : u)) })).toEqual(['state.active']);
  });

  it('refuses an ended battle without a winner', () => {
    expect(pathsOf({ ...atCommand(), phase: 'ended' })).toEqual(['state.winner']);
  });
});
