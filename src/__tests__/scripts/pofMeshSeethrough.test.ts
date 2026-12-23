// @vitest-environment node
/**
 * pof_mesh_seethrough.py over a fake bpy (`python -I`, no Blender).
 */
import { describe, it, expect } from 'vitest';
import { BLENDER_FAKES, numpySite, runPy, scriptPath, tempTree } from '@/__tests__/scripts/visualGenPyHarness';

/** Every rendered pixel, RGBA: a grey front face, or an empty film. */
const GREY = '[0.5, 0.5, 0.5, 1.0]';
const EMPTY = '[0.0, 0.0, 0.0, 0.0]';

interface Rig { bones?: string[]; extra?: string[]; pixel?: string; sizeM?: number; armature?: boolean }

/** A fake character of `sizeM`, run to the end of the script; stdout ends with CLIP= and the exit code is the script's. */
function seethrough({ bones = UE, extra = [], pixel = GREY, sizeM = 2, armature = true }: Rig) {
  const dir = tempTree({ 'keep.txt': '' }).replace(/\\/g, '/');
  const body = [
    'class V(list):',
    '    def __add__(s, o): return V(a + b for a, b in zip(s, o))',
    '    def __sub__(s, o): return V(a - b for a, b in zip(s, o))',
    '    def __mul__(s, k): return V(a * k for a in s)',
    '    def __truediv__(s, k): return V(a / k for a in s)',
    '    def normalized(s): return s / (sum(a * a for a in s) ** 0.5)',
    'mu.Vector = V',
    'class World:',
    '    def __matmul__(s, v): return v',
    'class Objects(list):',
    '    new = m.MagicMock()',
    'arm = m.MagicMock(); arm.type = "ARMATURE"',
    `arm.pose.bones = {b: m.MagicMock() for b in ${JSON.stringify(bones)}}`,
    `mesh = m.MagicMock(); mesh.type = "MESH"; mesh.name = "body"; mesh.matrix_world = World(); h = ${sizeM}`,
    'mesh.bound_box = [(x, y, z) for x in (0, h / 4) for y in (0, h / 4) for z in (0, h)]',
    'class Bones(dict):',
    '    def __iter__(s): return iter(s.values())',
    '    def __contains__(s, k): return dict.__contains__(s, k)',
    'arm.pose.bones = Bones(arm.pose.bones)',
    `bpy.data.objects = Objects([${armature ? 'arm, ' : ''}mesh])`,
    `bpy.data.images.load.return_value.pixels.foreach_get = lambda buf: buf.reshape(-1, 4).__setitem__(slice(None), ${pixel})`,
    'cam = bpy.data.cameras.new.return_value; cam.clip_start = 0.1; cam.clip_end = 100.0',
    `path = ${JSON.stringify(scriptPath('pof_mesh_seethrough.py'))}`,
    `sys.argv = ["blender", "--", ${[dir, ...extra].map((e) => JSON.stringify(e)).join(', ')}]`,
    'try:',
    '    exec(compile(open(path, encoding="utf-8").read(), path, "exec"), {"__name__": "__main__", "__file__": path})',
    'finally:',
    '    print("CLIP=%s,%s" % (cam.clip_start, cam.clip_end))',
  ].join('\n');
  return runPy(['-c', `${BLENDER_FAKES}${body}`]);
}

const UE = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'];

describe.skipIf(!numpySite)('pof_mesh_seethrough.py (needs python with numpy)', () => {
  it('refuses a skeleton the pose sweep cannot move, instead of sweeping nothing', () => {
    const r = seethrough({ bones: ['mixamorig:Hips', 'mixamorig:Spine'] });
    expect(r.stdout).toContain('POF_SEETHROUGH_ERROR=');
    expect(r.stdout).not.toContain('POF_SEETHROUGH_VIEWS=');
    expect(r.status).toBe(1);
  });

  it('control: a closed UE-mannequin character measures 0 and exits 0', () => {
    const r = seethrough({ extra: ['--quick'] });
    expect(r.stdout).toContain('POF_SEETHROUGH_VIEWS=6');
    expect(r.stdout).toContain('POF_SEETHROUGH_REST_MAX=0.00000');
    expect(r.stdout).not.toContain('POF_SEETHROUGH_ERROR=');
    expect(r.status).toBe(0);
  });

  it('--quick renders only the rest pose, so it does not need the bones', () => {
    expect(seethrough({ bones: ['mixamorig:Hips'], extra: ['--quick'] }).stdout).not.toContain('POF_SEETHROUGH_ERROR=');
  });

  it('a view with nothing in it is an error, not a character with no holes', () => {
    const r = seethrough({ extra: ['--quick'], pixel: EMPTY });
    expect(r.stdout).toContain('POF_SEETHROUGH_ERROR=6 of 6 views are blank');
    expect(r.stdout).not.toContain('POF_SEETHROUGH_REST_MAX=');
    expect(r.status).toBe(1);
  });

  it('a file with no armature says so', () => {
    const r = seethrough({ armature: false });
    expect(r.stdout).toContain('POF_SEETHROUGH_ERROR=no armature');
    expect(r.status).toBe(1);
  });

  it.each([0.03, 2, 180])('the camera range holds a character %s units tall', (sizeM) => {
    const [near, far] = (/CLIP=(.*)/.exec(seethrough({ extra: ['--quick'], sizeM }).stdout)?.[1] ?? '').split(',').map(Number);
    expect(near).toBeLessThan(sizeM * 2);
    expect(far).toBeGreaterThan(sizeM * 4);
  });
});
