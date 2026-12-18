import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  advanceStepper,
  canonicalJson,
  createRng,
  createStepper,
  draw,
  drawInt,
  FRAME_MS,
  frameToMs,
  hashJson,
  msToFrame,
  sha256Hex,
  tryCanonicalJson,
  valueAt,
  type DrawRecord,
} from '../src/index.ts';

/** Reference mulberry32 (the classic closure form). */
function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('seeded rng', () => {
  it('state {seed, n} reproduces the mulberry32 sequence', () => {
    for (const seed of [0, 1, 42, 0xdeadbeef]) {
      const ref = mulberry32(seed);
      let st = createRng(seed);
      for (let i = 0; i < 50; i++) {
        const [v, next] = draw(st, 'test');
        expect(v).toBe(ref());
        st = next;
      }
      expect(st).toEqual({ seed: seed >>> 0, n: 50 });
    }
  });

  it('draw is pure and logs { n, purpose }', () => {
    const st = createRng(5);
    const log: DrawRecord[] = [];
    const [a, s1] = draw(st, 'damage.spread', log);
    const [b] = draw(st, 'again');
    expect(a).toBe(b);
    expect(st).toEqual({ seed: 5, n: 0 });
    drawInt(s1, 'intent.target', 0, 2, log);
    expect(log).toEqual([
      { n: 0, purpose: 'damage.spread' },
      { n: 1, purpose: 'intent.target' },
    ]);
    expect(valueAt(5, 0)).toBe(a);
  });

  it('drawInt stays in range and survives JSON', () => {
    let st = createRng(77);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const [v, next] = drawInt(JSON.parse(JSON.stringify(st)), 'x', 1, 6);
      seen.add(v);
      st = next;
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('fixed-step clock', () => {
  it('ms -> frame at 60 Hz, exact on frame boundaries', () => {
    expect(msToFrame(0)).toBe(0);
    expect(msToFrame(16.66)).toBe(0);
    expect(msToFrame(FRAME_MS)).toBe(1);
    expect(msToFrame(frameToMs(59))).toBe(59);
    expect(msToFrame(1000)).toBe(60);
    expect(msToFrame(999.99)).toBe(59);
    for (let f = 0; f < 5000; f++) expect(msToFrame(frameToMs(f))).toBe(f);
  });

  it('the stepper carries remainders and drops a long stall', () => {
    let st = createStepper();
    let frames = 0;
    for (let i = 0; i < 60; i++) {
      const r = advanceStepper(st, 1000 / 60);
      st = r.stepper;
      frames += r.frames;
    }
    expect(frames).toBe(60);
    expect(st.frame).toBe(60);
    const r = advanceStepper(createStepper(), 10, 8);
    expect(r.frames).toBe(0);
    expect(r.stepper.carryMs).toBeCloseTo(10);
    const stall = advanceStepper(createStepper(), 5000, 8);
    expect(stall.frames).toBe(8);
    expect(stall.droppedMs).toBeGreaterThan(4800);
    expect(stall.stepper.carryMs).toBe(0);
  });
});

describe('hashing', () => {
  it('sha256 matches known vectors and node:crypto', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const s of ['a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'Žluťoučký kůň 🐎 é', '\ud800x']) {
      const want = createHash('sha256').update(s, 'utf8').digest('hex');
      expect(sha256Hex(s)).toBe(want);
    }
  });

  it('canonical JSON sorts keys, drops undefined members, refuses non-JSON', () => {
    expect(canonicalJson({ b: 1, a: [3, { d: true, c: null }], u: undefined })).toBe('{"a":[3,{"c":null,"d":true}],"b":1}');
    expect(hashJson({ x: 1, y: 2 })).toBe(hashJson({ y: 2, x: 1 }));
    expect(tryCanonicalJson({ n: Number.NaN }).ok).toBe(false);
    expect(tryCanonicalJson({ f: () => 1 }).ok).toBe(false);
  });
});
