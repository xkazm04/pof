import { expect, it } from 'vitest';
import { buildContent, createBattle, createRng, makeBot, step } from '@pof-std/engine-core';

it('the greedy bot picks the higher-damage attack against a protected back-row enemy', () => {
  const stats = { hp: 100, atk: 40, mag: 20, def: 0, res: 0, spd: 10 };
  const built = buildContent([{
    file: 'duel.json',
    data: {
      units: [
        { id: 'hero', name: 'Hero', stats, skills: ['strike', 'bolt'] },
        { id: 'guard', name: 'Guard', stats: stats, skills: ['strike'] },
      ],
      skills: [
        { id: 'strike', name: 'Strike', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
        { id: 'bolt', name: 'Bolt', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'mag' }] },
      ],
      battles: [{
        id: 'duel', arena: 'yard', allies: ['hero'], foes: [{ unit: 'guard', row: 'back' }],
        rules: { backRowTaken: 0.25, spread: 0 },
      }],
    },
  }]);
  if (!built.ok) throw new Error(JSON.stringify(built.issues));
  const content = built.value;
  const opened = createBattle(content, 'duel', 1);
  if (!opened.ok) throw new Error(JSON.stringify(opened.issues));

  const move = makeBot('greedy')(opened.value, content, createRng(1));
  if (!move) throw new Error('The greedy bot gave no command on the player turn');

  const result = step(opened.value, move.command, content);
  expect(result.state.units.find((unit) => unit.def === 'guard')?.hp).toBe(80);
});
