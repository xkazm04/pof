// @vitest-environment node
/**
 * A finished Leonardo generation is paid for, and PoF deletes it right after the download.
 * So one dropped connection may not decide: the download gets three tries, an empty body is
 * an error, and a delete that fails never costs the caller the bytes it already holds.
 *
 * fetch is stubbed entirely: nothing reaches Leonardo.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateImage, generateTextureOn3DModel, generateVideoFromPrompt, upscaleImage } from '@/lib/leonardo';

const CDN = 'https://cdn.leonardo.ai/';
const FAST = { pollIntervalMs: 1, maxPollAttempts: 3 };
const BYTES = [1, 2, 3, 4];

interface Plan { downloads?: (number[] | 'drop' | number)[]; dropDelete?: boolean }

function install({ downloads = [], dropDelete = false }: Plan) {
  const seen = { downloads: 0, deletes: 0 };
  let v2 = 0;
  const reply = (body: unknown, bytes: number[] = BYTES, status = 200) => ({
    ok: status < 400, status,
    json: async () => body, text: async () => JSON.stringify(body),
    arrayBuffer: async () => new Uint8Array(bytes).buffer,
  });
  globalThis.fetch = vi.fn(async (url: string, init?: { method?: string }) => {
    const method = init?.method ?? 'GET';
    if (method === 'DELETE') {
      seen.deletes++;
      if (dropDelete) throw new TypeError('fetch failed');
      return reply({});
    }
    if (url.startsWith(CDN)) {
      const step = downloads[seen.downloads++] ?? BYTES;
      if (step === 'drop') throw new TypeError('fetch failed');
      return typeof step === 'number' ? reply({}, [], step) : reply({}, step);
    }
    if (method === 'POST') {
      if (url.includes('/variations/')) return reply({ universalUpscaler: { id: 'var-1' } });
      return url.includes('/v2/') ? reply({ generate: { generationId: `v2-${++v2}` } }) : reply({ sdGenerationJob: { generationId: 'gen-1' } });
    }
    if (url.includes('/variations/')) return reply({ generated_image_variation_generic: [{ status: 'COMPLETE', url: `${CDN}v.png` }] });
    return reply({ generations_by_pk: { status: 'COMPLETE', generated_images: [{ id: 'i', url: `${CDN}x.png`, motionMP4URL: `${CDN}x.mp4` }] } });
  }) as unknown as typeof fetch;
  return seen;
}

const b64 = Buffer.from(BYTES).toString('base64');

beforeEach(() => { process.env.LEONARDO_API_KEY = 'test-key'; });
afterEach(() => { vi.restoreAllMocks(); });

describe('a paid Leonardo result survives a dropped connection', () => {
  it.each([['a dropped connection', 'drop'], ['a 503', 503], ['an empty body', []]] as const)(
    'the image is downloaded again after %s', async (_name, first) => {
      const seen = install({ downloads: [first as number[] | 'drop' | number] });
      const res = await generateImage('wall', { pollIntervalMs: 1 });
      expect(res.imageBase64).toBe(b64);
      expect(seen).toEqual({ downloads: 2, deletes: 1 });
    });

  it('the upscale is downloaded again too', async () => {
    const seen = install({ downloads: ['drop'] });
    const res = await upscaleImage('img-1', 'GENERAL', FAST);
    expect(res.imageBase64).toBe(b64);
    expect(seen.downloads).toBe(2);
  });

  it('three empty bodies are an error, never an empty image', async () => {
    const seen = install({ downloads: [[], [], []] });
    await expect(generateImage('wall', { pollIntervalMs: 1 })).rejects.toThrow(/download failed.*empty/i);
    expect(seen).toEqual({ downloads: 3, deletes: 1 });
  });
});

describe('a delete that fails never costs the paid result', () => {
  it('generateImage still returns the bytes', async () => {
    install({ dropDelete: true });
    await expect(generateImage('wall', { pollIntervalMs: 1 })).resolves.toMatchObject({ imageBase64: b64 });
  });

  it('a 3D texture job still gives its maps when the model delete drops', async () => {
    globalThis.fetch = vi.fn(async (url: string, init?: { method?: string }) => {
      const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
      if (init?.method === 'DELETE') throw new TypeError('fetch failed');
      if (url.endsWith('/models-3d/upload')) return reply({ uploadModelAsset: { modelId: 'm-1', modelUrl: 'https://s3/x', modelFields: '{}' } });
      if (url.endsWith('/generations-texture')) return reply({ textureGenerationJob: { id: 'j-1' } });
      return reply({ texture_generation: { status: 'COMPLETE', albedo: 'https://cdn/albedo.png' } });
    }) as unknown as typeof fetch;
    await expect(generateTextureOn3DModel({ objBytes: new Uint8Array([1]), prompt: 'stone', pollIntervalMs: 1 }))
      .resolves.toMatchObject({ albedoUrl: 'https://cdn/albedo.png' });
  });

  it('generateVideoFromPrompt still returns the clip', async () => {
    install({ dropDelete: true });
    await expect(generateVideoFromPrompt('swing', FAST)).resolves.toMatchObject({ videoBase64: b64 });
  });
});
