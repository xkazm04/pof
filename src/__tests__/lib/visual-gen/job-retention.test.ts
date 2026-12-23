// @vitest-environment node
/** Every job store in this folder forgets its oldest finished jobs, and never one that still runs. */
import { describe, it, expect, vi } from 'vitest';
import { startMeshFinishJob, getMeshFinishJob } from '@/lib/visual-gen/mesh-finish-job-store';
import { startUeImportJob, getUeImportJob } from '@/lib/visual-gen/ue-import-job-store';
import { startStyleDnaJob, getStyleDnaJob } from '@/lib/visual-gen/style-dna-job-store';
import { startViewGateJob, getViewGateJob } from '@/lib/visual-gen/view-gate-job-store';

const never = () => new Promise<never>(() => {});
const fail = async () => ({ ok: false as const, error: 'stub' });
type Start = (hang: boolean) => string;

const stores: [string, Start, (id: string) => { status: string } | undefined][] = [
  ['mesh finish', (hang) => startMeshFinishJob({ highPolyPath: 'a.glb', outputPath: 'b.glb' }, undefined, hang ? never : async () => ({ ok: false, durationMs: 0, error: 'stub' })), getMeshFinishJob],
  ['Unreal import', (hang) => startUeImportJob({ glbPath: 'a.glb', use: 'prop' as never }, { critic: fail, importer: (hang ? never : fail) as never }), getUeImportJob],
  ['style', (hang) => startStyleDnaJob({ images: [] }, { distil: hang ? never : fail }), getStyleDnaJob],
  ['view gate', (hang) => startViewGateJob({ members: [{ meshPath: 'a.glb' }], outDir: '/o' }, { render: hang ? never : async () => ({ ok: false, error: 'stub', views: [] }) }), getViewGateJob],
];

describe('finished jobs', () => {
  it.each(stores)('the %s store keeps the newest 200 and every running one', async (_name, start, get) => {
    const running = start(true);
    const ids: string[] = [];
    for (let i = 0; i < 205; i++) ids.push(start(false));
    await vi.waitFor(() => expect(get(ids[204])?.status).toBe('error'));
    const last = start(false);
    expect(get(ids[0])).toBeUndefined();
    expect(get(running)?.status).toBe('running');
    expect(get(ids[204])).toBeDefined();
    expect(get(last)).toBeDefined();
  });
});
