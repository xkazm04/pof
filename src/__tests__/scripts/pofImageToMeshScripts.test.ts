// @vitest-environment node
/**
 * The local image-to-mesh scripts, run with `python -I` over fake packages.
 * FAKES ONLY: no torch, no model, no GPU.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { pythonAvailable, runPy, scriptPath, tempTree } from '@/__tests__/scripts/visualGenPyHarness';

/** The fake generator dies the way a native CUDA fault does: at once, without flushing. */
const DIE = 'import os\ndef die(*a, **k):\n    os._exit(9)\n';
const OBJ = 'class _O:\n    def __call__(self, *a, **k):\n        return self\n    def __getattr__(self, n):\n        return self\n';
const IMG = 'class _I:\n    def convert(self, m):\n        return self\ndef open(p):\n    return _I()\n';
const TORCH = 'class cuda:\n    @staticmethod\n    def is_available():\n        return False\nfloat32 = None\n';

const FAKES: Record<string, string> = {
  'torch.py': TORCH,
  'numpy.py': '',
  'o_voxel.py': '',
  'rembg.py': '',
  'PIL/__init__.py': '',
  'PIL/Image.py': IMG,
  'trellis2/__init__.py': '',
  'trellis2/pipelines.py': `${DIE}${OBJ}class Trellis2ImageTo3DPipeline:\n    @staticmethod\n    def from_pretrained(m):\n        return Trellis2ImageTo3DPipeline()\n    def cuda(self):\n        pass\n    run = die\n`,
  'hy3dgen/__init__.py': '',
  'hy3dgen/shapegen.py': `${DIE}class Hunyuan3DDiTFlowMatchingPipeline:\n    @staticmethod\n    def from_pretrained(m):\n        return Hunyuan3DDiTFlowMatchingPipeline()\n    __call__ = die\n`,
  'hy3dgen/rembg.py': 'class BackgroundRemover:\n    def __call__(self, i):\n        return i\n',
  'tsr/__init__.py': '',
  'tsr/system.py': `${DIE}class TSR:\n    from_pretrained = staticmethod(die)\n`,
  'tsr/utils.py': 'remove_background = resize_foreground = None\n',
};

const CASES = [
  { script: 'pof_trellis.py', root: '--trellis-root', extra: [] as string[], progress: 'POF_T2_LOAD_S=', error: 'POF_T2_ERROR=' },
  { script: 'pof_hunyuan.py', root: '--hunyuan-root', extra: [] as string[], progress: 'POF_HY3D_LOAD_S=', error: 'POF_HY3D_ERROR=' },
  { script: 'pof_triposr.py', root: '--triposr-root', extra: ['--no-remove-bg'], progress: 'POF_TRIPOSR_DEVICE=', error: 'POF_TRIPOSR_ERROR=' },
];

/** Generators that work and hand back a mesh with `faces` faces. */
const mesh = (faces: number) => [
  'class _M:', `    vertices = [0] * 8; faces = [0] * ${faces}; attrs = coords = layout = voxel_size = None`,
  '    def simplify(self, n): pass',
  '    def export(self, p, **k): open(p, "w").write("GLB")',
  '    def scene(self): raise RuntimeError("no window")', '',
].join('\n');
const working = (faces: number): Record<string, string> => ({
  ...FAKES,
  'torch.py': `${TORCH}class no_grad:\n    def __enter__(self): pass\n    def __exit__(self, *a): pass\n`,
  'numpy.py': 'def array(x):\n    return x\n',
  'o_voxel.py': `${mesh(faces)}class postprocess:\n    @staticmethod\n    def to_glb(**k): return _M()\n`,
  'trellis2/pipelines.py': `${mesh(faces)}class Trellis2ImageTo3DPipeline:\n    @staticmethod\n    def from_pretrained(m): return Trellis2ImageTo3DPipeline()\n    def cuda(self): pass\n    def run(self, i): return [_M()]\n`,
  'hy3dgen/shapegen.py': `${mesh(faces)}class Hunyuan3DDiTFlowMatchingPipeline:\n    @staticmethod\n    def from_pretrained(m): return Hunyuan3DDiTFlowMatchingPipeline()\n    def __call__(self, image): return [_M()]\n`,
  'tsr/system.py': `${mesh(faces)}class _R:\n    def set_chunk_size(self, n): pass\nclass TSR:\n    renderer = _R()\n    @staticmethod\n    def from_pretrained(*a, **k): return TSR()\n    def to(self, d): pass\n    def __call__(self, i, device=None): return None\n    def extract_mesh(self, *a, **k): return [_M()]\n`,
});

describe.skipIf(!pythonAvailable).each(CASES)('$script result', ({ script, root, extra, error }) => {
  const generate = (faces: number) => {
    const dir = tempTree({ ...working(faces), 'in.png': 'x' });
    const more = script === 'pof_trellis.py' ? ['--no-preview'] : [];
    const out = join(dir, 'o.glb');
    return { out, r: runPy([scriptPath(script), '--image', join(dir, 'in.png'), '--output', out, root, dir, ...extra, ...more]) };
  };

  it('control: a mesh with faces is written and reported done', () => {
    const { r, out } = generate(12);
    expect(r.stdout).toContain('_DONE=');
    expect(r.status).toBe(0);
    expect(existsSync(out)).toBe(true);
  });

  it('a mesh with no faces is an error, not a finished generation', () => {
    const { r, out } = generate(0);
    expect(r.stdout).not.toContain('_DONE=');
    expect(r.stdout).toContain(`${error}the generated mesh has no faces`);
    expect(r.status).toBe(1);
    expect(existsSync(out)).toBe(false);
  });
});

describe.skipIf(!pythonAvailable).each(CASES)('$script', ({ script, root, extra, progress, error }) => {
  it('progress already printed survives a process that dies without flushing', () => {
    const dir = tempTree({ ...FAKES, 'in.png': 'x' });
    const r = runPy([scriptPath(script), '--image', join(dir, 'in.png'), '--output', join(dir, 'o.glb'), root, dir, ...extra]);
    expect(r.status).toBe(9);
    expect(r.stdout).toContain(progress);
  });

  it('a missing input image is reported before any import or model load', () => {
    // An empty root: if the script reaches `import torch` the error names torch instead.
    const dir = tempTree({ 'empty.txt': '' });
    const r = runPy([scriptPath(script), '--image', join(dir, 'nope.png'), '--output', join(dir, 'o.glb'), root, dir, ...extra]);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`${error}input image not found`);
  });
});
