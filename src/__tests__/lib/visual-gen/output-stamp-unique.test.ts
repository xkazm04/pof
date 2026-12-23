// @vitest-environment node
/** Two generations started in the same millisecond must not share an output file. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ specs: [] as { imagePath?: string; outputPath: string }[] }));
vi.mock('node:fs', async (orig) => ({ ...(await orig<typeof import('node:fs')>()), mkdirSync: vi.fn(), writeFileSync: vi.fn() }));
vi.mock('@/lib/visual-gen/triposr-job-store', () => ({ startTriposrJob: (s: { outputPath: string }) => { h.specs.push(s); return `j${h.specs.length}`; }, getTriposrJob: () => undefined }));

import { RUNNER_DISPATCH } from '@/lib/visual-gen/runner-dispatch';
import { generateTwoDImage } from '@/lib/visual-gen/image-providers';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000); });
afterEach(() => { vi.restoreAllMocks(); });

describe('two generations in the same millisecond', () => {
  it('write their own mesh and read their own input image', () => {
    const input = { mode: 'image-to-3d' as const, imageDataUrl: `data:image/png;base64,${PNG}` };
    RUNNER_DISPATCH.triposr.start(input);
    RUNNER_DISPATCH.triposr.start(input);
    expect(new Set(h.specs.map((s) => s.outputPath)).size).toBe(2);
    expect(new Set(h.specs.map((s) => s.imagePath)).size).toBe(2);
    for (const s of h.specs) expect(s.outputPath).toMatch(/generated\/triposr\/\d+\.glb$/);
  });

  it('write their own picture', async () => {
    const run = () => generateTwoDImage({ prompt: 'a key', providerId: 'leonardo' }, {
      env: { LEONARDO_API_KEY: 'k' }, outDir: '/out', writeFile: async () => {},
      leonardo: async () => ({ imageUrl: 'https://cdn.example/l.png', generationId: 'g', imageBase64: PNG }),
    });
    const [a, b] = [await run(), await run()];
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(a.name).not.toBe(b.name);
  });
});
