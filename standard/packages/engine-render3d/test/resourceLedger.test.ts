/** The resource-batch rules every executor shares: seq-gap, unknown-id, failed, three resource kinds, a refused batch changing nothing. */
import { describe, expect, it } from 'vitest';
import { createResourceLedger, stageResources } from '../src/resourceLedger.ts';
import { flatMaterial, levelBytes, pms1Mesh, type ResourceCommand } from '../src/resources.ts';

const held = (mesh: number[], material: number[], texture: number[] = []) => ({ mesh, material, texture });
const tri = (id = 1, indices = [0, 1, 2]) => pms1Mesh(id, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices }]);
const tex = (id: number, width = 4): Extract<ResourceCommand, { op: 'createTexture' }> => ({
  op: 'createTexture', id, target: 'rgba8', srgb: false, width, height: 4, levels: [new Uint8Array(levelBytes('rgba8', width, 4, 0))],
});

describe('resourceLedger', () => {
  it('requires seq = applied + 1, starting at 1', () => {
    const l = createResourceLedger();
    const quad = tri();
    expect(l.seq()).toBe(0);
    expect(l.check({ seq: 2, commands: [] }, held([], []))).toEqual({ ok: false, reason: 'seq-gap', detail: 'expected seq 1, got 2' });
    expect(l.check({ seq: 0, commands: [] }, held([], []))).toMatchObject({ ok: false, reason: 'seq-gap' });
    const b = { seq: 1, commands: [quad] };
    expect(l.check(b, held([], []))).toEqual({ ok: true, commands: [quad] });
    l.commit(b);
    expect(l.seq()).toBe(1);
    expect(l.check({ seq: 1, commands: [] }, held([1], []))).toMatchObject({ ok: false, reason: 'seq-gap', detail: 'expected seq 2, got 1' });
  });

  it('answers unknown-id for a release of an id not held at that point of the batch, for each of the three kinds', () => {
    const l = createResourceLedger();
    expect(l.check({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] }, held([], [1], [1])))
      .toEqual({ ok: false, reason: 'unknown-id', detail: 'release of mesh 1, which is not held' });
    expect(l.check({ seq: 1, commands: [{ op: 'release', kind: 'texture', id: 1 }] }, held([1], [1])))
      .toEqual({ ok: false, reason: 'unknown-id', detail: 'release of texture 1, which is not held' });
    expect(l.check({ seq: 1, commands: [{ op: 'release', kind: 'texture', id: 3 }] }, held([], [], [3])).ok).toBe(true);
    // Created earlier in the same batch: held. Released twice: the second is unknown.
    expect(l.check({ seq: 1, commands: [tri(), { op: 'release', kind: 'mesh', id: 1 }] }, held([], [])).ok).toBe(true);
    expect(l.check({ seq: 1, commands: [tex(2), { op: 'release', kind: 'texture', id: 2 }] }, held([], [])).ok).toBe(true);
    expect(l.check({
      seq: 1, commands: [{ op: 'release', kind: 'material', id: 7 }, { op: 'release', kind: 'material', id: 7 }],
    }, held([], [7]))).toMatchObject({ ok: false, reason: 'unknown-id' });
  });

  it('allows releasing a texture a material still names: the presence rule makes that material skip, the ledger does not refuse', () => {
    const l = createResourceLedger();
    const named = { ...flatMaterial(1, [1, 2, 3, 255]), textures: [5, 0, 0, 0, 0] as [number, number, number, number, number] };
    expect(l.check({ seq: 1, commands: [named, { op: 'release', kind: 'texture', id: 5 }] }, held([], [], [5])).ok).toBe(true);
    expect(l.check({ seq: 1, commands: [named] }, held([], [])).ok).toBe(true); // naming a texture never created is not a refusal either
  });

  it('a refused batch leaves the ledger unchanged and the held ids untouched', () => {
    const l = createResourceLedger();
    l.commit({ seq: 1, commands: [] });
    const meshes = new Set([1]);
    const materials = new Set([4]);
    const textures = new Set([6]);
    const refused = l.check({
      seq: 2, commands: [{ op: 'release', kind: 'texture', id: 6 }, { op: 'release', kind: 'mesh', id: 99 }],
    }, { mesh: meshes, material: materials, texture: textures });
    expect(refused).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(l.seq()).toBe(1);
    expect([...meshes, ...materials, ...textures]).toEqual([1, 4, 6]);
    expect(l.check({ seq: 2, commands: [{ op: 'release', kind: 'texture', id: 6 }] }, { mesh: meshes, material: materials, texture: textures }).ok).toBe(true);
  });

  it('refuses a command that breaks a rule with failed, naming the command and the rule; the first broken rule in order wins', () => {
    const l = createResourceLedger();
    const refuse = (commands: ResourceCommand[]) => l.check({ seq: 1, commands }, held([], []));
    expect(refuse([tri(), flatMaterial(1, [256, 0, 0, 255])]))
      .toEqual({ ok: false, reason: 'failed', detail: 'command 1: baseColor must be four integers in 0..255' });
    expect(refuse([tri(2, [0, 1, 3])])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: LOD 0 index 3 at 2 is not below the vertex count 3' });
    expect(refuse([{ ...tex(3), levels: [new Uint8Array(63)] }])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: level 0 is 63 bytes, levelBytes says 64' });
    // The order decides: an invalid command before a release of an unknown id is failed; swapped, unknown-id.
    expect(refuse([tri(2, [9, 9, 9]), { op: 'release', kind: 'mesh', id: 5 }])).toMatchObject({ reason: 'failed' });
    expect(refuse([{ op: 'release', kind: 'mesh', id: 5 }, tri(2, [9, 9, 9])])).toMatchObject({ reason: 'unknown-id' });
    expect(l.check({ seq: 2, commands: [tri(2, [9, 9, 9])] }, held([], []))).toMatchObject({ reason: 'seq-gap' });
    expect(l.seq()).toBe(0);
  });

  it('answers failed for a command a JavaScript caller shaped wrongly, instead of throwing out of the check', () => {
    const l = createResourceLedger();
    const refuse = (commands: unknown[]) => l.check({ seq: 1, commands: commands as ResourceCommand[] }, held([], []));
    // A release of an unknown kind used to throw a TypeError when the ledger looked its kind up.
    expect(refuse([{ op: 'release', kind: 'sampler', id: 5 }])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: malformed: release kind must be mesh, texture or material' });
    expect(refuse([tri(), { op: 'frobnicate', id: 5 }])).toEqual({ ok: false, reason: 'failed', detail: 'command 1: malformed: op must be one of createMesh, createTexture, createMaterial, release' });
    expect(refuse([undefined])).toEqual({ ok: false, reason: 'failed', detail: 'command 0: malformed: not a command object' });
    expect(refuse([{ ...tri(), decode: undefined }])).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/^command 0: malformed: /) });
    expect(l.seq()).toBe(0);
  });

  it('passes maxTextureSize to the texture rule only when the executor gives it', () => {
    const l = createResourceLedger();
    const b = { seq: 1, commands: [tex(1, 8)] };
    expect(l.check(b, held([], []))).toMatchObject({ ok: true });
    expect(l.check(b, held([], []), { maxTextureSize: 4 }))
      .toEqual({ ok: false, reason: 'failed', detail: 'command 0: texture sides must be at most maxTextureSize 4' });
  });

  it('refuses a texture target outside textureTargets in command order: failed before unknown-id, and the reverse', () => {
    const l = createResourceLedger();
    const bc7: ResourceCommand = { op: 'createTexture', id: 1, target: 'bc7', srgb: false, width: 4, height: 4, levels: [new Uint8Array(levelBytes('bc7', 4, 4, 0))] };
    const release: ResourceCommand = { op: 'release', kind: 'mesh', id: 9 };
    const limits = { maxTextureSize: 64, textureTargets: ['rgba8'] as const };
    expect(l.check({ seq: 1, commands: [bc7, release] }, held([], []), limits))
      .toEqual({ ok: false, reason: 'failed', detail: 'command 0: texture target bc7 is not supported by this executor' });
    expect(l.check({ seq: 1, commands: [release, bc7] }, held([], []), limits)).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(l.check({ seq: 1, commands: [bc7] }, held([], []), { maxTextureSize: 64, textureTargets: ['bc7', 'rgba8'] })).toMatchObject({ ok: true });
    expect(l.check({ seq: 1, commands: [bc7] }, held([], []), { maxTextureSize: 64 })).toMatchObject({ ok: true });
    expect(l.seq()).toBe(0);
  });
});

describe('stageResources', () => {
  const ops = () => {
    const log: string[] = [];
    let n = 0;
    const make = (kind: string) => (c: { id: number }) => {
      if (c.id === 13) throw new Error('out of memory');
      const name = `${kind}${c.id}#${++n}`;
      log.push(`+${name}`);
      return name;
    };
    return {
      log,
      ops: {
        createMesh: make('mesh'), createMaterial: make('mat'), createTexture: make('tex'),
        destroyMesh: (m: string) => log.push(`-${m}`),
        destroyMaterial: (t: string) => log.push(`-${t}`),
        destroyTexture: (x: string) => log.push(`-${x}`),
      },
    };
  };
  const maps = (mesh: [number, string][] = [], mat: [number, string][] = [], tx: [number, string][] = []) =>
    ({ meshes: new Map(mesh), materials: new Map(mat), textures: new Map(tx) });

  it('changes nothing until commit, then frees what the batch replaced or released, textures included', () => {
    const { log, ops: o } = ops();
    const m = maps([[1, 'old1']], [[4, 'oldmat4']], [[6, 'oldtex6'], [7, 'oldtex7']]);
    const r = stageResources([tri(1), tri(2), { op: 'release', kind: 'material', id: 4 }, tri(2), tex(6), { op: 'release', kind: 'texture', id: 7 }], m, o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([...m.meshes]).toEqual([[1, 'old1']]);
    expect([...m.textures]).toEqual([[6, 'oldtex6'], [7, 'oldtex7']]);
    r.staged.commit();
    expect([...m.meshes]).toEqual([[1, 'mesh1#1'], [2, 'mesh2#3']]);
    expect([...m.materials]).toEqual([]);
    expect([...m.textures]).toEqual([[6, 'tex6#4']]);
    expect(log.filter((l) => l.startsWith('-')).sort()).toEqual(['-mesh2#2', '-old1', '-oldmat4', '-oldtex6', '-oldtex7']);
  });

  it('a create that throws frees everything the batch made, leaves the maps alone and names the command', () => {
    const { log, ops: o } = ops();
    const m = maps([[1, 'old1']]);
    const r = stageResources([tri(1), flatMaterial(3, [1, 2, 3, 4]), tex(5), tri(13)], m, o);
    expect(r).toEqual({ ok: false, detail: 'command 3: out of memory' });
    expect(log).toEqual(['+mesh1#1', '+mat3#2', '+tex5#3', '-mesh1#1', '-mat3#2', '-tex5#3']);
    expect([...m.meshes]).toEqual([[1, 'old1']]);
    expect([...m.textures]).toEqual([]);
  });

  it('abort frees what the batch made and nothing else', () => {
    const { log, ops: o } = ops();
    const m = maps([[1, 'old1']], [], [[2, 'oldtex2']]);
    const r = stageResources([tri(1), { op: 'release', kind: 'mesh', id: 1 }, tex(2)], m, o);
    expect(r.ok).toBe(true);
    if (r.ok) r.staged.abort();
    expect(log).toEqual(['+mesh1#1', '+tex2#2', '-mesh1#1', '-tex2#2']);
    expect([...m.meshes]).toEqual([[1, 'old1']]);
    expect([...m.textures]).toEqual([[2, 'oldtex2']]);
  });
});
