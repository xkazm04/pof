import { describe, expect, it } from 'vitest';
import { buildContent, createBattle, createHookRegistry, fromSavePayload, step, toSavePayload, type Content } from '../src/index.ts';

/** One hero with `hp` and a skill costing `cost`, against one foe: the same game before and after a balance change. */
function game({ hp = 500, cost = 0, foeCost = 0 } = {}): Content {
  const r = buildContent(
    [
      {
        file: 'resume',
        data: {
          units: [
            { id: 'hero', name: 'Hero', stats: { hp, mp: 5, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['poke', 'mend'] },
            { id: 'foe', name: 'Foe', stats: { hp: 500, mp: 5, atk: 1, def: 0, mag: 0, res: 0, spd: 1 }, skills: ['claw'] },
          ],
          skills: [
            { id: 'poke', name: 'Poke', cost, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
            { id: 'mend', name: 'Mend', cost: 0, target: 'self', effects: [{ kind: 'heal', power: 5, scale: 'flat' }] },
            { id: 'claw', name: 'Claw', cost: foeCost, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
          ],
          battles: [{ id: 'gate', allies: ['hero'], foes: ['foe'], arena: 'yard', rules: { telegraphFrames: 10, spread: 0 } }],
        },
      },
    ],
    createHookRegistry(),
  );
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}

const opened = (c: Content) => {
  const r = createBattle(c, 'gate', 1);
  if (!r.ok) throw new Error('open failed');
  return r.value;
};

describe('a battle resumed after the game was rebalanced', () => {
  it('a heal never takes health away from a unit over its new maximum', () => {
    const r = step(opened(game({ hp: 500 })), { kind: 'choose', actor: 'a0', skill: 'mend', targets: ['a0'] }, game({ hp: 200 }));
    expect(r.events.find((e) => e.kind === 'heal')).toMatchObject({ amount: 0 });
    expect(r.state.units[0]?.hp).toBe(500);
  });

  it('a foe whose shown skill now costs more than it has never goes below 0 mp', () => {
    const before = game();
    const shown = step(opened(before), { kind: 'choose', actor: 'a0', skill: 'poke', targets: ['f0'] }, before).state;
    expect(shown.phase).toBe('intent');
    const after = game({ foeCost: 9 });
    const s = step(shown, { kind: 'tick', frames: 10 }, after).state;
    expect(s.units[1]?.mp).toBe(0);
    expect(fromSavePayload(toSavePayload(s), after)).toMatchObject({ ok: true });
  });
});
