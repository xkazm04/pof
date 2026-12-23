// @vitest-environment node
/**
 * pof_mesh_finish.py over a fake bpy (`python -I`, no Blender).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { BLENDER_FAKES, pythonAvailable, runPy, scriptPath, tempTree } from '@/__tests__/scripts/visualGenPyHarness';

/** Drive main() with an exporter that either writes the file or quietly does nothing. */
function finish(exportWrites: boolean, { faces = 12, output = 'out.glb' } = {}) {
  const dir = tempTree({ 'in.glb': 'x', 'out.glb': 'STALE' });
  const out = join(dir, output).replace(/\\/g, '/');
  const body = [
    `ns = load(${JSON.stringify(scriptPath('pof_mesh_finish.py'))}, ["--input", ${JSON.stringify(join(dir, 'in.glb').replace(/\\/g, '/'))}, "--output", ${JSON.stringify(out)}])`,
    `obj = m.MagicMock(); obj.type = "MESH"; obj.data.polygons = [0] * ${faces}; obj.data.copy.return_value = obj.data; obj.copy.return_value = obj`,
    'bpy.context.view_layer.objects.active = obj',
    'bpy.context.scene.objects = [obj]',
    'def write(**k):',
    `    if ${exportWrites ? 'True' : 'False'}: open(${JSON.stringify(out)}, "w").write("NEW")`,
    'bpy.ops.export_scene.gltf.side_effect = write',
    'try:',
    '    ns["main"]()',
    'except SystemExit as e:',
    '    print("EXIT=%s" % e.code)',
  ].join('\n');
  return { ...runPy(['-c', `${BLENDER_FAKES}${body}`]), out };
}

describe.skipIf(!pythonAvailable)('pof_mesh_finish.py', () => {
  it('control: a real export is reported DONE', () => {
    const r = finish(true);
    expect(r.stdout).toContain('POF_MESHFINISH_DONE=');
  });

  it('a mesh with no faces is an error, and the previous output stays', () => {
    const r = finish(true, { faces: 0 });
    expect(r.stdout).not.toContain('POF_MESHFINISH_DONE=');
    expect(r.stdout).toContain('POF_MESHFINISH_ERROR=the finished mesh has no faces');
    expect(r.stdout).toContain('EXIT=1');
    expect(readFileSync(r.out, 'utf8')).toBe('STALE');
  });

  it.each(['in.glb', './sub/../in.glb'])('refuses to write over its own source (%s)', (output) => {
    const r = finish(false, { output });
    expect(r.stdout).toContain('POF_MESHFINISH_ERROR=the output is the input file');
    expect(readFileSync(r.out, 'utf8')).toBe('x');
  });

  it('an exporter that wrote nothing cannot pass off the previous run\'s file', () => {
    const r = finish(false);
    expect(r.stdout).not.toContain('POF_MESHFINISH_DONE=');
    expect(r.stdout).toContain('POF_MESHFINISH_ERROR=export produced no file');
    expect(existsSync(r.out)).toBe(false);
  });
});
