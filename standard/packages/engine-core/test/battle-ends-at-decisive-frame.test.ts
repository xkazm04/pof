import { expect, it } from 'vitest';
import { buildContent, createBattle, step, type BattleState } from '@pof-std/engine-core';

it('splitting a tick across a fatal enemy attack leaves the same final frame', () => {
  const stats = { hp: 100, atk: 100, mag: 20, def: 0, res: 0, spd: 10 };
  const built = buildContent([{
    file: 'duel.json',
    data: {
      units: [
        { id: 'hero', name: 'Hero', stats, skills: ['strike'] },
        { id: 'guard', name: 'Guard', stats: { ...stats, spd: 20 }, skills: ['strike'] },
      ],
      skills: [
        { id: 'strike', name: 'Strike', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
      ],
      battles: [{
        id: 'duel', arena: 'yard', allies: ['hero'], foes: ['guard'],
        rules: { telegraphFrames: 30, spread: 0 },
      }],
    },
  }]);
  if (!built.ok) throw new Error(JSON.stringify(built.issues));
  const content = built.value;
  const opened = createBattle(content, 'duel', 1);
  if (!opened.ok) throw new Error(JSON.stringify(opened.issues));

  const tick = (state: BattleState, frames: number) => step(state, { kind: 'tick', frames }, content).state;
  const whole = tick(opened.value, 35);
  const split = tick(tick(opened.value, 30), 5);

  expect(whole.winner).toBe('foes');
  expect(split.winner).toBe('foes');
  expect(whole.frame).toBe(30);
  expect(whole).toEqual(split);
});
