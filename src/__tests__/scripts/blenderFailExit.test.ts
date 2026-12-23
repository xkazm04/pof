// @vitest-environment node
/** A Blender script that prints an error marker exits non-zero, so a person or a shell script
 *  running it by hand is not told that a refused run worked. The app reads the marker first. */
import { describe, it, expect } from 'vitest';
import { BLENDER_FAKES, pythonAvailable, runPy, scriptPath, tempTree } from '@/__tests__/scripts/visualGenPyHarness';

const dir = tempTree({ 'keep.txt': '' }).replace(/\\/g, '/');
const CASES = [
  { file: 'pof_fbx_convert.py', marker: 'POF_FBXCONV_ERROR=', args: ['--input', `${dir}/nope.fbx`, '--output', `${dir}/o.glb`] },
  { file: 'pof_mesh_split.py', marker: 'POF_MESHSPLIT_ERROR=', args: ['--input', `${dir}/nope.glb`, '--output-dir', dir, '--prefix', 'p'] },
  { file: 'pof_mesh_views.py', marker: 'POF_VIEWS_ERROR=', args: [`${dir}/nope.glb`, dir] },
  { file: 'pof_mesh_finish.py', marker: 'POF_MESHFINISH_ERROR=', args: ['--input', `${dir}/nope.glb`, '--output', `${dir}/o.glb`] },
];

describe.skipIf(!pythonAvailable).each(CASES)('$file', ({ file, marker, args }) => {
  it('a refused run prints its marker and exits 1', () => {
    const r = runPy(['-c', `${BLENDER_FAKES}${[
      `sys.argv = ["blender", "--", ${args.map((a) => JSON.stringify(a)).join(', ')}]`,
      `path = ${JSON.stringify(scriptPath(file))}`,
      'exec(compile(open(path, encoding="utf-8").read(), path, "exec"), {"__name__": "__main__", "__file__": path})',
    ].join('\n')}`]);
    expect(r.stdout).toContain(marker);
    expect(r.status).toBe(1);
  });
});
