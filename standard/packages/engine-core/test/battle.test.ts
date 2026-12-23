import { describe, expect, it } from 'vitest';
import {
  buildContent,
  createBattle,
  createHookRegistry,
  loadContent,
  openBattle,
  step,
  type BattleEvent,
  type BattleState,
  type Content,
} from '../src/index.ts';
import { sampleContent, sampleFiles, sampleManifest, sampleRegistry } from './fixtures/load.ts';

const content = sampleContent();

function mini(extra: Record<string, unknown>, rules: Record<string, unknown> = {}, registry = createHookRegistry()): Content {
  const r = buildContent(
    [
      {
        file: 'mini',
        data: {
          units: [
            { id: 'hero', name: 'Hero', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['poke'] },
            { id: 'twin', name: 'Twin', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['poke'] },
            { id: 'caller', name: 'Caller', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['call'] },
            { id: 'pup', name: 'Pup', stats: { hp: 5, atk: 0, def: 0, mag: 0, res: 0, spd: 1 }, skills: ['poke'] },
          ],
          skills: [
            { id: 'poke', name: 'Poke', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
            { id: 'call', name: 'Call', cost: 0, target: 'self', effects: [{ kind: 'spawn', unit: 'pup' }] },
          ],
          battles: [
            { id: 'tie', allies: ['hero', 'twin'], foes: ['caller'], arena: 'yard', rules: { telegraphFrames: 0, spread: 0, ...rules } },
          ],
          ...extra,
        },
      },
    ],
    registry,
  );
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}

function kinds(events: BattleEvent[]): string[] {
  return events.map((e) => e.kind);
}

describe('battle flow', () => {
  it('opens at the first input point and shows the foe intent before it acts', () => {
    const r = openBattle(content, 'first-gate', 3);
    if (!r.ok) throw new Error('open failed');
    expect(kinds(r.value.events)).toEqual(['battleStart', 'roundStart', 'turnStart', 'intent']);
    const s = r.value.state;
    expect(s.phase).toBe('intent');
    expect(s.active).toBe('f0');
    expect(s.intent).toEqual({ actor: 'f0', skill: 'bite', targets: [expect.stringMatching(/^a[01]$/)] });
    expect(s.resumeAt).toBe(30);
    expect(s.queue).toEqual(['a1', 'a0', 'f1']); // spd 12, 10, 6
  });

  it('speed ties go to allies, then roster order', () => {
    const c = mini({});
    const r = openBattle(c, 'tie', 1);
    if (!r.ok) throw new Error('open failed');
    expect(r.value.state.active).toBe('a0');
    expect(r.value.state.queue).toEqual(['a1', 'f0']);
  });

  it('refuses bad commands without changing state', () => {
    const r = openBattle(content, 'first-gate', 3);
    if (!r.ok) throw new Error('open failed');
    const s = r.value.state;
    const cases: unknown[] = [
      { kind: 'choose', actor: 'a0', skill: 'slash', targets: ['f0'] }, // intent phase, not a command phase
      { kind: 'press', frame: 10 }, // no window open
      { kind: 'tick', frames: -1 },
      { kind: 'jump' },
      null,
    ];
    for (const c of cases) {
      const out = step(s, c as never, content);
      expect(out.state).toBe(s);
      expect(out.events).toHaveLength(1);
      expect(out.events[0].kind).toBe('refused');
    }
  });

  it('validates choose: turn owner, skill ownership, mp, targets', () => {
    const r = openBattle(content, 'first-gate', 3);
    if (!r.ok) throw new Error('open failed');
    let s = step(r.value.state, { kind: 'tick', frames: 200 }, content).state;
    expect(s.phase).toBe('command');
    expect(s.active).toBe('a1');
    const refuse = (c: Parameters<typeof step>[1]) => step(s, c, content).events[0];
    expect(refuse({ kind: 'choose', actor: 'a0', skill: 'slash', targets: ['f0'] })).toMatchObject({ kind: 'refused' });
    expect(refuse({ kind: 'choose', actor: 'a1', skill: 'slash', targets: ['f0'] })).toMatchObject({ kind: 'refused' });
    expect(refuse({ kind: 'choose', actor: 'a1', skill: 'firebolt', targets: ['a0'] })).toMatchObject({ kind: 'refused' });
    expect(refuse({ kind: 'choose', actor: 'a1', skill: 'firebolt', targets: [] })).toMatchObject({ kind: 'refused' });
    s = { ...s, units: s.units.map((u) => (u.uid === 'a1' ? { ...u, mp: 2 } : u)) };
    expect(refuse({ kind: 'choose', actor: 'a1', skill: 'firebolt', targets: ['f0'] })).toMatchObject({ kind: 'refused' });
    const ok = step(s, { kind: 'choose', actor: 'a1', skill: 'staff', targets: ['f0'] }, content);
    expect(kinds(ok.events).slice(0, 2)).toEqual(['actionStart', 'damage']);
  });

  it('a hook runs with the battle rng and its stun makes the foe lose its turn', () => {
    const files = structuredClone(sampleFiles()) as Record<string, any>;
    files['data/skills.json'].skills[6].effects[1].args = { chance: 100 };
    const r = loadContent(sampleManifest(), files, sampleRegistry());
    if (!r.ok) throw new Error('load failed');
    const c = r.value;
    const o = openBattle(c, 'first-gate', 3);
    if (!o.ok) throw new Error('open failed');
    const s = step(o.value.state, { kind: 'tick', frames: 200 }, c);
    expect(s.state.active).toBe('a1');
    const q = step(s.state, { kind: 'choose', actor: 'a1', skill: 'quake', targets: [] }, c);
    expect(q.draws.filter((d) => d.purpose === 'hook.tremor.stun')).toHaveLength(2);
    const stuns = q.events.filter((e) => e.kind === 'statusApplied' && e.status === 'stunned');
    expect(stuns).toHaveLength(2);
    // The knight acts next, then the golem (f1) loses its turn.
    const next = step(q.state, { kind: 'choose', actor: 'a0', skill: 'slash', targets: ['f1'] }, c);
    expect(next.events).toContainEqual({ kind: 'turnSkipped', actor: 'f1', reason: 'status' });
  });

  it('a hook that throws is reported, not crashed, and its draws are discarded', () => {
    const registry = createHookRegistry();
    registry.registerHook('boom', (ctx) => {
      ctx.draw('x');
      throw new Error('kaboom');
    });
    const c = mini({ skills: [
      { id: 'poke', name: 'Poke', cost: 0, target: 'enemy', effects: [{ kind: 'hook', id: 'boom' }] },
      { id: 'call', name: 'Call', cost: 0, target: 'self', effects: [{ kind: 'spawn', unit: 'pup' }] },
    ] }, {}, registry);
    const o = createBattle(c, 'tie', 1);
    if (!o.ok) throw new Error('open failed');
    const r = step(o.value, { kind: 'choose', actor: 'a0', skill: 'poke', targets: ['f0'] }, c);
    expect(r.events).toContainEqual({ kind: 'hookFailed', id: 'boom', message: 'kaboom' });
    expect(r.draws.some((d) => d.purpose.startsWith('hook.'))).toBe(false);
  });

  it('spawn respects the 3-foe cap', () => {
    const c = mini({});
    const o = createBattle(c, 'tie', 1);
    if (!o.ok) throw new Error('open failed');
    let s: BattleState = o.value;
    const all: BattleEvent[] = [];
    for (let i = 0; i < 6 && s.phase === 'command'; i++) {
      const r = step(s, { kind: 'choose', actor: s.active as string, skill: 'poke', targets: ['f0'] }, c);
      all.push(...r.events);
      s = r.state;
    }
    expect(all.filter((e) => e.kind === 'spawned').map((e) => (e as { unit: string }).unit)).toEqual(['s1', 's2']);
    expect(all.some((e) => e.kind === 'spawnRefused')).toBe(true);
    expect(s.units.filter((u) => u.side === 'foes' && u.hp > 0)).toHaveLength(3);
  });

  it('ends at maxRounds with winner none', () => {
    const c = mini({}, { maxRounds: 2 });
    const o = createBattle(c, 'tie', 1);
    if (!o.ok) throw new Error('open failed');
    let s = o.value;
    const all: BattleEvent[] = [];
    for (let i = 0; i < 50 && s.phase !== 'ended'; i++) {
      const r = step(s, { kind: 'choose', actor: s.active as string, skill: 'poke', targets: ['f0'] }, c);
      all.push(...r.events);
      s = r.state;
    }
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('none');
    // Round 1: a0, a1, f0 (spawns s1). Round 2: a0, a1, f0 (spawns s2), s1.
    expect(all.at(-1)).toEqual({ kind: 'battleEnd', winner: 'none', rounds: 2, turns: 7 });
    expect(step(s, { kind: 'tick', frames: 1 }, c).events[0]).toMatchObject({ kind: 'refused' });
  });

  it('skips the turn of an ally who can pay for no skill, so the battle still ends', () => {
    const c = mini(
      {
        units: [
          { id: 'hero', name: 'Hero', stats: { hp: 500, mp: 3, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['big'] },
          { id: 'caller', name: 'Caller', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 1 }, skills: ['poke'] },
        ],
        skills: [
          { id: 'poke', name: 'Poke', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
          { id: 'big', name: 'Big', cost: 3, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] },
        ],
        battles: [{ id: 'tie', allies: ['hero'], foes: ['caller'], arena: 'yard', rules: { telegraphFrames: 0, spread: 0, maxRounds: 3 } }],
      },
    );
    const o = createBattle(c, 'tie', 1);
    if (!o.ok) throw new Error('open failed');
    const r = step(o.value, { kind: 'choose', actor: 'a0', skill: 'big', targets: ['f0'] }, c);
    expect(r.events.filter((e) => e.kind === 'turnSkipped')).toEqual([
      { kind: 'turnSkipped', actor: 'a0', reason: 'no-usable-skill' },
      { kind: 'turnSkipped', actor: 'a0', reason: 'no-usable-skill' },
    ]);
    expect(r.state).toMatchObject({ phase: 'ended', winner: 'none', round: 3 });
  });

  it('a shorter status over a longer one reports the time that is left', () => {
    const c = mini({
      statuses: [{ id: 'burn', name: 'Burn' }],
      units: [
        { id: 'hero', name: 'Hero', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 5 }, skills: ['long', 'short'] },
        { id: 'caller', name: 'Caller', stats: { hp: 500, atk: 1, def: 0, mag: 0, res: 0, spd: 1 }, skills: ['long'] },
      ],
      skills: [
        { id: 'long', name: 'Long', cost: 0, target: 'enemy', effects: [{ kind: 'status', id: 'burn', turns: 9 }] },
        { id: 'short', name: 'Short', cost: 0, target: 'enemy', effects: [{ kind: 'status', id: 'burn', turns: 1 }] },
      ],
      battles: [{ id: 'tie', allies: ['hero', 'hero'], foes: ['caller'], arena: 'yard', rules: { telegraphFrames: 0, spread: 0 } }],
    });
    const o = createBattle(c, 'tie', 1);
    if (!o.ok) throw new Error('open failed');
    const first = step(o.value, { kind: 'choose', actor: 'a0', skill: 'long', targets: ['f0'] }, c);
    const second = step(first.state, { kind: 'choose', actor: 'a1', skill: 'short', targets: ['f0'] }, c);
    expect(second.events.find((e) => e.kind === 'statusApplied')).toMatchObject({ target: 'f0', turns: 9 });
  });

  it('createBattle refuses an unknown battle or a bad seed', () => {
    expect(createBattle(content, 'nope', 1).ok).toBe(false);
    expect(createBattle(content, 'first-gate', -1).ok).toBe(false);
    expect(createBattle(content, 'first-gate', 1.5).ok).toBe(false);
  });
});
