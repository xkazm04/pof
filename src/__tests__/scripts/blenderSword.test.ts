import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { BLENDER_FAKES, pythonAvailable, runPy } from './visualGenPyHarness';

const SCRIPT = join(process.cwd(), 'tools', 'asset-gen', 'blender_sword.py');

/** Runs the generator on fake Blender modules; `P` is what the sword was built from, `exported` whether it wrote a file. */
function sword(argv: string[]) {
  const run = runPy(['-c', [
    BLENDER_FAKES,
    'import json',
    `ns = load(${JSON.stringify(SCRIPT)}, ${JSON.stringify(argv)})`,
    'print("RESULT " + json.dumps({"P": ns["P"], "exported": bpy.ops.export_scene.fbx.called}))',
  ].join('\n')]);
  const line = run.stdout.split('\n').find((l) => l.startsWith('RESULT '));
  return { ...run, result: line ? JSON.parse(line.slice(7)) as { P: Record<string, number | number[]>; exported: boolean } : null };
}

describe.skipIf(!pythonAvailable)('blender_sword.py parameters', () => {
  it('takes a colour as the rgb its usage text asks for', () => {
    const { result } = sword(['--out', 'x.fbx', '--params', '{"col_blade": [0.1, 0.2, 0.3], "blade_len": 1.1}']);
    // Blender's Base Color holds four numbers and refuses three.
    expect(result?.P.col_blade).toEqual([0.1, 0.2, 0.3, 1]);
    expect(result?.P.blade_len).toBe(1.1);
    expect(result?.exported).toBe(true);
  }, 60_000);

  it.each([
    ['a misspelt parameter', ['--out', 'x.fbx', '--params', '{"blade_length": 1.1}'], /blade_length.*blade_len/],
    ['a colour that is not one', ['--out', 'x.fbx', '--params', '{"col_grip": "red"}'], /col_grip/],
    ['a size that is not above zero', ['--out', 'x.fbx', '--params', '{"grip_len": 0}'], /grip_len/],
    ['a guard with no room for its wings', ['--out', 'x.fbx', '--params', '{"guard_span": 0.1}'], /guard_span/],
    ['no output file', ['--params', '{}'], /--out/],
    ['a misspelt flag', ['--out', 'x.fbx', '--param', '{}'], /--param/],
  ])('refuses %s instead of building the default sword', (_what, argv, says) => {
    const { result, stdout, stderr } = sword(argv);
    expect(result?.exported).toBe(false);
    expect(stdout + stderr).toMatch(says);
  }, 60_000);
});
