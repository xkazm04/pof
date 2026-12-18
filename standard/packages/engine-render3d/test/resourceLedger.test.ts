/** The resource-batch rules both backends share: seq-gap, unknown-id, and a refused batch changing nothing. */
import { describe, expect, it } from 'vitest';
import { createResourceLedger } from '../src/resourceLedger.ts';

const held = (mesh: number[], material: number[]) => ({ mesh, material });
const quad = { op: 'createMesh' as const, id: 1, positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };

describe('resourceLedger', () => {
  it('requires seq = applied + 1, starting at 1', () => {
    const l = createResourceLedger();
    expect(l.seq()).toBe(0);
    expect(l.check({ seq: 2, commands: [] }, held([], []))).toEqual({ ok: false, reason: 'seq-gap', detail: 'expected seq 1, got 2' });
    expect(l.check({ seq: 0, commands: [] }, held([], []))).toMatchObject({ ok: false, reason: 'seq-gap' });
    const b = { seq: 1, commands: [quad] };
    expect(l.check(b, held([], []))).toEqual({ ok: true, commands: [quad] });
    l.commit(b);
    expect(l.seq()).toBe(1);
    expect(l.check({ seq: 1, commands: [] }, held([1], []))).toMatchObject({ ok: false, reason: 'seq-gap', detail: 'expected seq 2, got 1' });
  });

  it('answers unknown-id for a release of an id not held at that point of the batch', () => {
    const l = createResourceLedger();
    expect(l.check({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] }, held([], [1])))
      .toEqual({ ok: false, reason: 'unknown-id', detail: 'release of mesh 1, which is not held' });
    // Created earlier in the same batch: held. Released twice: the second is unknown.
    expect(l.check({ seq: 1, commands: [quad, { op: 'release', kind: 'mesh', id: 1 }] }, held([], [])).ok).toBe(true);
    expect(l.check({
      seq: 1, commands: [{ op: 'release', kind: 'material', id: 7 }, { op: 'release', kind: 'material', id: 7 }],
    }, held([], [7]))).toMatchObject({ ok: false, reason: 'unknown-id' });
  });

  it('a refused batch leaves the ledger unchanged and the held ids untouched', () => {
    const l = createResourceLedger();
    l.commit({ seq: 1, commands: [] });
    const meshes = new Set([1]);
    const materials = new Set([4]);
    const refused = l.check({
      seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }, { op: 'release', kind: 'mesh', id: 99 }],
    }, { mesh: meshes, material: materials });
    expect(refused).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(l.seq()).toBe(1);
    expect([...meshes, ...materials]).toEqual([1, 4]);
    // The same seq is still the next one.
    expect(l.check({ seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }] }, { mesh: meshes, material: materials }).ok).toBe(true);
  });
});
