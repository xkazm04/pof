import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { BUDGET_BYTES, bundleEntry, kernelSizes, measureBytes, sizesMarkdown, totalsOf, type SizesReport } from '../src/sizes.ts';

const brotli11 = (b: Uint8Array): number =>
  brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length;

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
const tempDir = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'pof-sizes-'));
  dirs.push(d);
  return d;
};

const part = (brotliBytes: number) => ({ rawBytes: brotliBytes * 3, brotliBytes });
/** A report whose first frame as built costs 4,200,477 bytes of blobs (as the cooked world's root does) against a planned 1,100,000. */
const report = (over: Partial<SizesReport> = {}): SizesReport => ({
  format: 'pof.trial-sizes/1', at: 'now', commit: 'abc',
  executors: [
    { executor: 'poof', bundle: { ...part(30_000), files: [] }, contains: 'x', leavesOut: 'y' },
    { executor: 'wgpu', bundle: { ...part(20_000), files: [] }, contains: 'x', leavesOut: 'y' },
  ],
  decodeWorker: part(26_000), basisJs: part(20_000), basisWasm: part(200_000),
  kernel: { glue: 'unmeasured', full: 'unmeasured', fullSha256: 'unmeasured', webgpuOnly: 'unmeasured', hint: 'run npm run trial:kernel' },
  bootstrap: {
    world: 'trial-1km', catalogSha256: 'cafe', blockAligned: 1_000_000, rgba8: 1_100_000,
    documents: {
      files: [{ name: 'world.json', rawBytes: 6000, brotliBytes: 1000 }, { name: 'catalog.json', rawBytes: 14_000, brotliBytes: 2000 }, { name: 'shards/1_2.json', rawBytes: 300_000, brotliBytes: 40_000 }],
      rawBytes: 320_000, brotliBytes: 43_000,
    },
  },
  firstFrame: { policy: 'levels-v1', resources: 7, blockAligned: 4_200_477, rgba8: 4_200_477, problems: [] },
  settleDocuments: { count: 48, of: 64, rawBytes: 12_000_000 },
  ...over,
});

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

  it('sums code and content per executor twice: what the runtime loads today, and the planned D11 set', () => {
    const t = totalsOf(report());
    // As built: code 276,000 + world.json and the catalog 3,000 + the root at level 0 4,200,477: over 4 MiB.
    // Planned: code + all three documents 43,000 + the larger D11 figure 1,100,000: within. The planned sum alone hid the first.
    expect(t.find((x) => x.executor === 'poof')).toEqual({
      executor: 'poof', codeBrotli: 276_000,
      asBuilt: { contentBytes: 4_203_477, total: 4_479_477, within: false },
      planned: { contentBytes: 1_143_000, total: 1_419_000, within: true },
    });
    expect(BUDGET_BYTES).toBe(4_194_304);
  });

  it('an unmeasured part leaves its sum unmeasured, never smaller', () => {
    const t = totalsOf(report());
    expect(t.find((x) => x.executor === 'wgpu')).toMatchObject({ codeBrotli: 'unmeasured', asBuilt: { total: 'unmeasured', within: 'unmeasured' }, planned: { total: 'unmeasured', within: 'unmeasured' } });
    const noFirst = totalsOf(report({ firstFrame: { policy: 'levels-v1', resources: 'unmeasured', blockAligned: 'unmeasured', rgba8: 'unmeasured', problems: [] } }));
    expect(noFirst.find((x) => x.executor === 'poof')).toMatchObject({ asBuilt: { contentBytes: 'unmeasured', total: 'unmeasured', within: 'unmeasured' }, planned: { total: 1_419_000 } });
  });

  it('the Markdown says which content the runtime loads, prints both sums and lists what neither contains', () => {
    const md = sizesMarkdown(report());
    expect(sizesMarkdown(report({ dirty: ['standard/a.ts'] }))).toContain('- at: now; commit: abc, with 1 uncommitted path(s) under standard/ (standard/a.ts)\n');
    expect(md).toContain(`${BUDGET_BYTES.toLocaleString('en-US')}`);
    expect(md).toContain('Which content the runtime loads today: the AS-BUILT first-frame content, the root layer at level 0');
    expect(md).toContain('The D11 bootstrap set (the root with capped textures and the spawn cell\'s coarse layer) is PLANNED');
    expect(md).toContain('| poof | 276,000 | 4,203,477 | 4,479,477 | NO | 1,143,000 | 1,419,000 | yes |');
    expect(md).toContain('| wgpu | unmeasured | 4,203,477 | unmeasured | unmeasured | 1,143,000 | unmeasured | unmeasured |');
    expect(md).toContain('run npm run trial:kernel');
    expect(md).toContain('catalog sha256 cafe');
    // The world and the catalog are in both sums; the spawn shard's document only in the planned one.
    expect(md).toContain('| document catalog.json | 14,000 | 2,000 | 2,000 | 2,000 |');
    expect(md).toContain('| document shards/1_2.json | 300,000 | 40,000 | - | 40,000 |');
    expect(md).toContain('| AS BUILT first-frame blobs (7 resources: the root layer at level 0), block-compressed target | 4,200,477 | (stored compressed) | 4,200,477 | - |');
    expect(md).toContain('| PLANNED D11 bootstrap blobs, rgba8 target | 1,100,000 | (stored compressed) | - | 1,100,000 |');
    expect(md).toContain('| PLANNED D11 bootstrap blobs, block-compressed target | 1,000,000 | (stored compressed) | - | - |');
    expect(md).toContain('## What no sum contains');
    for (const s of ['the host page and its services', 'the game\'s own code', 'the further shard documents a settle reads', 'HTTP framing', 'the Brotli a server would have to apply']) expect(md).toContain(s);
    expect(md).toContain('- shard documents a settle at the spawn reads beyond the spawn\'s own: 48 of the catalog\'s 64, 12,000,000 raw bytes in all');
  });
});

describe('the kernel\'s size', () => {
  const wasm = new TextEncoder().encode('\0asm kernel '.repeat(500));
  const sha = createHash('sha256').update(wasm).digest('hex');

  it('is measured from the served file, with its sha256, whatever size.json says', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'poof_kernel.js'), 'export const glue = 1;\n');
    writeFileSync(join(dir, 'poof_kernel_bg.wasm'), wasm);
    // A size.json that names the served build: its own totals are ignored (the file is measured), its WebGPU-only figure is used.
    writeFileSync(join(dir, 'size.json'), JSON.stringify({ rawBytes: 1, brotliBytes: 1, sha256: sha, webgpuOnly: { rawBytes: 708_058, brotliBytes: 117_614 } }));
    const k = kernelSizes(dir);
    expect(k.full).toEqual({ rawBytes: wasm.length, brotliBytes: brotli11(wasm) });
    expect(k.fullSha256).toBe(sha);
    expect(k.glue).toEqual(measureBytes(new TextEncoder().encode('export const glue = 1;\n')));
    expect(k.webgpuOnly).toEqual({ rawBytes: 708_058, brotliBytes: 117_614 });
    expect('note' in k || 'hint' in k).toBe(false);
  });

  it('a size.json of another build is not used: the served wasm is still measured, the WebGPU-only figure is unmeasured and says why', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'poof_kernel.js'), 'x');
    writeFileSync(join(dir, 'poof_kernel_bg.wasm'), wasm);
    writeFileSync(join(dir, 'size.json'), JSON.stringify({ rawBytes: 4_478_545, brotliBytes: 772_299, sha256: 'ab'.repeat(32), webgpuOnly: { rawBytes: 708_058, brotliBytes: 117_614 } }));
    const k = kernelSizes(dir);
    expect(k.full).toEqual({ rawBytes: wasm.length, brotliBytes: brotli11(wasm) });
    expect(k.webgpuOnly).toBe('unmeasured');
    expect(k.note).toBe(`pkg/size.json describes another build (sha256 ${'ab'.repeat(32)}, the served wasm is ${sha}): its WebGPU-only figure is not used`);
  });

  it('without the built kernel every figure is unmeasured, with the build hint; without size.json only the WebGPU-only one is', () => {
    const empty = tempDir();
    expect(kernelSizes(empty)).toEqual({ glue: 'unmeasured', full: 'unmeasured', fullSha256: 'unmeasured', webgpuOnly: 'unmeasured', hint: 'kernel not built: run npm run trial:kernel' });
    const built = tempDir();
    writeFileSync(join(built, 'poof_kernel.js'), 'x');
    writeFileSync(join(built, 'poof_kernel_bg.wasm'), wasm);
    expect(kernelSizes(built)).toMatchObject({ fullSha256: sha, webgpuOnly: 'unmeasured', note: 'pkg/size.json is absent: the WebGPU-only build is unmeasured' });
  });
});
