/** A folder or file named in a request is written only inside generated/ or the UE project. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { startFinish, startView } = vi.hoisted(() => ({ startFinish: vi.fn(() => 'f-1'), startView: vi.fn(() => 'v-1') }));
vi.mock('@/lib/visual-gen/mesh-finish-job-store', () => ({ startMeshFinishJob: startFinish }));
vi.mock('@/lib/visual-gen/view-gate-job-store', () => ({ startViewGateJob: startView }));

import { POST as linearProp } from '@/app/api/visual-gen/linear-prop/route';
import { POST as meshFinish } from '@/app/api/visual-gen/mesh-finish/route';
import { POST as viewGate } from '@/app/api/visual-gen/view-gate/route';

let base = '';
let mesh = '';
const savedProject = process.env.POF_UE_UPROJECT;

beforeEach(() => {
  vi.clearAllMocks();
  base = mkdtempSync(join(tmpdir(), 'pof-write-'));
  mkdirSync(join(base, 'app', 'generated'), { recursive: true });
  mesh = join(base, 'app', 'generated', 'crate.glb');
  writeFileSync(mesh, 'glb');
  vi.spyOn(process, 'cwd').mockReturnValue(join(base, 'app'));
  process.env.POF_UE_UPROJECT = join(base, 'ue', 'Game.uproject');
});
afterEach(() => {
  vi.restoreAllMocks();
  if (savedProject === undefined) delete process.env.POF_UE_UPROJECT; else process.env.POF_UE_UPROJECT = savedProject;
  rmSync(base, { recursive: true, force: true });
});

const send = (handler: (r: NextRequest) => Promise<Response>, body: unknown) =>
  handler(new NextRequest('http://localhost/api/x', { method: 'POST', body: JSON.stringify(body) }));
const ROPE = { from: { x: 0, y: 0, z: 0 }, to: { x: 1, y: 0, z: 0 } };

/** Each route, the target it takes, and whether anything ran. */
const ROUTES = [
  { name: 'linear-prop outDir', at: (dir: string) => send(linearProp, { ...ROPE, outDir: dir }), ran: (dir: string) => existsSync(dir) },
  { name: 'mesh-finish outputPath', at: (dir: string) => send(meshFinish, { highPolyPath: mesh, outputPath: join(dir, 'low.glb') }), ran: (dir: string) => existsSync(dir) || startFinish.mock.calls.length > 0 },
  { name: 'view-gate outDir', at: (dir: string) => send(viewGate, { meshPath: mesh, outDir: dir }), ran: () => startView.mock.calls.length > 0 },
];

describe.each(ROUTES)('$name', ({ at, ran }) => {
  it.each([
    ['another folder', () => join(base, 'elsewhere')],
    ['a climb out of generated', () => `${base}/app/generated/../../elsewhere`],
    ['a folder whose name only starts with generated', () => join(base, 'app', 'generated-old')],
  ])('refuses %s and writes nothing', async (_label, dir) => {
    const res = await at(dir());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/must be inside/);
    expect(ran(dir())).toBe(false);
  });

  it.each([
    ['a folder under generated', () => join(base, 'app', 'generated', 'mine')],
    ['the UE project', () => join(base, 'ue', 'Content', 'Raw')],
  ])('accepts %s', async (_label, dir) => {
    const res = await at(dir());
    expect(res.status).toBeLessThan(300);
    expect(ran(dir())).toBe(true);
  });
});

it('mesh-finish refuses to write over the mesh it is asked to finish', async () => {
  const res = await send(meshFinish, { highPolyPath: mesh, outputPath: join(base, 'app', 'generated', 'x', '..', 'crate.glb') });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/highPolyPath/);
  expect(startFinish).not.toHaveBeenCalled();
});

it('mesh-finish refuses a target that is not a .glb, such as the project file itself', async () => {
  const res = await send(meshFinish, { highPolyPath: mesh, outputPath: join(base, 'ue', 'Game.uproject') });
  expect(res.status).toBe(400);
  expect(startFinish).not.toHaveBeenCalled();
});
