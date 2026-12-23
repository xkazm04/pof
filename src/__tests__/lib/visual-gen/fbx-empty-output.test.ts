// @vitest-environment node
/** Blender can report a finished export and leave a file with nothing in it. */
import { describe, it, expect } from 'vitest';
import { runFbxConvert } from '@/lib/visual-gen/fbx-convert';

describe('FBX conversion', () => {
  it('a GLB with no bytes is a failed conversion', async () => {
    const r = await runFbxConvert({ inputPath: 'a.fbx', outputPath: 'o/a.glb' }, {
      env: { POF_BLENDER: 'blender.exe' }, fileExists: () => true, now: () => 1000,
      statFile: () => ({ mtimeMs: 2000, size: 0 }),
      run: async () => ({ stdout: 'POF_FBXCONV_MESHES=1\nPOF_FBXCONV_TRIS=12\nPOF_FBXCONV_DONE=o/a.glb\n', code: 0 }),
    });
    expect(r).toMatchObject({ ok: false });
    expect(r.error).toMatch(/empty/);
  });
});
