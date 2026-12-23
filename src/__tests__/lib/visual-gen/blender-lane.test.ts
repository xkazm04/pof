// @vitest-environment node
/** Every headless Blender run goes through one queue: two at a time, and the clock starts with the run. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ running: 0, peak: 0, limits: [] as number[], end: [] as (() => void)[] }));
vi.mock('@/lib/visual-gen/local-process', async (orig) => ({
  ...(await orig<typeof import('@/lib/visual-gen/local-process')>()),
  runLocalProcess: vi.fn((_c: string, _a: string[], o: { timeoutMs: number }) => {
    h.running++; h.peak = Math.max(h.peak, h.running); h.limits.push(o.timeoutMs);
    return new Promise((resolve) => h.end.push(() => { h.running--; resolve({ stdout: '', code: 1 }); }));
  }),
}));

import { runMeshFinish } from '@/lib/visual-gen/mesh-finish';
import { runMeshViews } from '@/lib/visual-gen/mesh-views';
import { runMeshSplit } from '@/lib/visual-gen/mesh-split';
import { runFbxConvert } from '@/lib/visual-gen/fbx-convert';

const deps = { fileExists: () => true, env: { POF_BLENDER: 'blender.exe' }, mtimeMs: () => undefined };
beforeEach(() => { h.running = 0; h.peak = 0; h.limits = []; h.end = []; });

describe('headless Blender runs', () => {
  it('never run more than two at once, whichever runner asked, and all finish', async () => {
    const all = Promise.all([
      runMeshFinish({ highPolyPath: 'a.glb', outputPath: 'o/a.glb' }, deps),
      runMeshViews({ meshPath: 'b.glb', outDir: 'o/b' }, deps),
      runMeshSplit({ inputPath: 'c.glb', outputDir: 'o/c', prefix: 'c' }, deps),
      runFbxConvert({ inputPath: 'd.fbx', outputPath: 'o/d.glb' }, deps),
      runMeshFinish({ highPolyPath: 'e.glb', outputPath: 'o/e.glb' }, deps),
    ]);
    let ended = 0;
    while (ended < 5) {
      await vi.waitFor(() => expect(h.end.length).toBeGreaterThan(ended));
      await new Promise((r) => setTimeout(r, 5));
      h.end[ended++]();
    }
    await all;
    expect(h.peak).toBe(2);
    expect(h.limits).toHaveLength(5);
  });
});
