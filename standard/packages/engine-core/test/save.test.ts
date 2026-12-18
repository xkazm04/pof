import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  createRng,
  deriveSeed,
  fromSavePayload,
  hashState,
  makeBot,
  makeSave,
  migrate,
  openBattle,
  openSave,
  step,
  toSavePayload,
  verifySave,
  type BattleState,
} from '../src/index.ts';
import { sampleContent } from './fixtures/load.ts';

const content = sampleContent();

function play(state: BattleState, seed: number, from: number, to: number): BattleState {
  const bot = makeBot('skilled');
  let rng = createRng(deriveSeed(seed, from));
  for (let i = from; i < to && state.phase !== 'ended'; i++) {
    const m = bot(state, content, rng);
    if (m === undefined) break;
    rng = m.rng;
    state = step(state, m.command, content).state;
  }
  return state;
}

describe('battle payload', () => {
  it('round-trips mid-battle and resumes to the same result', () => {
    const o = openBattle(content, 'first-gate', 21);
    if (!o.ok) throw new Error('open failed');
    const mid = play(o.value.state, 21, 0, 9);
    expect(mid.phase).not.toBe('ended');
    const payload = JSON.parse(JSON.stringify(toSavePayload(mid)));
    const back = fromSavePayload(payload, content);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(hashState(back.value)).toBe(hashState(mid));
    expect(hashState(play(back.value, 21, 9, 400))).toBe(hashState(play(mid, 21, 9, 400)));
  });

  it('refuses a newer v, a broken state, and state the content cannot resume', () => {
    const o = openBattle(content, 'first-gate', 1);
    if (!o.ok) throw new Error('open failed');
    const p = toSavePayload(o.value.state);
    const newer = fromSavePayload({ ...p, v: 2 }, content);
    expect(newer.ok ? [] : newer.issues).toEqual([expect.objectContaining({ path: 'v', code: 'newer' })]);
    expect(newer.ok ? '' : newer.issues[0].message).toContain('newer version');
    const broken = fromSavePayload({ ...p, state: { ...p.state, frame: -1 } }, content);
    expect(broken.ok ? [] : broken.issues).toEqual([expect.objectContaining({ path: 'state.frame' })]);
    const alien = structuredClone(p);
    alien.state.units[0].def = 'dragon';
    const a = fromSavePayload(alien, content);
    expect(a.ok ? [] : a.issues).toEqual([expect.objectContaining({ path: 'state.units.0.def', code: 'unknown-ref' })]);
  });
});

const base = {
  v: 1,
  gameId: 'sample-gate',
  gameRev: '0.1.0',
  slot: 'manual-1',
  at: '2026-12-18T10:00:00Z',
  playMs: 1234,
};

describe('pof.save/1 envelope', () => {
  it('makeSave hashes the canonical payload; verifySave accepts it', () => {
    const payload = { z: 1, a: { y: [1, 2], b: 'x' } };
    const made = makeSave({ ...base, payload });
    if (!made.ok) throw new Error(JSON.stringify(made.issues));
    expect(made.value.format).toBe('pof.save/1');
    expect(made.value.hash).toBe(createHash('sha256').update(canonicalJson(payload)).digest('hex'));
    expect(verifySave(JSON.parse(JSON.stringify(made.value))).ok).toBe(true);
  });

  it('verifySave detects a changed payload', () => {
    const made = makeSave({ ...base, payload: { gold: 10 } });
    if (!made.ok) throw new Error('make failed');
    const edited = { ...made.value, payload: { gold: 9999 } };
    const r = verifySave(edited);
    expect(r.ok ? [] : r.issues).toEqual([expect.objectContaining({ path: 'hash', code: 'hash-mismatch' })]);
  });

  it('makeSave refuses a bad envelope or a non-JSON payload', () => {
    expect(makeSave({ ...base, slot: 'slot-1', payload: {} }).ok).toBe(false);
    expect(makeSave({ ...base, payload: { x: Number.POSITIVE_INFINITY } }).ok).toBe(false);
  });

  it('openSave refuses a newer v and migrates an older one', () => {
    const made = makeSave({ ...base, v: 1, payload: { hp: 3 } });
    if (!made.ok) throw new Error('make failed');
    const chain = { 1: (p: unknown) => ({ ...(p as object), mp: 0 }), 2: (p: unknown) => ({ ...(p as object), xp: 0 }) };
    const up = openSave(made.value, { v: 3, chain });
    expect(up.ok && up.value).toMatchObject({ payload: { hp: 3, mp: 0, xp: 0 }, migratedFrom: 1 });
    const v5 = makeSave({ ...base, v: 5, payload: {} });
    if (!v5.ok) throw new Error('make failed');
    const refused = openSave(v5.value, { v: 3, chain });
    expect(refused.ok ? [] : refused.issues).toEqual([expect.objectContaining({ code: 'newer' })]);
  });
});

describe('migrate', () => {
  it('runs the chain, refuses newer, missing steps and throwing steps (never throws)', () => {
    const chain = { 1: (p: unknown) => ({ ...(p as object), two: true }), 2: () => { throw new Error('bad data'); } };
    expect(migrate({}, 1, 2, chain)).toEqual({ ok: true, value: { two: true } });
    expect(migrate({}, 2, 2, chain)).toEqual({ ok: true, value: {} });
    const newer = migrate({}, 4, 2, chain);
    expect(newer.ok ? [] : newer.issues).toEqual([expect.objectContaining({ code: 'newer' })]);
    const missing = migrate({}, 1, 5, { 1: (p: unknown) => p });
    expect(missing.ok ? [] : missing.issues).toEqual([expect.objectContaining({ code: 'no-migration' })]);
    const threw = migrate({}, 1, 3, chain);
    expect(threw.ok ? [] : threw.issues).toEqual([expect.objectContaining({ code: 'migration-failed' })]);
  });
});
