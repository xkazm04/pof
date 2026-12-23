import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The FBX endpoint takes ONE operator path in (absolute, .fbx, on disk) and writes ONE
 * file out, always under the allow-listed `generated/converted/` — no caller string
 * reaches the output path. A refusal is an answer (200, converted:false), the
 * mesh-split contract; only a malformed request is an error.
 */

const runFbxConvert = vi.fn();
vi.mock('@/lib/visual-gen/fbx-convert', () => ({ runFbxConvert: (...a: unknown[]) => runFbxConvert(...a) }));

const INPUTS = ['C:/in/model.fbx', 'C:/in/m.fbx', 'C:/other/model.fbx'];
/** The disk, in memory: the route writes the source of each GLB beside it. */
const disk = new Map<string, string>();
const slashed = (p: unknown) => String(p).replace(/\\/g, '/');
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  const existsSync = (p: string) => disk.has(slashed(p));
  const mkdirSync = () => undefined;
  const readFileSync = (p: string) => {
    const text = disk.get(slashed(p));
    if (text === undefined) throw new Error(`ENOENT ${p}`);
    return text;
  };
  const writeFileSync = (p: string, text: string) => void disk.set(slashed(p), text);
  const fake = { ...real, existsSync, mkdirSync, readFileSync, writeFileSync };
  return { ...fake, default: fake };
});

async function post(body: unknown) {
  const { POST } = await import('@/app/api/visual-gen/fbx-convert/route');
  const req = new Request('http://localhost/api/visual-gen/fbx-convert', { method: 'POST', body: JSON.stringify(body) });
  return POST(req as never);
}

describe('POST /api/visual-gen/fbx-convert', () => {
  beforeEach(() => {
    runFbxConvert.mockReset();
    disk.clear();
    for (const p of INPUTS) disk.set(p, 'fbx');
  });

  it('keeps two FBX files with one name apart, and lets each replace its own GLB', async () => {
    runFbxConvert.mockImplementation(async (spec: { inputPath: string; outputPath: string }) => {
      disk.set(slashed(spec.outputPath), `mesh of ${spec.inputPath}`);
      return { ok: true, meshes: 1, tris: 12, bytes: 9, durationMs: 1 };
    });
    const nameOf = async (inputPath: string) =>
      ((await (await post({ inputPath })).json()) as { data: { name: string; url: string } }).data;
    const a = await nameOf('C:/in/model.fbx');
    const b = await nameOf('C:/other/model.fbx');
    expect(a.name).toBe('model.glb');
    expect(b.name).not.toBe(a.name);
    expect(b.url).toBe(`/api/visual-gen/asset/${b.name}?dir=converted`);
    const meshes = [...disk].filter(([p]) => p.endsWith('.glb')).map(([, text]) => text).sort();
    expect(meshes).toEqual(['mesh of C:/in/model.fbx', 'mesh of C:/other/model.fbx']);
    expect((await nameOf('C:/in/model.fbx')).name).toBe(a.name);
    expect((await nameOf('C:/other/model.fbx')).name).toBe(b.name);
  });

  it('400s a non-.fbx and a relative path, 404s a missing file — before any spawn', async () => {
    expect((await post({ inputPath: 'C:/in/model.obj' })).status).toBe(400);
    expect((await post({ inputPath: 'relative/m.fbx' })).status).toBe(400);
    expect((await post({ inputPath: 'C:/missing/m.fbx' })).status).toBe(404);
    expect(runFbxConvert).not.toHaveBeenCalled();
  });

  it('ignores a caller outputPath: the output is always generated/converted/<stem>.glb', async () => {
    runFbxConvert.mockResolvedValue({ ok: false, error: 'x', durationMs: 1 });
    await post({ inputPath: 'C:/in/model.fbx', outputPath: 'C:/Windows/x.glb' });
    const spec = runFbxConvert.mock.calls[0][0] as { inputPath: string; outputPath: string; draco?: boolean };
    expect(spec.inputPath).toBe('C:/in/model.fbx');
    expect(spec.outputPath.endsWith('generated/converted/model.glb')).toBe(true);
    expect(spec.outputPath).not.toContain('Windows');
    expect(spec.draco).toBe(false);
  });

  it('answers a converted receipt with a servable URL', async () => {
    runFbxConvert.mockResolvedValue({ ok: true, meshes: 3, tris: 12840, bytes: 4096, output: '/x/m.glb', durationMs: 5 });
    const res = await post({ inputPath: 'C:/in/m.fbx' });
    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.success).toBe(true);
    expect(json.data).toMatchObject({
      converted: true, url: '/api/visual-gen/asset/m.glb?dir=converted', tris: 12840, meshes: 3, bytes: 4096,
    });
  });

  it('answers a refusal as converted:false with its reason (not an error)', async () => {
    runFbxConvert.mockResolvedValue({ ok: false, error: 'the FBX holds no mesh', durationMs: 5 });
    const res = await post({ inputPath: 'C:/in/m.fbx' });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    expect(json.data).toMatchObject({ converted: false, reason: 'the FBX holds no mesh' });
  });
});
