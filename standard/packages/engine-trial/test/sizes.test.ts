import { brotliCompressSync, constants } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BUDGET_BYTES, bundleEntry, measureBytes, sizesMarkdown, totalsOf, type SizesReport } from '../src/sizes.ts';

const brotli11 = (b: Uint8Array): number =>
  brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length;

describe('sizes', () => {
  it('measures raw and Brotli-11 bytes', () => {
    const b = new TextEncoder().encode('poof '.repeat(200));
    expect(measureBytes(b)).toEqual({ rawBytes: 1000, brotliBytes: brotli11(b) });
    expect(measureBytes(b).brotliBytes).toBeLessThan(100);
  });

  it('builds a two-line fixture entry with vite in production and reports its Brotli size', async () => {
    const bundle = await bundleEntry('export const greeting = "hello from the fixture bundle";\nexport const twice = (n) => n * 2;\n');
    expect(bundle.files).toHaveLength(1);
    const [f] = bundle.files;
    const text = new TextDecoder().decode(f.bytes);
    expect(text).toContain('hello from the fixture bundle');
    expect(bundle.rawBytes).toBe(f.bytes.length);
    expect(bundle.brotliBytes).toBe(brotli11(f.bytes));
    expect(bundle.brotliBytes).toBeGreaterThan(0);
  }, 20_000);

  it('sums code and content per executor against the budget, and an unmeasured part leaves the sum unmeasured', () => {
    const part = (brotliBytes: number) => ({ rawBytes: brotliBytes * 3, brotliBytes });
    const r: SizesReport = {
      format: 'pof.trial-sizes/1', at: 'now', commit: 'abc',
      executors: [
        { executor: 'poof', bundle: { ...part(30_000), files: [] }, contains: 'x', leavesOut: 'y' },
        { executor: 'wgpu', bundle: { ...part(20_000), files: [] }, contains: 'x', leavesOut: 'y' },
      ],
      decodeWorker: part(26_000), basisJs: part(20_000), basisWasm: part(200_000),
      kernel: { glue: 'unmeasured', full: 'unmeasured', webgpuOnly: 'unmeasured', hint: 'run npm run trial:kernel' },
      bootstrap: {
        world: 'trial-1km', catalogSha256: 'cafe', blockAligned: 1_000_000, rgba8: 1_100_000,
        documents: { files: [{ name: 'world.json', rawBytes: 6000, brotliBytes: 1000 }, { name: 'catalog.json', rawBytes: 14_000, brotliBytes: 2000 }], rawBytes: 20_000, brotliBytes: 3000 },
      },
    };
    const t = totalsOf(r);
    expect(t.find((x) => x.executor === 'poof')).toEqual({ executor: 'poof', codeBrotli: 276_000, contentBytes: 1_103_000, total: 1_379_000, within: true });
    expect(t.find((x) => x.executor === 'wgpu')).toMatchObject({ codeBrotli: 'unmeasured', total: 'unmeasured', within: 'unmeasured' });
    const md = sizesMarkdown(r);
    expect(md).toContain(`${BUDGET_BYTES.toLocaleString('en-US')}`);
    expect(md).toMatch(/\| wgpu \| unmeasured \| 1,103,000 \| unmeasured \| unmeasured \|/);
    expect(md).toContain('run npm run trial:kernel');
    expect(md).toContain('catalog sha256 cafe');
    expect(md).toContain('| document catalog.json | 14,000 | 2,000 | 2,000 |');
    expect(md).toContain('| bootstrap blobs, rgba8 target | 1,100,000 | (stored compressed) | 1,100,000 |');
    expect(md).toContain('| bootstrap blobs, block-compressed target | 1,000,000 | (stored compressed) | - |');
  });
});
