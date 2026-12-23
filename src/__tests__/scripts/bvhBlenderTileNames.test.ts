// @vitest-environment node
/** The filmstrip writes one file per tile whatever the strip path's extension looks like. */
import { describe, it, expect } from 'vitest';
import { BLENDER_FAKES, pythonAvailable, runPy, scriptPath } from '@/__tests__/scripts/visualGenPyHarness';

function strip(stripPath: string): string {
  const body = [
    'paths = []; frames = []',
    'bpy.ops.render.render.side_effect = lambda **k: paths.append(bpy.context.scene.render.filepath)',
    'class B(list):',
    '    def __getitem__(self, k): return m.MagicMock()',
    'bpy.context.scene.frame_start = 1; bpy.context.scene.frame_end = 250',
    'bpy.context.object.animation_data.action.frame_range = (1.0, 24.0)',
    'bpy.context.scene.frame_set.side_effect = lambda f: frames.append(f)',
    `load(${JSON.stringify(scriptPath('ardy/pof_bvh_blender.py'))}, ["in.bvh", "out.fbx", ${JSON.stringify(stripPath)}], name="__main__")`,
    'print("PATHS=" + "|".join(paths)); print("FRAMES=" + ",".join(str(f) for f in frames))',
  ].join('\n');
  return runPy(['-c', `${BLENDER_FAKES}${body}`]).stdout;
}

function tiles(stripPath: string): string[] {
  const line = /PATHS=(.*)/.exec(strip(stripPath))?.[1].trim() ?? '';
  return line ? line.split('|') : [];
}

describe.skipIf(!pythonAvailable)('pof_bvh_blender filmstrip tiles', () => {
  it.each(['/o/strip.png', '/o/strip.PNG', '/o/strip', '/o/a.png.d/strip'])('%s writes six distinct tile files', (strip) => {
    const t = tiles(strip);
    expect(t).toHaveLength(6);
    expect(new Set(t).size).toBe(6);
  });

  it('samples the clip, not the longer scene range the importer leaves behind', () => {
    const frames = (/FRAMES=(.*)/.exec(strip('/o/strip.png'))?.[1] ?? '').trim().split(',').map(Number);
    expect(frames).toHaveLength(6);
    expect(frames[0]).toBe(1);
    expect(frames[5]).toBe(24);
  });

  it('keeps the historical name for an ordinary .png path', () => {
    expect(tiles('/o/strip.png')[0]).toBe('/o/strip_0.png');
  });

  it('does not rewrite a .png earlier in a directory name', () => {
    expect(tiles('/o/a.png.d/strip.png')[0]).toBe('/o/a.png.d/strip_0.png');
  });
});
