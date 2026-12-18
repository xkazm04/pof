/** The resource-batch rules both backends share: seq-gap, unknown-id, and a refused batch changing nothing. */
import { describe, expect, it } from 'vitest';
import { createResourceLedger, stageResources } from '../src/resourceLedger.ts';
import type { ResourceCommand } from '../src/resources.ts';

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

  it('refuses a command that breaks a rule with failed, naming the command and the rule, and changes nothing', () => {
    const l = createResourceLedger();
    const refuse = (commands: ResourceCommand[]) => l.check({ seq: 1, commands }, held([], []));
    const mesh = (positions: number, indices: number[]): ResourceCommand =>
      ({ op: 'createMesh', id: 2, positions: new Float32Array(positions), indices: Uint32Array.from(indices) });
    expect(refuse([quad, { op: 'createMaterial', id: 1, baseColor: [256, 0, 0, 255] }]))
      .toEqual({ ok: false, reason: 'failed', detail: 'command 1: baseColor must be four integers in 0..255' });
    for (const bad of [-1, 0.5, Number.NaN]) {
      expect(refuse([{ op: 'createMaterial', id: 1, baseColor: [0, 0, bad, 255] }])).toMatchObject({ ok: false, reason: 'failed' });
    }
    expect(refuse([{ op: 'createMaterial', id: 1, baseColor: [0, 0, 0] as unknown as [number, number, number, number] }]))
      .toMatchObject({ ok: false, reason: 'failed' });
    expect(refuse([mesh(0, [])])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: positions must be a non-empty multiple of 3' });
    expect(refuse([mesh(8, [0, 1, 2])])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: positions must be a non-empty multiple of 3' });
    expect(refuse([mesh(9, [0, 1])])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: indices must be a multiple of 3' });
    expect(refuse([mesh(9, [0, 1, 3])])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: index 3 at 2 is not below the vertex count 3' });
    expect(refuse([mesh(9, [])]).ok).toBe(true); // no triangles is not an error
    // The first broken rule in command order wins; a seq gap is checked before any command.
    expect(refuse([{ op: 'release', kind: 'mesh', id: 5 }, mesh(9, [9, 9, 9])])).toMatchObject({ reason: 'unknown-id' });
    expect(l.check({ seq: 2, commands: [mesh(0, [])] }, held([], []))).toMatchObject({ reason: 'seq-gap' });
    expect(l.seq()).toBe(0);
  });
});

describe('stageResources', () => {
  const ops = () => {
    const log: string[] = [];
    let n = 0;
    return {
      log,
      ops: {
        createMesh: (c: { id: number }) => {
          if (c.id === 13) throw new Error('out of memory');
          const name = `mesh${c.id}#${++n}`;
          log.push(`+${name}`);
          return name;
        },
        createMaterial: (c: { id: number }) => {
          const name = `mat${c.id}#${++n}`;
          log.push(`+${name}`);
          return name;
        },
        destroyMesh: (m: string) => log.push(`-${m}`),
        destroyMaterial: (t: string) => log.push(`-${t}`),
      },
    };
  };
  const mesh = (id: number): ResourceCommand => ({ op: 'createMesh', id, positions: new Float32Array(9), indices: new Uint32Array(0) });

  it('changes nothing until commit, then frees what the batch replaced or released', () => {
    const { log, ops: o } = ops();
    const maps = { meshes: new Map([[1, 'old1']]), materials: new Map([[4, 'oldmat4']]) };
    const r = stageResources([mesh(1), mesh(2), { op: 'release', kind: 'material', id: 4 }, mesh(2)], maps, o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([...maps.meshes]).toEqual([[1, 'old1']]);
    expect([...maps.materials]).toEqual([[4, 'oldmat4']]);
    r.staged.commit();
    expect([...maps.meshes]).toEqual([[1, 'mesh1#1'], [2, 'mesh2#3']]);
    expect([...maps.materials]).toEqual([]);
    // The replaced old mesh, the batch-local mesh 2 that was replaced again, and the released material are freed.
    expect(log.filter((l) => l.startsWith('-')).sort()).toEqual(['-mesh2#2', '-old1', '-oldmat4']);
  });

  it('a create that throws frees everything the batch made, leaves the maps alone and names the command', () => {
    const { log, ops: o } = ops();
    const maps = { meshes: new Map([[1, 'old1']]), materials: new Map<number, string>() };
    const r = stageResources([mesh(1), { op: 'createMaterial', id: 3, baseColor: [1, 2, 3, 4] }, mesh(13)], maps, o);
    expect(r).toEqual({ ok: false, detail: 'command 2: out of memory' });
    expect(log).toEqual(['+mesh1#1', '+mat3#2', '-mesh1#1', '-mat3#2']);
    expect([...maps.meshes]).toEqual([[1, 'old1']]);
  });

  it('abort frees what the batch made and nothing else', () => {
    const { log, ops: o } = ops();
    const maps = { meshes: new Map([[1, 'old1']]), materials: new Map<number, string>() };
    const r = stageResources([mesh(1), { op: 'release', kind: 'mesh', id: 1 }], maps, o);
    expect(r.ok).toBe(true);
    if (r.ok) r.staged.abort();
    expect(log).toEqual(['+mesh1#1', '-mesh1#1']);
    expect([...maps.meshes]).toEqual([[1, 'old1']]);
  });
});
