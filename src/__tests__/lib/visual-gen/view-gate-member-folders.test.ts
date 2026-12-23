// @vitest-environment node
/** A member's name comes from the request. Its renders stay inside the job's folder, one folder per member. */
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { startViewGateJob, getViewGateJob } from '@/lib/visual-gen/view-gate-job-store';
import type { MeshViewsSpec } from '@/lib/visual-gen/mesh-views';

async function foldersFor(names: string[]) {
  const render = vi.fn(async (_s: MeshViewsSpec) => ({ ok: false, error: 'stub', views: [] }));
  const id = startViewGateJob({ members: names.map((name) => ({ meshPath: '/g/a.glb', name })), outDir: '/out' }, { render });
  await vi.waitFor(() => expect(getViewGateJob(id)?.status).toBe('error'));
  return { id, dirs: render.mock.calls.map((c) => c[0].outDir), names: getViewGateJob(id)!.members.map((m) => m.name) };
}

describe('view gate member folders', () => {
  it.each(['../../../windows/x', '..', 'C:/other/x', 'a/../../../../b', '..\\..\\x'])('keeps %s inside the job folder', async (name) => {
    const { id, dirs, names } = await foldersFor([name]);
    const root = resolve('/out', id);
    expect(resolve(dirs[0]).startsWith(`${root}/`) || resolve(dirs[0]).startsWith(`${root}\\`)).toBe(true);
    expect(names).toEqual([name]); // the report still uses the caller's own name
  });

  it('gives names that differ only in case, or only in odd characters, their own folder', async () => {
    const { dirs } = await foldersFor(['Hilt', 'hilt', 'a b', 'a?b']);
    expect(new Set(dirs.map((d) => d.toLowerCase())).size).toBe(4);
  });
});
