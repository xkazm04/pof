import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ktxArgs, locateKtx, type TextureJob } from '../src/index.ts';

const JOB: Omit<TextureJob, 'image'> = { role: 'baseColor', channels: 'rgb', supercompression: 'none', gutter: 0 };
const job = (o: Partial<Omit<TextureJob, 'image'>>): Omit<TextureJob, 'image'> => ({ ...JOB, ...o });
const after = (args: string[], flag: string): string | undefined => {
  const i = args.indexOf(flag);
  return i < 0 ? undefined : args[i + 1];
};

describe('locateKtx', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pof-ktxtool-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const toolsJson = async (ktx: unknown): Promise<string> => {
    const p = join(dir, 'tools.json');
    await writeFile(p, JSON.stringify({ ktx }));
    return p;
  };

  it('fails naming the pinned version and the install instruction when the executable is missing', async () => {
    const r = await locateKtx(await toolsJson({ version: '4.4.2', path: join(dir, 'nope', 'ktx.exe'), sha256: 'ab'.repeat(32) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.detail).toContain('4.4.2');
    expect(r.detail).toContain('missing');
    expect(r.detail).toContain('KTX-Software-4.4.2-Windows-x64.exe');
    expect(r.detail).toContain('https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2');
    expect(r.detail).toContain('tools.json');
  });

  it('fails when --version does not report the pinned version, quoting what it printed', async () => {
    // node prints its own version (v24.x) for --version: an executable that is not ktx 4.4.2.
    const r = await locateKtx(await toolsJson({ version: '4.4.2', path: process.execPath, sha256: 'ab'.repeat(32) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.detail).toContain('4.4.2');
    expect(r.detail).toContain(process.version);
  });

  it('fails when tools.json is missing or has no ktx entry', async () => {
    const missing = await locateKtx(join(dir, 'absent.json'));
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.detail).toContain('4.4.2');
    const empty = await locateKtx(await toolsJson(undefined));
    expect(empty.ok).toBe(false);
  });
});

describe('ktxArgs', () => {
  it('uses an sRGB format and transfer for baseColor and emissive, linear for the data roles', () => {
    const base = ktxArgs(job({ role: 'baseColor' }), 'in.png', 'out.ktx2');
    expect(after(base, '--format')).toBe('R8G8B8_SRGB');
    expect(after(base, '--assign-tf')).toBe('srgb');
    expect(after(ktxArgs(job({ role: 'emissive', channels: 'rgba' }), 'i', 'o'), '--format')).toBe('R8G8B8A8_SRGB');
    const normal = ktxArgs(job({ role: 'normal' }), 'in.png', 'out.ktx2');
    expect(after(normal, '--format')).toBe('R8G8B8_UNORM');
    expect(after(normal, '--assign-tf')).toBe('linear');
    expect(after(ktxArgs(job({ role: 'orm', channels: 'rgba' }), 'i', 'o'), '--format')).toBe('R8G8B8A8_UNORM');
    expect(after(ktxArgs(job({ role: 'light' }), 'i', 'o'), '--assign-tf')).toBe('linear');
  });

  it('always yields UASTC at quality 2, a generated mip chain and one thread, never RDO', () => {
    const a = ktxArgs(job({}), 'in.png', 'out.ktx2');
    expect(a[0]).toBe('create');
    expect(after(a, '--encode')).toBe('uastc');
    expect(after(a, '--uastc-quality')).toBe('2');
    expect(a).toContain('--generate-mipmap');
    expect(after(a, '--threads')).toBe('1');
    expect(a.some((s) => s.includes('rdo'))).toBe(false);
  });

  it('asks for zstd level 3 only when supercompression is zstd', () => {
    expect(ktxArgs(job({ supercompression: 'none' }), 'i', 'o')).not.toContain('--zstd');
    expect(after(ktxArgs(job({ supercompression: 'zstd' }), 'i', 'o'), '--zstd')).toBe('3');
  });

  it('ends with the input then the output path', () => {
    const a = ktxArgs(job({ supercompression: 'zstd' }), 'C:/t/in.png', 'C:/t/out.ktx2');
    expect(a.slice(-2)).toEqual(['C:/t/in.png', 'C:/t/out.ktx2']);
  });
});
