import { describe, expect, it } from 'vitest';
import { createResidency, type Generation, type Residency, type ResidencyState, type Want } from '../src/index.ts';

/** mulberry32: a small seeded generator, so the random script replays exactly. */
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

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const PATH: ResidencyState[] = ['requested', 'reserved', 'fetching', 'decoding', 'staged', 'uploaded', 'usable'];
const wants = (...e: [string, number, number?][]): Map<string, Want> => new Map(e.map(([s, baseLevel, priority = 0]) => [s, { baseLevel, priority }]));

function setup(): { r: Residency; device: { n: number } } {
  const device = { n: 1 };
  return { r: createResidency({ deviceGeneration: () => device.n }), device };
}
/** Walks a requested generation to usable. */
function toUsable(r: Residency, g: Generation, tick = 0): void {
  for (const to of PATH.slice(PATH.indexOf(g.state) + 1)) expect(r.advance(g.key, g.generation, to, tick)).toBe(true);
}
const only = (r: Residency, sha: string): Generation => {
  const gs = r.generationsOf(sha);
  expect(gs).toHaveLength(1);
  return gs[0];
};

describe('residency', () => {
  it('a newly wanted sha256 gets a requested generation keyed sha256@level#generation', () => {
    const { r } = setup();
    expect(r.want(wants([A, 3, 5]), 7)).toEqual({ added: [A], dropped: [] });
    expect(r.generationOf(A)).toEqual({ key: `${A}@3#1`, sha256: A, baseLevel: 3, state: 'requested', generation: 1, worldRevision: 7, deviceGeneration: 1, priority: 5 });
    expect(r.usable(A)).toBe(false);
  });

  it('want returns newly wanted and no longer wanted sha256s and starts nothing', () => {
    const { r } = setup();
    r.want(wants([A, 1], [B, 1]), 1);
    expect(r.want(wants([B, 1], [C, 1]), 2)).toEqual({ added: [C], dropped: [A] });
    expect(r.all().every((g) => g.state === 'requested')).toBe(true);
  });

  it('the legal transitions walk requested to released; advance to usable records readyAtTick', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    const g = only(r, A);
    toUsable(r, g, 42);
    expect(r.generationOf(A)).toMatchObject({ state: 'usable', readyAtTick: 42 });
    expect(r.usable(A)).toBe(true);
    r.want(new Map(), 2);
    expect(r.advance(g.key, 1, 'retiring')).toBe(true);
    expect(r.advance(g.key, 1, 'released')).toBe(true);
    expect(r.all()).toEqual([]);
  });

  it('any state before usable may go to released (cancel or failure)', () => {
    for (const at of PATH.slice(0, -1)) {
      const { r } = setup();
      r.want(wants([A, 2]), 1);
      const g = only(r, A);
      for (const to of PATH.slice(1, PATH.indexOf(at) + 1)) r.advance(g.key, 1, to);
      r.want(new Map(), 2);
      expect(r.advance(g.key, 1, 'released')).toBe(true);
      expect(r.all()).toEqual([]);
    }
  });

  it('an illegal transition of a known key throws', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    const g = only(r, A);
    expect(() => r.advance(g.key, 1, 'fetching')).toThrow(RangeError);
    expect(() => r.advance(g.key, 1, 'requested')).toThrow(RangeError);
    expect(() => r.advance(g.key, 1, 'retiring')).toThrow(RangeError);
    toUsable(r, g);
    expect(() => r.advance(g.key, 1, 'released')).toThrow(RangeError);
    expect(() => r.advance(g.key, 1, 'uploaded')).toThrow(RangeError);
    expect(r.generationOf(A)?.state).toBe('usable');
  });

  it('a stale generation number or device generation makes advance answer false and change nothing', () => {
    const { r, device } = setup();
    r.want(wants([A, 2]), 1);
    const g = only(r, A);
    expect(r.advance(g.key, 2, 'reserved')).toBe(false);
    expect(r.generationOf(A)?.state).toBe('requested');
    device.n = 2;
    expect(r.advance(g.key, 1, 'reserved')).toBe(false);
    expect(r.advance(g.key, 1, 'fetching')).toBe(false);
    expect(r.generationOf(A)?.state).toBe('requested');
  });

  it('unknown sha256s and keys answer undefined, false or empty, and never throw', () => {
    const { r } = setup();
    expect(r.generationOf(A)).toBeUndefined();
    expect(r.generationsOf(A)).toEqual([]);
    expect(r.usable(A)).toBe(false);
    expect(r.advance(`${A}@0#1`, 1, 'reserved')).toBe(false);
    expect(r.advance('nonsense', 1, 'banana' as ResidencyState)).toBe(false);
    expect(r.next(5)).toEqual([]);
    expect(r.retirable()).toEqual([]);
    expect(r.stale()).toEqual([]);
    expect(r.deviceLost()).toEqual([]);
  });

  it('a finer want creates a second generation; usable() stays true and satisfied() is false until the new one is usable; the replaced one becomes retirable', () => {
    const { r } = setup();
    r.want(wants([A, 3]), 1);
    const old = only(r, A);
    toUsable(r, old);
    r.want(wants([A, 1]), 2);
    const gs = r.generationsOf(A);
    expect(gs.map((g) => [g.key, g.state])).toEqual([[`${A}@3#1`, 'usable'], [`${A}@1#2`, 'requested']]);
    expect(r.generationOf(A)?.key).toBe(old.key);
    const fresh = gs[1];
    expect(r.retirable()).toEqual([]);
    for (const to of PATH.slice(1)) {
      // The old, coarser generation keeps serving, and usable() stays true, until the new one is usable.
      expect(r.generationOf(A)?.key).toBe(old.key);
      expect(r.usable(A)).toBe(true);
      expect(r.satisfied(A)).toBe(false);
      expect(r.advance(fresh.key, 2, to)).toBe(true);
    }
    expect(r.usable(A)).toBe(true);
    expect(r.satisfied(A)).toBe(true);
    expect(r.generationOf(A)?.key).toBe(fresh.key);
    expect(r.retirable().map((g) => g.key)).toEqual([old.key]);
    // The replaced one retires even while the sha256 is pinned: the finer generation now serves the draw.
    r.pin([A]);
    expect(r.retirable().map((g) => g.key)).toEqual([old.key]);
    r.advance(old.key, 1, 'retiring');
    expect(r.usable(A)).toBe(true);
    r.advance(old.key, 1, 'released');
    expect(r.generationsOf(A).map((g) => g.key)).toEqual([fresh.key]);
  });

  it('a coarser want creates nothing: the finer generation satisfies it', () => {
    const { r } = setup();
    r.want(wants([A, 1]), 1);
    toUsable(r, only(r, A));
    r.want(wants([A, 4]), 2);
    expect(only(r, A).baseLevel).toBe(1);
    expect(r.usable(A)).toBe(true);
    expect(r.satisfied(A)).toBe(true);
    expect(r.retirable()).toEqual([]);
    expect(r.stale()).toEqual([]);
  });

  it('a finer want while in flight supersedes the coarser in-flight generation, which turns stale', () => {
    const { r } = setup();
    r.want(wants([A, 3]), 1);
    const first = only(r, A);
    r.advance(first.key, 1, 'reserved');
    r.want(wants([A, 1]), 2);
    expect(r.generationsOf(A)).toHaveLength(2);
    expect(r.stale().map((g) => g.key)).toEqual([first.key]);
    expect(r.next(5).map((g) => g.key)).toEqual([`${A}@1#2`]);
  });

  it('a dropped want makes in-flight generations stale and a usable one retirable', () => {
    const { r } = setup();
    r.want(wants([A, 1], [B, 1]), 1);
    toUsable(r, only(r, A));
    r.advance(only(r, B).key, 1, 'reserved');
    expect(r.stale()).toEqual([]);
    expect(r.retirable()).toEqual([]);
    expect(r.want(new Map(), 2)).toEqual({ added: [], dropped: [A, B] });
    expect(r.stale().map((g) => g.sha256)).toEqual([B]);
    expect(r.retirable().map((g) => g.sha256)).toEqual([A]);
    expect(r.next(5)).toEqual([]);
  });

  it('a pinned sha256 is not retirable until unpinned', () => {
    const { r } = setup();
    r.want(wants([A, 1], [B, 1]), 1);
    toUsable(r, only(r, A));
    toUsable(r, only(r, B));
    r.want(new Map(), 2);
    r.pin([A, B]);
    expect(r.retirable()).toEqual([]);
    r.pin([B]);
    expect(r.retirable().map((g) => g.sha256)).toEqual([A]);
    r.pin([]);
    expect(r.retirable().map((g) => g.sha256)).toEqual([A, B]);
  });

  it('retirable is oldest first', () => {
    const { r } = setup();
    r.want(wants([B, 1]), 1);
    r.want(wants([B, 1], [A, 1]), 2);
    toUsable(r, only(r, A));
    toUsable(r, only(r, B));
    r.want(new Map(), 3);
    expect(r.retirable().map((g) => g.sha256)).toEqual([B, A]);
  });

  it('next orders by priority then key and honours limit', () => {
    const { r } = setup();
    r.want(wants([C, 0, 2], [B, 0, 1], [A, 0, 2]), 1);
    expect(r.next(10).map((g) => g.sha256)).toEqual([B, A, C]);
    expect(r.next(2).map((g) => g.sha256)).toEqual([B, A]);
    expect(r.next(0)).toEqual([]);
    r.advance(only(r, B).key, 1, 'reserved');
    expect(r.next(10).map((g) => g.sha256)).toEqual([A, C]);
  });

  it('next leaves out a stale requested generation', () => {
    const { r } = setup();
    r.want(wants([A, 3], [B, 0]), 1);
    r.want(wants([A, 1]), 2);
    expect(r.stale().map((g) => g.key)).toEqual([`${A}@3#1`, `${B}@0#1`]);
    expect(r.next(10).map((g) => g.key)).toEqual([`${A}@1#2`]);
  });

  it('a changed priority updates the live requested generations', () => {
    const { r } = setup();
    r.want(wants([A, 0, 2], [B, 0, 1]), 1);
    r.want(wants([A, 0, 0], [B, 0, 1]), 2);
    expect(r.next(10).map((g) => g.sha256)).toEqual([A, B]);
    expect(r.generationOf(A)?.priority).toBe(0);
  });

  it('deviceLost returns the old generations and re-requests what is wanted', () => {
    const { r, device } = setup();
    r.want(wants([A, 1], [B, 2]), 1);
    toUsable(r, only(r, A));
    r.advance(only(r, B).key, 1, 'reserved');
    r.want(wants([A, 1]), 2);
    device.n = 2;
    // Older device generations belong to deviceLost (released as lost), never to stale (released as cancelled).
    expect(r.stale()).toEqual([]);
    const lost = r.deviceLost();
    expect(lost.map((g) => [g.key, g.state])).toEqual([[`${A}@1#1`, 'usable'], [`${B}@2#1`, 'reserved']]);
    expect(r.all().map((g) => [g.key, g.state, g.deviceGeneration])).toEqual([[`${A}@1#2`, 'requested', 2]]);
    expect(r.usable(A)).toBe(false);
    expect(r.advance(`${A}@1#1`, 1, 'retiring')).toBe(false);
  });

  it('a released generation is forgotten, and a wanted sha256 left with nothing is requested again', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    const g = only(r, A);
    r.advance(g.key, 1, 'reserved');
    r.advance(g.key, 1, 'released');
    expect(r.all().map((x) => x.key)).toEqual([`${A}@2#2`]);
  });

  it('a retiring generation serves nothing: wanting it again requests a fresh one, which is not stale', () => {
    const { r } = setup();
    r.want(wants([A, 3]), 1);
    const old = only(r, A);
    toUsable(r, old);
    r.want(new Map(), 2);
    r.advance(old.key, 1, 'retiring');
    expect(r.usable(A)).toBe(false);
    expect(r.generationOf(A)).toBeUndefined();
    r.want(wants([A, 3]), 3);
    expect(r.generationsOf(A).map((g) => [g.key, g.state])).toEqual([[old.key, 'retiring'], [`${A}@3#2`, 'requested']]);
    expect(r.stale()).toEqual([]);
    expect(r.next(5).map((g) => g.key)).toEqual([`${A}@3#2`]);
  });

  it('a newer retiring generation does not supersede an older one still in flight', () => {
    const { r } = setup();
    r.want(wants([A, 3]), 1);
    const coarse = only(r, A);
    r.advance(coarse.key, 1, 'reserved');
    r.want(wants([A, 1]), 2);
    const fine = r.generationsOf(A)[1];
    toUsable(r, fine);
    r.want(new Map(), 3);
    r.advance(fine.key, 2, 'retiring');
    r.want(wants([A, 3]), 4);
    expect(r.stale()).toEqual([]);
    expect(r.generationsOf(A).map((g) => g.state)).toEqual(['reserved', 'retiring']);
  });

  it('usable() answers whether the resource can be drawn, wanted or not; satisfied() is false when not wanted', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    expect(r.usable(A)).toBe(false);
    expect(r.satisfied(A)).toBe(false);
    toUsable(r, only(r, A));
    expect(r.satisfied(A)).toBe(true);
    r.want(new Map(), 2);
    expect(r.usable(A)).toBe(true);
    expect(r.satisfied(A)).toBe(false);
    expect(r.satisfied(B)).toBe(false);
  });

  it('stale() leaves out generations from an older device generation, and next() does not offer them', () => {
    const { r, device } = setup();
    r.want(wants([A, 2], [B, 2]), 1);
    r.advance(only(r, B).key, 1, 'reserved');
    r.want(wants([A, 2]), 2);
    expect(r.stale().map((g) => g.sha256)).toEqual([B]);
    device.n = 2;
    expect(r.stale()).toEqual([]);
    expect(r.next(5)).toEqual([]);
    expect(r.deviceLost().map((g) => g.sha256)).toEqual([A, B]);
    expect(r.next(5).map((g) => g.key)).toEqual([`${A}@2#2`]);
  });

  it('retiring the only generation of a wanted sha256 requests a fresh one at once', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    const g = only(r, A);
    toUsable(r, g);
    r.want(new Map(), 2);
    expect(r.retirable().map((x) => x.key)).toEqual([g.key]);
    // Wanted again after the caller read retirable(), before it retired the generation.
    r.want(wants([A, 2]), 3);
    expect(r.advance(g.key, 1, 'retiring')).toBe(true);
    expect(r.generationsOf(A).map((x) => [x.key, x.state])).toEqual([[g.key, 'retiring'], [`${A}@2#2`, 'requested']]);
    expect(r.next(5).map((x) => x.key)).toEqual([`${A}@2#2`]);
    // Retiring a replaced generation requests nothing: the finer one serves.
    const { r: r2 } = setup();
    r2.want(wants([A, 3]), 1);
    const old = only(r2, A);
    toUsable(r2, old);
    r2.want(wants([A, 1]), 2);
    toUsable(r2, r2.generationsOf(A)[1]);
    r2.advance(old.key, 1, 'retiring');
    expect(r2.generationsOf(A).map((x) => x.state)).toEqual(['retiring', 'usable']);
  });

  it('deviceLost with a replacement in progress and pinned resources drops every old generation and re-requests at the wanted level', () => {
    const { r, device } = setup();
    r.want(wants([A, 3], [B, 1]), 1);
    toUsable(r, only(r, A));
    toUsable(r, only(r, B));
    r.want(wants([A, 1], [B, 1]), 2);
    const fine = r.generationsOf(A)[1];
    r.advance(fine.key, 2, 'reserved');
    r.advance(fine.key, 2, 'fetching');
    r.pin([A, B]);
    device.n = 2;
    const lost = r.deviceLost();
    expect(lost.map((g) => [g.key, g.state])).toEqual([[`${A}@3#1`, 'usable'], [`${B}@1#1`, 'usable'], [`${A}@1#2`, 'fetching']]);
    expect(r.all().map((g) => [g.key, g.state, g.deviceGeneration])).toEqual([[`${A}@1#3`, 'requested', 2], [`${B}@1#2`, 'requested', 2]]);
    expect(r.usable(A)).toBe(false);
    expect(r.usable(B)).toBe(false);
    expect(r.retirable()).toEqual([]);
    expect(r.stale()).toEqual([]);
  });

  it('generations handed out are copies', () => {
    const { r } = setup();
    r.want(wants([A, 2]), 1);
    const g = r.generationOf(A)!;
    g.state = 'usable';
    expect(r.usable(A)).toBe(false);
  });

  it('rejects a malformed want', () => {
    const { r } = setup();
    expect(() => r.want(wants([A, -1]), 1)).toThrow(RangeError);
    expect(() => r.want(wants([A, 1.5]), 1)).toThrow(RangeError);
    expect(() => r.want(new Map([[A, { baseLevel: 0, priority: Number.NaN }]]), 1)).toThrow(RangeError);
    expect(r.all()).toEqual([]);
  });

  it('a seeded script of 2,000 random steps keeps the machine coherent', () => {
    const rand = mulberry32(0xbeef);
    const int = (n: number): number => Math.floor(rand() * n);
    const shas = Array.from({ length: 6 }, (_, i) => String(i).repeat(64));
    const NEXT: Record<ResidencyState, ResidencyState[]> = {
      requested: ['reserved', 'released'], reserved: ['fetching', 'released'], fetching: ['decoding', 'released'], decoding: ['staged', 'released'],
      staged: ['uploaded', 'released'], uploaded: ['usable', 'released'], usable: ['retiring'], retiring: ['released'], released: [],
    };
    const { r, device } = setup();
    let wanted = new Map<string, Want>();
    let rev = 0;
    const counts = { want: 0, advance: 0, refused: 0, pin: 0, lost: 0, retire: 0, cancel: 0, replaced: 0 };
    for (let step = 0; step < 2000; step++) {
      const op = int(100);
      if (op < 15) {
        // Half the time a refinement: a wanted sha256 with a usable generation is wanted one level finer (a replacement).
        const usable = r.all().filter((g) => g.state === 'usable' && g.baseLevel > 0 && wanted.has(g.sha256));
        if (usable.length > 0 && rand() < 0.5) {
          const g = usable[int(usable.length)];
          wanted = new Map(wanted).set(g.sha256, { baseLevel: g.baseLevel - 1, priority: int(4) });
        } else wanted = new Map(shas.filter(() => rand() < 0.5).map((s) => [s, { baseLevel: int(5), priority: int(4) }]));
        r.want(wanted, ++rev);
        counts.want++;
      } else if (op < 70) {
        // Mostly forward progress, with failures mixed in.
        const all = r.all();
        if (all.length > 0) {
          const g = all[int(all.length)];
          const options = NEXT[g.state];
          const to = options[rand() < 0.9 ? 0 : int(options.length)];
          if (rand() < 0.05) {
            expect(r.advance(g.key, g.generation + 1, to)).toBe(false);
            counts.refused++;
          } else if (g.state !== 'usable') {
            const coarser = to === 'usable' && r.generationsOf(g.sha256).some((x) => x.state === 'usable' && x.baseLevel > g.baseLevel);
            expect(r.advance(g.key, g.generation, to, step)).toBe(true);
            counts.advance++;
            if (coarser) counts.replaced++;
          }
        }
      } else if (op < 80) {
        const g = r.retirable()[0];
        if (g) {
          expect(r.advance(g.key, g.generation, 'retiring')).toBe(true);
          counts.retire++;
        }
      } else if (op < 88) {
        const g = r.stale()[0];
        if (g) {
          expect(r.advance(g.key, g.generation, 'released')).toBe(true);
          counts.cancel++;
        }
      } else if (op < 97) {
        r.pin(shas.filter(() => rand() < 0.3));
        counts.pin++;
      } else {
        device.n++;
        for (const g of r.deviceLost()) expect(g.deviceGeneration).toBeLessThan(device.n);
        counts.lost++;
      }

      const all = r.all();
      expect(all.some((g) => g.state === 'released')).toBe(false);
      for (const s of shas) {
        const usable = r.generationsOf(s).filter((g) => g.state === 'usable').sort((x, y) => x.generation - y.generation);
        for (let i = 1; i < usable.length; i++) expect(usable[i].baseLevel).toBeLessThan(usable[i - 1].baseLevel);
        // During a replacement every usable generation but the finest may retire.
        const retirable = new Set(r.retirable().map((g) => g.key));
        for (const g of usable.slice(0, -1)) expect(retirable.has(g.key)).toBe(true);
        if (usable.length > 0) expect(r.usable(s)).toBe(true);
      }
      for (const s of wanted.keys()) expect(r.generationsOf(s).length).toBeGreaterThan(0);
      expect(new Set(all.map((g) => g.key)).size).toBe(all.length);
      for (const g of all) expect(g.key).toBe(`${g.sha256}@${g.baseLevel}#${g.generation}`);
    }
    for (const v of Object.values(counts)) expect(v).toBeGreaterThan(0);
  });
});
