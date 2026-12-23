// @vitest-environment node
/**
 * A finished Qwen picture is paid for the moment DashScope answers with its url. The download
 * gets three tries, and an empty body or an error page is never saved as the picture.
 */
import { describe, it, expect, vi } from 'vitest';
import { runQwenImage } from '@/lib/visual-gen/qwen-image-runner';
import { generateTwoDImage } from '@/lib/visual-gen/image-providers';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PAGE = [...Buffer.from('\n<!DOCTYPE html><title>502</title>')];
type Step = number[] | 'drop';

function run(downloads: Step[]) {
  let paid = 0; let n = 0;
  const writeFile = vi.fn(async (_p: string, _d: Uint8Array) => {});
  const fetchFn = vi.fn(async (_url: string, init?: { method?: string }) => {
    if (init?.method === 'POST') { paid++; return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/x.png' }] } }] } })); }
    const step = downloads[Math.min(n++, downloads.length - 1)];
    if (step === 'drop') throw new TypeError('fetch failed');
    return new Response(new Uint8Array(step));
  });
  const result = runQwenImage({ prompt: 'p', outputPath: 'o/x.png', apiKey: 'k' }, { fetch: fetchFn as unknown as typeof fetch, writeFile, sleep: async () => {} });
  return { result, writeFile, paid: () => paid, downloads: () => n };
}

describe('the Qwen download', () => {
  it.each([['an empty body', []], ['an error page', PAGE]] as const)('never saves %s as the picture', async (_name, body) => {
    const t = run([body as number[]]);
    const r = await t.result;
    expect(r).toMatchObject({ ok: false, imageUrl: 'https://cdn.example/x.png' });
    expect(r.error).toMatch(/image download failed/);
    expect(t.writeFile).not.toHaveBeenCalled();
    expect(t.paid()).toBe(1);
  });

  it('tries again after a dropped connection, without buying a second picture', async () => {
    const t = run(['drop', PNG]);
    expect(await t.result).toMatchObject({ ok: true });
    expect([t.paid(), t.downloads()]).toEqual([1, 2]);
  });
});

it('a Leonardo result that is an error page is not saved as a picture either', async () => {
  const writeFile = vi.fn(async () => {});
  const r = await generateTwoDImage({ prompt: 'a key', providerId: 'leonardo' }, {
    env: { LEONARDO_API_KEY: 'k' }, outDir: '/out', writeFile,
    leonardo: async () => ({ imageUrl: 'https://cdn.example/l.png', generationId: 'g', imageBase64: Buffer.from(PAGE).toString('base64') }),
  });
  expect(r.ok).toBe(false);
  expect(r.sourceUrl).toBe('https://cdn.example/l.png');
  expect(writeFile).not.toHaveBeenCalled();
});
