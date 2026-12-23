// @vitest-environment node
/** pof_mesh_split.py over a fake bpy: which meshes it refuses, and when. */
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { BLENDER_FAKES, pythonAvailable, runPy, scriptPath, tempTree } from '@/__tests__/scripts/visualGenPyHarness';

/** A mesh made of `shells` triangle strips with that many faces each; `separate` hands back one object per strip. */
function split(shells: number[], { exportWrites = true } = {}) {
  const dir = tempTree({ 'in.glb': 'x', 'p_01.glb': 'STALE', 'p_02.glb': 'STALE' });
  const at = (name: string) => JSON.stringify(join(dir, name).replace(/\\/g, '/'));
  const r = runPy(['-c', `${BLENDER_FAKES}${[
    `shells = ${JSON.stringify(shells)}`,
    'class P:',
    '    def __init__(s, i, v): s.index = i; s.vertices = v',
    'def part(faces):',
    '    o = m.MagicMock(); o.type = "MESH"; o.data.polygons = [0] * faces; o.bound_box = []; return o',
    'polys = []; base = 0',
    'for n in shells:',
    '    for k in range(n): polys.append(P(len(polys), (base + k, base + k + 1, base + k + 2)))',
    '    base += n + 2',
    'obj = part(0); obj.data.polygons = polys; obj.data.vertices = [0] * base',
    'bpy.context.scene.objects = [obj]; bpy.context.view_layer.objects.active = obj',
    'def separate(**k):',
    '    print("SEPARATED"); bpy.context.scene.objects = [part(n) for n in shells]',
    'bpy.ops.mesh.separate.side_effect = separate',
    `bpy.ops.export_scene.gltf.side_effect = lambda filepath, **k: ${exportWrites ? 'open(filepath, "w").write("NEW")' : 'None'}`,
    `sys.argv = ["blender", "--", "--input", ${at('in.glb')}, "--output-dir", ${at('')}, "--prefix", "p"]`,
    `src = open(${JSON.stringify(scriptPath('pof_mesh_split.py'))}, encoding="utf-8").read()`,
    // Bounding boxes need real vectors; no case here is about them.
    'src = src.replace("\\nmain()", "\\nworld_box = lambda o: ([1, 1, 1], [0, 0, 0])\\nmain()")',
    'exec(compile(src, "split", "exec"), {"__name__": "__main__"})',
  ].join('\n')}`]);
  return r;
}

describe.skipIf(!pythonAvailable)('pof_mesh_split.py', () => {
  it('control: a group of two props is split into two files', () => {
    const r = split([60, 40]);
    expect(r.stdout).toContain('POF_MESHSPLIT_COMPONENTS=2');
    expect(r.stdout.match(/POF_MESHSPLIT_PART=/g)).toHaveLength(2);
    expect(r.stdout).toContain('POF_MESHSPLIT_DONE=');
    expect(r.status).toBe(0);
  });

  it('a shattered mesh is refused before Blender makes an object of every speck', () => {
    const r = split([20, ...Array.from({ length: 300 }, () => 1)]);
    expect(r.stdout).toContain('POF_MESHSPLIT_COMPONENTS=301');
    expect(r.stdout).toContain('POF_MESHSPLIT_ERROR=the 1 components above the threshold cover only 6%');
    expect(r.stdout).not.toContain('SEPARATED');
    expect(r.status).toBe(1);
  });

  it('one connected component is refused without separating it', () => {
    const r = split([50]);
    expect(r.stdout).toContain('POF_MESHSPLIT_ERROR=mesh has one connected component');
    expect(r.stdout).not.toContain('SEPARATED');
  });

  it('an exporter that wrote nothing cannot pass off a part from the previous run', () => {
    const r = split([60, 40], { exportWrites: false });
    expect(r.stdout).toContain('POF_MESHSPLIT_ERROR=export wrote no file for p_01.glb');
    expect(r.stdout).not.toContain('POF_MESHSPLIT_PART=');
  });
});
