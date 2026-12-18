import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createRng,
  deriveSeed,
  hashState,
  makeBot,
  openBattle,
  replay,
  step,
  type BattleState,
  type Command,
} from '../src/index.ts';
import { sampleContent } from './fixtures/load.ts';

const content = sampleContent();
const SRC = fileURLToPath(new URL('../src', import.meta.url));

/** Ambient time, randomness and timers the core must never touch. */
const FORBIDDEN: { name: string; re: RegExp }[] = [
  { name: 'Math.random', re: /\bMath\s*\.\s*random\b/ },
  { name: 'Date', re: /\bDate\b/ },
  { name: 'performance.now', re: /\bperformance\s*\.\s*now\b/ },
  { name: 'setTimeout', re: /\bsetTimeout\b/ },
  { name: 'setInterval', re: /\bsetInterval\b/ },
  { name: 'requestAnimationFrame', re: /\brequestAnimationFrame\b/ },
  { name: 'crypto', re: /\bcrypto\s*\./ },
  { name: 'process', re: /\bprocess\s*\./ },
  { name: 'globalThis', re: /\bglobalThis\b/ },
  // `window.x` as a global (a member `.window.x` or prose "the window." does not count).
  { name: 'window', re: /(?<![.\w])window\.\w/ },
];

export function canaryHits(source: string): string[] {
  return FORBIDDEN.filter((f) => f.re.test(source)).map((f) => f.name);
}

function record(seed: number, botName: 'skilled' | 'random', assist = false): { commands: Command[]; final: BattleState } {
  const opened = openBattle(content, 'first-gate', seed, { assist });
  if (!opened.ok) throw new Error('open failed');
  let state = opened.value.state;
  let rng = createRng(deriveSeed(seed, 0xb07));
  const bot = makeBot(botName);
  const commands: Command[] = [];
  for (let i = 0; i < 5000 && state.phase !== 'ended'; i++) {
    const move = bot(state, content, rng);
    if (move === undefined) break;
    rng = move.rng;
    commands.push(move.command);
    state = step(state, move.command, content).state;
  }
  return { commands, final: state };
}

describe('determinism canary', () => {
  it('src/ never names Math.random, Date, performance.now, timers or ambient globals', () => {
    const hits: string[] = [];
    for (const f of readdirSync(SRC)) {
      const found = canaryHits(readFileSync(join(SRC, f), 'utf8'));
      if (found.length > 0) hits.push(`${f}: ${found.join(', ')}`);
    }
    expect(hits).toEqual([]);
  });

  it('the canary fires on each forbidden name (self-test)', () => {
    expect(canaryHits('const x = Math.random();')).toEqual(['Math.random']);
    expect(canaryHits('const t = Date.now();')).toEqual(['Date']);
    expect(canaryHits('new Date()')).toEqual(['Date']);
    expect(canaryHits('performance.now()')).toEqual(['performance.now']);
    expect(canaryHits('setTimeout(f, 1)')).toEqual(['setTimeout']);
    expect(canaryHits('setInterval(f, 1)')).toEqual(['setInterval']);
    expect(canaryHits('requestAnimationFrame(f)')).toEqual(['requestAnimationFrame']);
    expect(canaryHits('crypto.getRandomValues(a)')).toEqual(['crypto']);
    expect(canaryHits('window.innerWidth')).toEqual(['window']);
    expect(canaryHits('globalThis.foo')).toEqual(['globalThis']);
    expect(canaryHits('skill.timing.window.clean; // opens a window.')).toEqual([]);
    expect(canaryHits('const updated = 1; // an update')).toEqual([]);
  });
});

describe('replay determinism', () => {
  const seeds = [1, 7, 42, 2026, 0xffffffff];

  it('same seed + same commands -> identical hash, twice', () => {
    for (const seed of seeds) {
      const { commands, final } = record(seed, 'skilled');
      const a = replay(content, 'first-gate', seed, commands);
      const b = replay(content, 'first-gate', seed, commands);
      expect(a.ok && b.ok).toBe(true);
      if (!a.ok || !b.ok) return;
      expect(a.value.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(a.value.hash).toBe(b.value.hash);
      expect(a.value.hash).toBe(hashState(final));
      expect(a.value.state.phase).toBe('ended');
      expect(a.value.draws).toEqual(b.value.draws);
      expect(a.value.events).toEqual(b.value.events);
    }
  });

  it('a JSON round-trip of every intermediate state changes nothing', () => {
    for (const seed of seeds) {
      for (const botName of ['skilled', 'random'] as const) {
        const { commands } = record(seed, botName);
        const direct = replay(content, 'first-gate', seed, commands);
        const opened = openBattle(content, 'first-gate', seed);
        if (!direct.ok || !opened.ok) throw new Error('replay failed');
        let state = JSON.parse(JSON.stringify(opened.value.state)) as BattleState;
        for (const c of commands) {
          state = JSON.parse(JSON.stringify(step(state, c, content).state)) as BattleState;
        }
        expect(hashState(state)).toBe(direct.value.hash);
      }
    }
  });

  it('different seeds diverge', () => {
    const a = record(1, 'skilled');
    const b = record(2, 'skilled');
    expect(hashState(a.final)).not.toBe(hashState(b.final));
  });

  it('step never mutates its input state', () => {
    const opened = openBattle(content, 'first-gate', 9);
    if (!opened.ok) throw new Error('open failed');
    let state = opened.value.state;
    const bot = makeBot('random');
    let rng = createRng(3);
    for (let i = 0; i < 200 && state.phase !== 'ended'; i++) {
      const before = JSON.stringify(state);
      const move = bot(state, content, rng);
      if (move === undefined) break;
      rng = move.rng;
      const next = step(state, move.command, content).state;
      expect(JSON.stringify(state)).toBe(before);
      state = next;
    }
  });

  it('tick(a) then tick(b) equals tick(a + b)', () => {
    const opened = openBattle(content, 'first-gate', 11);
    if (!opened.ok) throw new Error('open failed');
    // Reach a foe intent or timing window by choosing for allies until time-driven.
    let s = opened.value.state;
    const bot = makeBot('greedy');
    let rng = createRng(1);
    while (s.phase === 'command') {
      const m = bot(s, content, rng);
      if (m === undefined) break;
      rng = m.rng;
      s = step(s, m.command, content).state;
    }
    expect(['intent', 'timing']).toContain(s.phase);
    const whole = step(s, { kind: 'tick', frames: 200 }, content).state;
    let parts = s;
    for (const f of [1, 29, 3, 67, 100]) parts = step(parts, { kind: 'tick', frames: f }, content).state;
    expect(hashState(parts)).toBe(hashState(whole));
  });
});
