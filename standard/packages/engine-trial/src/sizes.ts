/**
 * `cli.ts phase2 sizes`: what a first load on each executor fetches before the bootstrap set (plan decision D11) is in
 * at the spawn, code and content listed apart and summed per executor against 4,194,304 bytes (4 MiB).
 *
 * Code, as Brotli quality 11 bytes (what a server would send):
 *  - one vite production bundle per executor (`bundleEntry`, minified, the `production` resolve condition as the
 *    harness server uses): the executor and `engine-stream`'s runtime (`createWorldRuntime`, `createMemoryLedger`,
 *    `connectDecodeWorker`, `initDecodeWorker`) with the contract parsers a game needs to read its world. PlayCanvas's
 *    library is inside the PlayCanvas bundle. It leaves out the host page (its chunk service and frame), the game's own
 *    code, the decode worker, the Basis transcoder files and the kernel, which are measured on their own;
 *  - the decode worker (`engine-stream/src/decodeWorker.ts` bundled the same way; meshoptimizer's decoder is inside);
 *  - three's `basis_transcoder.js` and `basis_transcoder.wasm` as served;
 *  - for the wgpu executor only, the kernel: `pkg/poof_kernel.js` measured here and the served wasm from
 *    `standard/kernels/poof-kernel/pkg/size.json` (git-ignored; `unmeasured` with the build hint when absent). The
 *    WebGPU-only build is listed, never summed: it is not served.
 *
 * Content (ruling R35):
 *  - the documents a first load reads: `world.json`, the catalog and the spawn cell's shard document, raw as stored and
 *    Brotli-11 as they would be served; the Brotli figure is summed, as for code;
 *  - the bootstrap blobs: `bootstrapResources` (engine-stream, D11) at the spawn, as stored (blobs are already
 *    compressed: KTX2 with zstd, meshopt), for a block-compressed target (block-aligned levels) and for rgba8; the larger
 *    is summed.
 * The world's catalog sha256 is recorded beside them. This is the D11 bootstrap set, not the whole first settled frame:
 * settling at the spawn then loads the shard documents and the detail around it as well, which are not in the sum.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import { build, type Plugin } from 'vite';
import { bootstrapResources } from '@pof-std/engine-stream';
import { cellAt } from '@pof-std/engine-world';
import type { Measured } from './phase2.ts';
import type { Phase2Executor } from './phase2Report.ts';
import { openReferenceWorld } from './references.ts';

export const BUDGET_BYTES = 4_194_304;
const PACKAGES = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
const KERNEL_PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BASIS_DIR = dirname(createRequire(import.meta.url).resolve('three/examples/jsm/libs/basis/basis_transcoder.js'));
const DECODE_WORKER = `${PACKAGES}engine-stream/src/decodeWorker.ts`;
const ENTRY_ID = 'virtual:pof-size-entry';
const KERNEL_HINT = 'kernel not built: run npm run trial:kernel';

export interface ByteSize { rawBytes: number; brotliBytes: number }
export interface BundleFile { name: string; bytes: Uint8Array }
export interface Bundle extends ByteSize { files: BundleFile[] }

export function measureBytes(b: Uint8Array): ByteSize {
  const brotliBytes = brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length;
  return { rawBytes: b.length, brotliBytes };
}

/**
 * A vite production build (minified, nothing written) of `code` as the entry module, or of the file `entryFile`.
 * Every output file is counted; their bytes are summed raw and Brotli'd one by one.
 */
export async function bundleEntry(code: string | undefined, entryFile?: string): Promise<Bundle> {
  const entry: Plugin = {
    name: 'pof-size-entry',
    resolveId: (id) => (id === ENTRY_ID ? `\0${ENTRY_ID}` : undefined),
    load: (id) => (id === `\0${ENTRY_ID}` ? code : undefined),
  };
  const out = await build({
    configFile: false, logLevel: 'silent', root: PACKAGES, publicDir: false, envDir: false,
    resolve: { conditions: ['module', 'browser', 'production'], alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${PACKAGES}$1/src/index.ts` }] },
    plugins: code === undefined ? [] : [entry],
    build: {
      write: false, minify: true, target: 'es2022', modulePreload: false, reportCompressedSize: false, copyPublicDir: false,
      rolldownOptions: { input: entryFile ?? ENTRY_ID, preserveEntrySignatures: 'strict' },
    },
  });
  const outputs = Array.isArray(out) ? out : [out];
  const files: BundleFile[] = [];
  for (const o of outputs) {
    if (!('output' in o)) throw new Error('bundleEntry: vite answered a watcher, not a build');
    for (const f of o.output) {
      files.push({ name: f.fileName, bytes: f.type === 'chunk' ? new TextEncoder().encode(f.code) : typeof f.source === 'string' ? new TextEncoder().encode(f.source) : f.source });
    }
  }
  let rawBytes = 0;
  let brotliBytes = 0;
  for (const f of files) {
    const m = measureBytes(f.bytes);
    rawBytes += m.rawBytes;
    brotliBytes += m.brotliBytes;
  }
  return { rawBytes, brotliBytes, files };
}

const RUNTIME = `import { createWorldRuntime, createMemoryLedger, connectDecodeWorker, initDecodeWorker } from '@pof-std/engine-stream';
import { parseWorld, parseCatalog, parseCatalogShard } from '@pof-std/contracts';`;
const RUNTIME_NAMES = 'createWorldRuntime, createMemoryLedger, connectDecodeWorker, initDecodeWorker, parseWorld, parseCatalog, parseCatalogShard';

/** Each executor's entry: its factory beside the runtime, all exported so nothing is shaken out. */
export const EXECUTOR_ENTRIES: Record<Phase2Executor, { code: string; contains: string }> = {
  poof: {
    code: `${RUNTIME}\nimport { createPoofExecutor } from '@pof-std/engine-exec-poof';\nexport { createPoofExecutor, ${RUNTIME_NAMES} };\n`,
    contains: 'engine-exec-poof and engine-stream\'s runtime with the contract parsers',
  },
  playcanvas: {
    code: `${RUNTIME}\nimport { createPlayCanvasExecutor } from '@pof-std/engine-exec-playcanvas';\nexport { createPlayCanvasExecutor, ${RUNTIME_NAMES} };\n`,
    contains: 'engine-exec-playcanvas with the PlayCanvas library (production build) inside, and engine-stream\'s runtime with the contract parsers',
  },
  wgpu: {
    code: `${RUNTIME}\nimport { createWgpuExecutor } from '@pof-std/engine-exec-wgpu';\nexport { createWgpuExecutor, ${RUNTIME_NAMES} };\n`,
    contains: 'engine-exec-wgpu (the JavaScript side of the kernel boundary) and engine-stream\'s runtime with the contract parsers',
  },
};
const LEAVES_OUT = 'the host page and its chunk service, the game\'s own code, the decode worker, the Basis transcoder files and the kernel (each measured on its own)';

export interface SizesReport {
  format: 'pof.trial-sizes/1';
  at: string;
  commit: string;
  executors: { executor: Phase2Executor; bundle: Bundle; contains: string; leavesOut: string }[];
  decodeWorker: ByteSize;
  basisJs: ByteSize;
  basisWasm: ByteSize;
  /** `glue` is `pkg/poof_kernel.js`; `full` the served wasm (both backends); `webgpuOnly` a measurement only, never summed. */
  kernel: { glue: Measured<ByteSize>; full: Measured<ByteSize>; webgpuOnly: Measured<ByteSize>; hint?: string };
  /**
   * The content of a first load at the spawn: the documents (each raw and Brotli-11; Brotli summed) and the bootstrap
   * blobs as stored (the larger of block-aligned and rgba8 summed), with the world's catalog sha256.
   */
  bootstrap: {
    world: string;
    catalogSha256: Measured<string>;
    documents: Measured<{ files: ({ name: string } & ByteSize)[]; rawBytes: number; brotliBytes: number }>;
    blockAligned: Measured<number>;
    rgba8: Measured<number>;
  };
}

export interface SizeTotal { executor: Phase2Executor; codeBrotli: Measured<number>; contentBytes: Measured<number>; total: Measured<number>; within: Measured<boolean> }

/** Per executor: code (Brotli) plus content (documents as Brotli, plus the larger bootstrap blob figure as stored) against `BUDGET_BYTES`. */
export function totalsOf(r: SizesReport): SizeTotal[] {
  const b = r.bootstrap;
  const content: Measured<number> = b.blockAligned === 'unmeasured' || b.rgba8 === 'unmeasured' || b.documents === 'unmeasured'
    ? 'unmeasured' : b.documents.brotliBytes + Math.max(b.blockAligned, b.rgba8);
  return r.executors.map((e) => {
    const shared = e.bundle.brotliBytes + r.decodeWorker.brotliBytes + r.basisJs.brotliBytes + r.basisWasm.brotliBytes;
    const codeBrotli: Measured<number> = e.executor !== 'wgpu'
      ? shared
      : r.kernel.glue === 'unmeasured' || r.kernel.full === 'unmeasured' ? 'unmeasured' : shared + r.kernel.glue.brotliBytes + r.kernel.full.brotliBytes;
    const total: Measured<number> = codeBrotli === 'unmeasured' || content === 'unmeasured' ? 'unmeasured' : codeBrotli + content;
    return { executor: e.executor, codeBrotli, contentBytes: content, total, within: total === 'unmeasured' ? 'unmeasured' : total <= BUDGET_BYTES };
  });
}

function kernelSizes(): SizesReport['kernel'] {
  const glueFile = join(KERNEL_PKG, 'poof_kernel.js');
  const sizeFile = join(KERNEL_PKG, 'size.json');
  const glue: Measured<ByteSize> = existsSync(glueFile) ? measureBytes(new Uint8Array(readFileSync(glueFile))) : 'unmeasured';
  if (!existsSync(sizeFile)) return { glue, full: 'unmeasured', webgpuOnly: 'unmeasured', hint: KERNEL_HINT };
  const s = JSON.parse(readFileSync(sizeFile, 'utf8')) as { rawBytes?: unknown; brotliBytes?: unknown; webgpuOnly?: { rawBytes?: unknown; brotliBytes?: unknown } | string };
  const pair = (v: { rawBytes?: unknown; brotliBytes?: unknown } | string | undefined): Measured<ByteSize> =>
    typeof v === 'object' && typeof v.rawBytes === 'number' && typeof v.brotliBytes === 'number' ? { rawBytes: v.rawBytes, brotliBytes: v.brotliBytes } : 'unmeasured';
  const full = pair(s);
  return { glue, full, webgpuOnly: pair(s.webgpuOnly), ...(full === 'unmeasured' || glue === 'unmeasured' ? { hint: KERNEL_HINT } : {}) };
}

async function bootstrapBytes(worldDir: string): Promise<SizesReport['bootstrap']> {
  const name = worldDir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? worldDir;
  if (!existsSync(join(worldDir, 'world.json'))) return { world: name, catalogSha256: 'unmeasured', documents: 'unmeasured', blockAligned: 'unmeasured', rgba8: 'unmeasured' };
  const w = await openReferenceWorld(worldDir);
  const at = cellAt(w.world.grid, w.world.spawn.x, w.world.spawn.z);
  if (at === undefined) throw new Error('sizes: the spawn lies outside the grid');
  const sx = Math.floor(at.x / w.world.grid.shardCells);
  const sz = Math.floor(at.z / w.world.grid.shardCells);
  const shard = await w.shardLoader().load(sx, sz);
  const shardEntry = w.catalog.shards.find((e) => e.x === sx && e.z === sz);
  if (shardEntry === undefined) throw new Error(`sizes: the catalog names no shard (${sx}, ${sz})`);
  const files = ['world.json', w.world.catalog.path, shardEntry.path].map((p) => ({ name: p, ...measureBytes(new Uint8Array(readFileSync(join(worldDir, p)))) }));
  return {
    world: name,
    catalogSha256: w.catalogSha256,
    documents: { files, rawBytes: files.reduce((a, f) => a + f.rawBytes, 0), brotliBytes: files.reduce((a, f) => a + f.brotliBytes, 0) },
    blockAligned: bootstrapResources(w.world, w.catalog, shard, true).bytes,
    rgba8: bootstrapResources(w.world, w.catalog, shard, false).bytes,
  };
}

export async function measureSizes(o: { worldDir: string; at: string; commit: string }): Promise<SizesReport> {
  const executors: SizesReport['executors'] = [];
  for (const executor of ['poof', 'playcanvas', 'wgpu'] as const) {
    const e = EXECUTOR_ENTRIES[executor];
    executors.push({ executor, bundle: await bundleEntry(e.code), contains: e.contains, leavesOut: LEAVES_OUT });
  }
  const worker = await bundleEntry(undefined, DECODE_WORKER);
  return {
    format: 'pof.trial-sizes/1', at: o.at, commit: o.commit, executors,
    decodeWorker: { rawBytes: worker.rawBytes, brotliBytes: worker.brotliBytes },
    basisJs: measureBytes(new Uint8Array(readFileSync(join(BASIS_DIR, 'basis_transcoder.js')))),
    basisWasm: measureBytes(new Uint8Array(readFileSync(join(BASIS_DIR, 'basis_transcoder.wasm')))),
    kernel: kernelSizes(),
    bootstrap: await bootstrapBytes(o.worldDir),
  };
}

const n = (v: Measured<number>): string => (v === 'unmeasured' ? 'unmeasured' : v.toLocaleString('en-US'));
const pairText = (v: Measured<ByteSize>): string => (v === 'unmeasured' ? 'unmeasured | unmeasured' : `${n(v.rawBytes)} | ${n(v.brotliBytes)}`);

export function sizesMarkdown(r: SizesReport): string {
  const out = [
    '# Phase 2: download sizes', '',
    `- at: ${r.at}; commit: ${r.commit}`,
    `- budget per executor: ${BUDGET_BYTES.toLocaleString('en-US')} bytes (code as Brotli-11 plus bootstrap content as fetched)`,
    '', '## Code', '',
    '| part | raw bytes | Brotli-11 bytes | contains |', '| --- | ---: | ---: | --- |',
    ...r.executors.map((e) => `| ${e.executor} bundle | ${n(e.bundle.rawBytes)} | ${n(e.bundle.brotliBytes)} | ${e.contains}; leaves out ${e.leavesOut} |`),
    `| decode worker | ${n(r.decodeWorker.rawBytes)} | ${n(r.decodeWorker.brotliBytes)} | engine-stream's decode worker with meshoptimizer's decoder |`,
    `| basis_transcoder.js | ${n(r.basisJs.rawBytes)} | ${n(r.basisJs.brotliBytes)} | three's Basis transcoder glue, as served |`,
    `| basis_transcoder.wasm | ${n(r.basisWasm.rawBytes)} | ${n(r.basisWasm.brotliBytes)} | the transcoder, as served |`,
    `| kernel glue (poof_kernel.js) | ${pairText(r.kernel.glue)} | wgpu only |`,
    `| kernel wasm, both backends | ${pairText(r.kernel.full)} | wgpu only, served |`,
    `| kernel wasm, WebGPU only | ${pairText(r.kernel.webgpuOnly)} | a measurement only, never served or summed |`,
    ...(r.kernel.hint ? ['', `Kernel: ${r.kernel.hint}.`] : []),
    '', '## Content', '',
    `World ${r.bootstrap.world}, catalog sha256 ${r.bootstrap.catalogSha256}. The first load's documents (summed as Brotli-11, as they would be served) and the D11 bootstrap blobs (\`bootstrapResources\` at the spawn: the root layer and the spawn cell's coarse layer, textures capped as D11 says; summed as stored, since blobs are already compressed). Not included: the further shard documents and the detail a settle at the spawn loads after the bootstrap set.`,
    '',
    '| content | raw bytes | Brotli-11 bytes | summed |', '| --- | ---: | ---: | ---: |',
    ...(r.bootstrap.documents === 'unmeasured' ? ['| documents | unmeasured | unmeasured | unmeasured |'] : r.bootstrap.documents.files.map((f) => `| document ${f.name} | ${n(f.rawBytes)} | ${n(f.brotliBytes)} | ${n(f.brotliBytes)} |`)),
    `| bootstrap blobs, block-compressed target | ${n(r.bootstrap.blockAligned)} | (stored compressed) | ${r.bootstrap.blockAligned !== 'unmeasured' && r.bootstrap.rgba8 !== 'unmeasured' && r.bootstrap.blockAligned >= r.bootstrap.rgba8 ? n(r.bootstrap.blockAligned) : '-'} |`,
    `| bootstrap blobs, rgba8 target | ${n(r.bootstrap.rgba8)} | (stored compressed) | ${r.bootstrap.blockAligned !== 'unmeasured' && r.bootstrap.rgba8 !== 'unmeasured' && r.bootstrap.rgba8 > r.bootstrap.blockAligned ? n(r.bootstrap.rgba8) : '-'} |`,
    '', '## Per executor', '',
    'Code: the executor bundle, the decode worker and the two Basis files (and for wgpu the kernel glue and the served wasm), each as Brotli-11. Content: the documents as Brotli-11 plus the larger bootstrap blob figure as stored.',
    '',
    '| executor | code (Brotli-11) | content | sum | within 4,194,304 |', '| --- | ---: | ---: | ---: | --- |',
    ...totalsOf(r).map((t) => `| ${t.executor} | ${n(t.codeBrotli)} | ${n(t.contentBytes)} | ${n(t.total)} | ${t.within === 'unmeasured' ? 'unmeasured' : t.within ? 'yes' : 'NO'} |`),
  ];
  return `${out.join('\n')}\n`;
}
