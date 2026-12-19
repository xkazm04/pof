import { describe, expect, it } from 'vitest';
import { createMemoryLedger, type ByteClass, type Bytes, type Reservation } from '../src/index.ts';

const CLASSES: ByteClass[] = ['compressed', 'scratch', 'decoded', 'gpu', 'cpuRetained'];
const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);
const ledger = (ceilingBytes = 1000, headroomBytes = 200) => createMemoryLedger({ ceilingBytes, headroomBytes });

/** mulberry32: a small seeded generator, so the random scripts replay exactly. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the memory ledger', () => {
  it('reserve before anything is held counts the full peak', () => {
    const l = ledger();
    const r = l.reserve('a', 300);
    expect(r?.key).toBe('a');
    expect(l.total()).toBe(300);
    expect(sum(l.held())).toBe(0);
    expect(l.live()).toEqual([{ key: 'a', reserved: 300, held: {}, settled: false }]);
  });

  it('settle lowers the reservation to the steady sum and never raises it', () => {
    const l = ledger();
    const r = l.reserve('a', 300)!;
    r.hold({ compressed: 100, decoded: 150 });
    r.settle({ gpu: 120 });
    expect(l.total()).toBe(120);
    expect(l.held()).toEqual({ compressed: 0, scratch: 0, decoded: 0, gpu: 120, cpuRetained: 0 });
    expect(l.live()[0]).toEqual({ key: 'a', reserved: 120, held: { gpu: 120 }, settled: true });
    const b = l.reserve('b', 100)!;
    expect(() => b.settle({ gpu: 101 })).toThrow(RangeError);
    expect(l.total()).toBe(220);
    expect(() => r.settle({ gpu: 50 })).toThrow(/settled/);
  });

  it('a reservation past the ceiling minus headroom is refused and counted, and nothing else changes', () => {
    const l = ledger();
    l.reserve('a', 500)!.hold({ compressed: 200 });
    expect(l.reserve('b', 300)).toBeDefined();
    const before = { total: l.total(), held: l.held(), live: l.live(), peak: l.peak() };
    expect(l.reserve('c', 1)).toBeUndefined();
    expect(l.counters().refusedAtCeiling).toBe(1);
    expect({ total: l.total(), held: l.held(), live: l.live(), peak: l.peak() }).toEqual(before);
    expect(l.counters()).toEqual({ firstAdmissionBytes: 0, repeatedAdmissionBytes: 0, wastedBytes: 0, recoveryBytes: 0, refusedAtCeiling: 1 });
    // The refused key was never taken.
    expect(l.reserve('c', 0)).toBeDefined();
  });

  it('a replacement may use the headroom, and the old reservation still counts until released', () => {
    const l = ledger();
    const old = l.reserve('t@3#1', 500)!;
    old.settle({ gpu: 500 });
    expect(l.reserve('plain', 450)).toBeUndefined();
    const next = l.reserve('t@2#2', 450, { replaces: 't@3#1', steadyBytes: 450 });
    expect(next).toBeDefined();
    expect(l.total()).toBe(950);
    next!.settle({ gpu: 450 });
    expect(l.total()).toBe(950);
    old.release('retired');
    expect(l.total()).toBe(450);
  });

  it('replaces only opens the headroom for a live, settled reservation', () => {
    const l = ledger();
    l.reserve('unsettled', 500);
    expect(l.reserve('x', 450, { replaces: 'unsettled', steadyBytes: 0 })).toBeUndefined();
    expect(l.reserve('y', 450, { replaces: 'nobody', steadyBytes: 0 })).toBeUndefined();
    expect(l.counters().refusedAtCeiling).toBe(2);
    // Under the soft limit a replacement of nothing is a plain reservation.
    expect(l.reserve('z', 300, { replaces: 'nobody', steadyBytes: 300 })).toBeDefined();
  });

  it('a growing replacement may not eat the headroom for good (the reviewer\'s sequence)', () => {
    const l = ledger();
    l.reserve('other', 700)!.settle({ gpu: 700 });
    l.reserve('old', 100)!.settle({ gpu: 100 });
    // The swap fits under the ceiling (1000), but afterwards 900 would sit above the soft limit of 800.
    expect(l.reserve('new', 200, { replaces: 'old', steadyBytes: 200 })).toBeUndefined();
    expect(l.counters().refusedAtCeiling).toBe(1);
    expect(l.total()).toBe(800);
  });

  it('a replacement that leaves the soft limit intact is admitted, and a later replacement still proceeds', () => {
    const l = ledger();
    const other = l.reserve('other', 600)!;
    other.settle({ gpu: 600 });
    const old = l.reserve('old', 100)!;
    old.settle({ gpu: 100 });
    const next = l.reserve('new', 200, { replaces: 'old', steadyBytes: 200 })!;
    expect(next).toBeDefined();
    old.release('retired');
    next.settle({ gpu: 200 });
    expect(l.total()).toBe(800);
    // The headroom is still free: a plain reservation is refused, a replacement proceeds.
    expect(l.reserve('plain', 150)).toBeUndefined();
    expect(l.reserve('newer', 150, { replaces: 'new', steadyBytes: 150 })).toBeDefined();
    expect(l.total()).toBe(950);
  });

  it('a replacement must say what it settles at, and settle keeps that promise', () => {
    const l = ledger();
    l.reserve('old', 100)!.settle({ gpu: 100 });
    expect(() => l.reserve('a', 200, { replaces: 'old' })).toThrow(RangeError);
    expect(() => l.reserve('a', 200, { replaces: 'old', steadyBytes: 201 })).toThrow(RangeError);
    expect(() => l.reserve('a', 200, { replaces: 'old', steadyBytes: -1 })).toThrow(RangeError);
    expect(() => l.reserve('a', 200, { replaces: 'old', steadyBytes: 1.5 })).toThrow(RangeError);
    const r = l.reserve('a', 200, { replaces: 'old', steadyBytes: 120 })!;
    r.hold({ decoded: 200 });
    expect(() => r.settle({ gpu: 121 })).toThrow(RangeError);
    r.settle({ gpu: 120 });
    expect(l.total()).toBe(220);
    // Without replaces, steadyBytes is ignored.
    l.reserve('p', 50, { steadyBytes: 1 })!.settle({ gpu: 50 });
    expect(l.counters().refusedAtCeiling).toBe(0);
  });

  it('two replacements in flight at once cannot together exceed the ceiling', () => {
    const l = ledger();
    l.reserve('a', 300)!.settle({ gpu: 300 });
    l.reserve('b', 300)!.settle({ gpu: 300 });
    expect(l.reserve('a2', 300, { replaces: 'a', steadyBytes: 300 })).toBeDefined();
    expect(l.total()).toBe(900);
    expect(l.reserve('b2', 300, { replaces: 'b', steadyBytes: 300 })).toBeUndefined();
    expect(l.reserve('b2', 100, { replaces: 'b', steadyBytes: 100 })).toBeDefined();
    expect(l.total()).toBe(1000);
    expect(l.peak()).toBe(1000);
  });

  it('the same key twice throws, while the first is live', () => {
    const l = ledger();
    const a = l.reserve('a', 10)!;
    expect(() => l.reserve('a', 10)).toThrow(RangeError);
    a.release('retired');
    expect(l.reserve('a', 10)).toBeDefined();
  });

  it('hold above the reservation throws and keeps the last hold', () => {
    const l = ledger();
    const r = l.reserve('a', 100)!;
    r.hold({ compressed: 60 });
    expect(() => r.hold({ compressed: 60, decoded: 41 })).toThrow(RangeError);
    expect(l.held().compressed).toBe(60);
    expect(sum(l.held())).toBe(60);
  });

  it('moving bytes between classes changes held() and not total(): bytes handed from the decode worker to the executor count once', () => {
    const l = ledger();
    const r = l.reserve('a', 400)!;
    r.hold({ compressed: 100 });
    r.hold({ compressed: 100, scratch: 50, decoded: 200 });
    expect(l.total()).toBe(400);
    expect(sum(l.held())).toBe(350);
    // The decoded bytes are handed to the executor, which uploads them: they move class, they do not add.
    r.hold({ gpu: 200 });
    expect(l.total()).toBe(400);
    expect(l.held()).toEqual({ compressed: 0, scratch: 0, decoded: 0, gpu: 200, cpuRetained: 0 });
  });

  it('admission counters: first, repeated, a finer level admitting only the difference, recovery separate', () => {
    const l = ledger(10_000, 0);
    const a = l.reserve('s@3#1', 100, { admission: 's' })!;
    a.settle({ gpu: 100 });
    expect(l.counters()).toMatchObject({ firstAdmissionBytes: 100, repeatedAdmissionBytes: 0 });
    a.release('retired');
    // The same content again: repeated.
    l.reserve('s@3#2', 100, { admission: 's' })!.settle({ gpu: 100 });
    expect(l.counters()).toMatchObject({ firstAdmissionBytes: 100, repeatedAdmissionBytes: 100 });
    // A finer level of the same content: only the bytes above what was admitted are first.
    l.reserve('s@2#3', 400, { admission: 's', replaces: 's@3#2', steadyBytes: 400 })!.settle({ gpu: 400 });
    expect(l.counters()).toMatchObject({ firstAdmissionBytes: 400, repeatedAdmissionBytes: 200 });
    // A coarser level after the finer one: all repeated.
    l.reserve('s@4#4', 50, { admission: 's' })!.settle({ gpu: 50 });
    expect(l.counters()).toMatchObject({ firstAdmissionBytes: 400, repeatedAdmissionBytes: 250 });
    // A recovery re-upload counts only in recoveryBytes.
    l.reserve('s@2#5', 400, { admission: 's', recovery: true })!.settle({ gpu: 400 });
    expect(l.counters()).toMatchObject({ firstAdmissionBytes: 400, repeatedAdmissionBytes: 250, recoveryBytes: 400 });
    // Other content is first; a reservation without admission counts nowhere.
    l.reserve('t@0#1', 30, { admission: 't' })!.settle({ gpu: 30 });
    l.reserve('anon', 70)!.settle({ gpu: 70 });
    expect(l.counters()).toEqual({ firstAdmissionBytes: 430, repeatedAdmissionBytes: 250, wastedBytes: 0, recoveryBytes: 400, refusedAtCeiling: 0 });
  });

  it('wasted bytes on cancel and on failure before settle, none on lost or retired, none after settle', () => {
    const l = ledger();
    const c = l.reserve('c', 100)!;
    c.hold({ compressed: 40, scratch: 10 });
    c.release('cancelled');
    expect(l.counters().wastedBytes).toBe(50);
    const f = l.reserve('f', 100)!;
    f.hold({ decoded: 30 });
    f.release('failed');
    expect(l.counters().wastedBytes).toBe(80);
    const lost = l.reserve('lost', 100)!;
    lost.hold({ gpu: 90 });
    lost.release('lost');
    const retired = l.reserve('retired', 100)!;
    retired.hold({ gpu: 90 });
    retired.release('retired');
    const settled = l.reserve('settled', 100)!;
    settled.settle({ gpu: 90 });
    settled.release('cancelled');
    expect(l.counters().wastedBytes).toBe(80);
    expect(l.total()).toBe(0);
  });

  it('release twice: the second does nothing', () => {
    const l = ledger();
    const r = l.reserve('a', 100)!;
    r.hold({ compressed: 30 });
    l.reserve('b', 50);
    r.release('cancelled');
    r.release('cancelled');
    r.release('failed');
    expect(l.total()).toBe(50);
    expect(l.counters().wastedBytes).toBe(30);
  });

  it('every method of a released reservation but release throws', () => {
    const l = ledger();
    const r = l.reserve('a', 100)!;
    r.release('retired');
    expect(() => r.hold({ gpu: 1 })).toThrow(/released/);
    expect(() => r.settle({ gpu: 1 })).toThrow(/released/);
    expect(() => r.release('retired')).not.toThrow();
  });

  it('non-integer, negative and unknown-class inputs throw', () => {
    const l = ledger();
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) expect(() => l.reserve('x', bad)).toThrow(RangeError);
    const r = l.reserve('a', 100)!;
    const badBytes: unknown[] = [{ gpu: -1 }, { gpu: 0.5 }, { gpu: Number.NaN }, { vram: 1 }, { gpu: '1' }];
    for (const b of badBytes) {
      expect(() => r.hold(b as Bytes)).toThrow(RangeError);
      expect(() => r.settle(b as Bytes)).toThrow(RangeError);
    }
    expect(() => r.release('evicted' as 'lost')).toThrow(RangeError);
    expect(() => createMemoryLedger({ ceilingBytes: 100, headroomBytes: 101 })).toThrow(RangeError);
    expect(() => createMemoryLedger({ ceilingBytes: -1, headroomBytes: 0 })).toThrow(RangeError);
    expect(l.total()).toBe(100);
    expect(l.counters().refusedAtCeiling).toBe(0);
  });

  it('peak() is the largest total ever seen', () => {
    const l = ledger();
    const a = l.reserve('a', 300)!;
    const b = l.reserve('b', 400)!;
    expect(l.peak()).toBe(700);
    a.settle({ gpu: 100 });
    b.release('cancelled');
    expect(l.total()).toBe(100);
    expect(l.peak()).toBe(700);
    l.reserve('c', 700);
    expect(l.peak()).toBe(800);
  });

  it('two ledgers share nothing', () => {
    const a = ledger();
    const b = ledger();
    a.reserve('k', 100);
    expect(b.total()).toBe(0);
    expect(b.reserve('k', 100)).toBeDefined();
  });

  it('a seeded script of 2,000 random legal operations keeps the books balanced', () => {
    const rand = mulberry32(0x5eed);
    const int = (n: number): number => Math.floor(rand() * n);
    const l = createMemoryLedger({ ceilingBytes: 50_000, headroomBytes: 5_000 });
    const CEILING = 50_000;
    const SOFT = 45_000;
    const open: { r: Reservation; reserved: number; settled: boolean; promised?: number }[] = [];
    const kinds = { plain: 0, plainRefused: 0, replacement: 0, replacementByHeadroom: 0, replacementRefused: 0, hold: 0, settle: 0, retired: 0, cancelled: 0, failed: 0, lost: 0 };
    let n = 0;
    const split = (total: number): Bytes => {
      const out: Bytes = {};
      let left = total;
      for (const c of CLASSES) {
        const v = int(left + 1);
        if (v > 0) out[c] = v;
        left -= v;
      }
      return out;
    };
    for (let step = 0; step < 2000; step++) {
      const op = int(10);
      if (op < 3 || open.length === 0) {
        const settled = open.filter((x) => x.settled);
        const old = settled.length > 0 && rand() < 0.4 ? settled[int(settled.length)] : undefined;
        const peak = int(8_000);
        const before = l.total();
        if (old) {
          const steadyBytes = int(peak + 1);
          // The oracle for R16: the swap fits under the ceiling and what remains fits under the soft limit.
          const expected = before + peak <= CEILING && before - old.reserved + steadyBytes <= SOFT;
          const r = l.reserve(`k${n++}`, peak, { admission: `s${int(20)}`, replaces: old.r.key, steadyBytes });
          expect(r !== undefined).toBe(expected);
          if (r) {
            open.push({ r, reserved: peak, settled: false, promised: steadyBytes });
            kinds.replacement++;
            if (before + peak > SOFT) kinds.replacementByHeadroom++;
          } else kinds.replacementRefused++;
        } else {
          const r = l.reserve(`k${n++}`, peak, { admission: `s${int(20)}`, ...(rand() < 0.1 ? { recovery: true } : {}) });
          expect(r !== undefined).toBe(before + peak <= SOFT);
          if (r) {
            open.push({ r, reserved: peak, settled: false });
            kinds.plain++;
          } else kinds.plainRefused++;
        }
      } else {
        const i = int(open.length);
        const x = open[i];
        if (op < 6) {
          x.r.hold(split(x.reserved));
          kinds.hold++;
        } else if (op < 8 && !x.settled) {
          const steady = split(int((x.promised ?? x.reserved) + 1));
          x.r.settle(steady);
          x.settled = true;
          x.reserved = sum(steady as Record<string, number>);
          kinds.settle++;
        } else {
          const why = (['retired', 'cancelled', 'failed', 'lost'] as const)[int(4)];
          x.r.release(why);
          open.splice(i, 1);
          kinds[why]++;
        }
      }
      const live = l.live();
      expect(l.total()).toBe(live.reduce((a, x) => a + x.reserved, 0));
      expect(sum(l.held())).toBeLessThanOrEqual(l.total());
      expect(l.total()).toBeGreaterThanOrEqual(0);
      expect(l.total()).toBeLessThanOrEqual(CEILING);
      expect(l.peak()).toBeGreaterThanOrEqual(l.total());
      for (const v of Object.values(l.held())) expect(v).toBeGreaterThanOrEqual(0);
      for (const x of live) expect(sum(x.held as Record<string, number>)).toBeLessThanOrEqual(x.reserved);
      for (const v of Object.values(l.counters())) expect(v).toBeGreaterThanOrEqual(0);
    }
    for (const [k, v] of Object.entries(kinds)) expect(v, k).toBeGreaterThan(0);
    expect(l.counters().refusedAtCeiling).toBe(kinds.plainRefused + kinds.replacementRefused);
    for (const x of open) x.r.release('retired');
    expect(l.total()).toBe(0);
    expect(l.live()).toEqual([]);
    expect(sum(l.held())).toBe(0);
  });
});
