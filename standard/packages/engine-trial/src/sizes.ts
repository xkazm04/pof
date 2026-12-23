/**
 * `cli.ts phase2 sizes`: what a first load on each executor fetches, code and content listed apart and summed per
 * executor against 4,194,304 bytes (4 MiB), twice: for the content the runtime as built fetches before its first frame,
 * and for the planned D11 bootstrap set, which the runtime does not load today (ruling R38).
 *
 * Code, as Brotli quality 11 bytes (what a server would send):
 *  - one vite production bundle per executor (`bundleEntry`, minified, the `production` resolve condition as the
 *    harness server uses): the executor and `engine-stream`'s runtime (`createWorldRuntime`, `createMemoryLedger`,
 *    `connectDecodeWorker`, `initDecodeWorker`) with the contract parsers a game needs to read its world. PlayCanvas's
 *    library is inside the PlayCanvas bundle. It leaves out the host page (its chunk service and frame), the game's own
 *    code, the decode worker, the Basis transcoder files and the kernel, which are measured on their own;
 *  - the decode worker (`engine-stream/src/decodeWorker.ts` bundled the same way; meshoptimizer's decoder is inside);
 *  - three's `basis_transcoder.js` and `basis_transcoder.wasm` as served;
 *  - for the wgpu executor only, the kernel: `pkg/poof_kernel.js` and `pkg/poof_kernel_bg.wasm`, both measured here from
 *    the files the trial server serves (the wasm with its sha256; `unmeasured` with the build hint when absent). The
 *    build's own `pkg/size.json` is not trusted for them: it is read only for the WebGPU-only build, which is not served
 *    and is listed, never summed, and only when its `sha256` names the served file (else it describes another build).
 *
 * Content:
 *  - the documents: `world.json`, the catalog and the spawn cell's shard document, raw as stored and Brotli-11 as they
 *    would be served. The first frame as built needs the first two (the root is in the catalog); the planned set counts
 *    all three;
 *  - AS BUILT, the first-frame blobs: `firstFrameResources` (engine-stream), the root class of the runtime's own wanted
 *    set with no shard loaded, at the levels the runtime asks for (level 0), costed by the runtime's own fetch rule. It
 *    is what the runtime loads today before it can draw anything;
 *  - PLANNED, the D11 bootstrap blobs: `bootstrapResources` at the spawn (the root layer with capped textures and the
 *    spawn cell's coarse layer). No code path asks for the capped root, and a shard refines atomically, so this set is
 *    a plan, not a load.
 *  Blobs are summed as stored (already compressed: KTX2 with zstd, meshopt), for a block-compressed target and for
 *  rgba8; the larger is summed. `NOT_IN_ANY_SUM` lists what neither sum contains.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import { build, type Plugin } from 'vite';
import { bootstrapResources, firstFrameResources } from '@pof-std/engine-stream';
import { LEVELS_V1, cellAt, shardCounts } from '@pof-std/engine-world';
import type { Measured } from './phase2.ts';
import type { Phase2Executor } from './phase2Report.ts';
import { openReferenceWorld } from './references.ts';
import { codeText } from './report.ts';

export const BUDGET_BYTES = 4_194_304;
const PACKAGES = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
const KERNEL_PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BASIS_DIR = dirname(createRequire(import.meta.url).resolve('three/examples/jsm/libs/basis/basis_transcoder.js'));
const DECODE_WORKER = `${PACKAGES}engine-stream/src/decodeWorker.ts`;
const ENTRY_ID = 'virtual:pof-size-entry';
const KERNEL_HINT = 'kernel not built: run npm run trial:kernel';
/** The documents the first frame as built reads: the world and its catalog (the root layer is in the catalog). */
const FIRST_FRAME_DOCUMENTS = 2;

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

/** What no sum in this report contains. */
export const NOT_IN_ANY_SUM: readonly string[] = [
  'the host page and its services (the chunk, document and reference services, and the frame-side clients): the trial\'s harness, which a game\'s own host replaces',
  'the game\'s own code',
  'the further shard documents a settle reads (counted below, not compressed here), and everything the runtime fetches after its first frame: shard coarse terrain, cell coarse terrain, detail and placements',
  'HTTP framing: one request and its headers per resource (a range request per texture), and the responses\' headers',
  'the Brotli a server would have to apply: the code and document figures assume Brotli quality 11, and the trial server sends them uncompressed',
  'what the runtime starts beside the root while shard documents arrive (up to its request concurrency): the as-built figure is the least a first frame fetches, never the most',
];

export interface SizesReport {
  format: 'pof.trial-sizes/1';
  at: string;
  commit: string;
  /** The paths under `standard/` that differ from `commit`: the bundles are built from the working tree. */
  dirty?: string[] | 'unmeasured';
  executors: { executor: Phase2Executor; bundle: Bundle; contains: string; leavesOut: string }[];
  decodeWorker: ByteSize;
  basisJs: ByteSize;
  basisWasm: ByteSize;
  /**
   * `glue` is `pkg/poof_kernel.js` and `full` the served `pkg/poof_kernel_bg.wasm` (both backends), both measured from
   * the files; `fullSha256` is the wasm's sha256. `webgpuOnly` is a measurement of a build that is not served, read from
   * `pkg/size.json` only when that file's `sha256` names the served wasm; never summed. `note` says why a figure is absent.
   */
  kernel: { glue: Measured<ByteSize>; full: Measured<ByteSize>; fullSha256: Measured<string>; webgpuOnly: Measured<ByteSize>; hint?: string; note?: string };
  /**
   * The PLANNED content of a first load at the spawn (D11), which the runtime does not load today: the documents (each
   * raw and Brotli-11; Brotli summed) and the bootstrap blobs as stored (the larger of block-aligned and rgba8 summed),
   * with the world's catalog sha256.
   */
  bootstrap: {
    world: string;
    catalogSha256: Measured<string>;
    documents: Measured<{ files: ({ name: string } & ByteSize)[]; rawBytes: number; brotliBytes: number }>;
    blockAligned: Measured<number>;
    rgba8: Measured<number>;
  };
  /**
   * The content the runtime AS BUILT fetches before its first frame (`firstFrameResources`: the root class of its own
   * wanted set, at its own levels, by its own fetch rule): blob bytes as stored for a block-compressed target and for
   * rgba8, how many resources that is, and the level policy it was computed for. It reads the first
   * `FIRST_FRAME_DOCUMENTS` of the documents above (the world and its catalog).
   */
  firstFrame: { policy: string; resources: Measured<number>; blockAligned: Measured<number>; rgba8: Measured<number>; problems: string[] };
  /** The other shard documents a settle at the spawn reads (within the policy's coarse radius of the spawn's shard), of the catalog's shards: in no sum, raw bytes as stored. */
  settleDocuments: Measured<{ count: number; of: number; rawBytes: number }>;
}

/** One sum against the budget: code plus documents plus blobs. */
export interface SizeSum { contentBytes: Measured<number>; total: Measured<number>; within: Measured<boolean> }
export interface SizeTotal { executor: Phase2Executor; codeBrotli: Measured<number>; asBuilt: SizeSum; planned: SizeSum }

const larger = (a: Measured<number>, b: Measured<number>): Measured<number> => (a === 'unmeasured' || b === 'unmeasured' ? 'unmeasured' : Math.max(a, b));

/**
 * Per executor: code (Brotli) plus content against `BUDGET_BYTES`, twice. As built: the world and catalog documents (as
 * Brotli) plus the larger first-frame blob figure as stored: what the runtime loads today. Planned: all three documents
 * plus the larger D11 bootstrap blob figure: what D11 intends and the runtime does not load.
 */
export function totalsOf(r: SizesReport): SizeTotal[] {
  const docs = r.bootstrap.documents;
  const sumOf = (files: number | undefined, blobs: Measured<number>): Measured<number> =>
    (docs === 'unmeasured' || blobs === 'unmeasured' ? 'unmeasured' : docs.files.slice(0, files).reduce((a, f) => a + f.brotliBytes, 0) + blobs);
  const asBuiltContent = sumOf(FIRST_FRAME_DOCUMENTS, larger(r.firstFrame.blockAligned, r.firstFrame.rgba8));
  const plannedContent = sumOf(undefined, larger(r.bootstrap.blockAligned, r.bootstrap.rgba8));
  return r.executors.map((e) => {
    const shared = e.bundle.brotliBytes + r.decodeWorker.brotliBytes + r.basisJs.brotliBytes + r.basisWasm.brotliBytes;
    const codeBrotli: Measured<number> = e.executor !== 'wgpu'
      ? shared
      : r.kernel.glue === 'unmeasured' || r.kernel.full === 'unmeasured' ? 'unmeasured' : shared + r.kernel.glue.brotliBytes + r.kernel.full.brotliBytes;
    const sum = (content: Measured<number>): SizeSum => {
      const total: Measured<number> = codeBrotli === 'unmeasured' || content === 'unmeasured' ? 'unmeasured' : codeBrotli + content;
      return { contentBytes: content, total, within: total === 'unmeasured' ? 'unmeasured' : total <= BUDGET_BYTES };
    };
    return { executor: e.executor, codeBrotli, asBuilt: sum(asBuiltContent), planned: sum(plannedContent) };
  });
}

/**
 * The kernel as the trial server serves it, measured from the files in `pkgDir`: the glue and the wasm (raw, Brotli-11
 * and sha256). `size.json` is read for one thing only, the WebGPU-only build (not served, never summed), and only when
 * its `sha256` is the served wasm's: otherwise it describes another build and the figure is `unmeasured`, with a note.
 */
export function kernelSizes(pkgDir: string = KERNEL_PKG): SizesReport['kernel'] {
  const glueFile = join(pkgDir, 'poof_kernel.js');
  const wasmFile = join(pkgDir, 'poof_kernel_bg.wasm');
  const sizeFile = join(pkgDir, 'size.json');
  const glue: Measured<ByteSize> = existsSync(glueFile) ? measureBytes(new Uint8Array(readFileSync(glueFile))) : 'unmeasured';
  if (!existsSync(wasmFile)) return { glue, full: 'unmeasured', fullSha256: 'unmeasured', webgpuOnly: 'unmeasured', hint: KERNEL_HINT };
  const wasm = new Uint8Array(readFileSync(wasmFile));
  const full = measureBytes(wasm);
  const fullSha256 = createHash('sha256').update(wasm).digest('hex');
  let webgpuOnly: Measured<ByteSize> = 'unmeasured';
  let note: string | undefined;
  if (!existsSync(sizeFile)) note = 'pkg/size.json is absent: the WebGPU-only build is unmeasured';
  else {
    try {
      const s = JSON.parse(readFileSync(sizeFile, 'utf8')) as { sha256?: unknown; webgpuOnly?: { rawBytes?: unknown; brotliBytes?: unknown } | string };
      const only = s.webgpuOnly;
      if (s.sha256 !== fullSha256) note = `pkg/size.json describes another build (sha256 ${String(s.sha256)}, the served wasm is ${fullSha256}): its WebGPU-only figure is not used`;
      else if (typeof only === 'object' && typeof only.rawBytes === 'number' && typeof only.brotliBytes === 'number') webgpuOnly = { rawBytes: only.rawBytes, brotliBytes: only.brotliBytes };
      else note = 'pkg/size.json records no WebGPU-only build';
    } catch {
      note = 'pkg/size.json does not parse: the WebGPU-only build is unmeasured';
    }
  }
  return { glue, full, fullSha256, webgpuOnly, ...(glue === 'unmeasured' ? { hint: KERNEL_HINT } : {}), ...(note === undefined ? {} : { note }) };
}

async function contentBytes(worldDir: string): Promise<Pick<SizesReport, 'bootstrap' | 'firstFrame' | 'settleDocuments'>> {
  const name = worldDir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? worldDir;
  const policy = LEVELS_V1;
  if (!existsSync(join(worldDir, 'world.json'))) {
    return {
      bootstrap: { world: name, catalogSha256: 'unmeasured', documents: 'unmeasured', blockAligned: 'unmeasured', rgba8: 'unmeasured' },
      firstFrame: { policy: policy.id, resources: 'unmeasured', blockAligned: 'unmeasured', rgba8: 'unmeasured', problems: [] },
      settleDocuments: 'unmeasured',
    };
  }
  const w = await openReferenceWorld(worldDir);
  const g = w.world.grid;
  const at = cellAt(g, w.world.spawn.x, w.world.spawn.z);
  if (at === undefined) throw new Error('sizes: the spawn lies outside the grid');
  const sx = Math.floor(at.x / g.shardCells);
  const sz = Math.floor(at.z / g.shardCells);
  const shard = await w.shardLoader().load(sx, sz);
  const shardEntry = w.catalog.shards.find((e) => e.x === sx && e.z === sz);
  if (shardEntry === undefined) throw new Error(`sizes: the catalog names no shard (${sx}, ${sz})`);
  // In this order: the first FIRST_FRAME_DOCUMENTS are the ones the first frame as built reads.
  const files = ['world.json', w.world.catalog.path, shardEntry.path].map((p) => ({ name: p, ...measureBytes(new Uint8Array(readFileSync(join(worldDir, p)))) }));
  const block = firstFrameResources(w.world, w.catalog, policy, true);
  const rgba = firstFrameResources(w.world, w.catalog, policy, false);
  // The other shard documents a settle at the spawn reads: every catalog shard within the coarse radius of the spawn's.
  const counts = shardCounts(g);
  const near = w.catalog.shards.filter((e) => Math.max(Math.abs(e.x - sx), Math.abs(e.z - sz)) <= policy.coarseRadiusShards && e.x < counts.x && e.z < counts.z && e !== shardEntry);
  return {
    bootstrap: {
      world: name,
      catalogSha256: w.catalogSha256,
      documents: { files, rawBytes: files.reduce((a, f) => a + f.rawBytes, 0), brotliBytes: files.reduce((a, f) => a + f.brotliBytes, 0) },
      blockAligned: bootstrapResources(w.world, w.catalog, shard, true).bytes,
      rgba8: bootstrapResources(w.world, w.catalog, shard, false).bytes,
    },
    firstFrame: { policy: policy.id, resources: block.resources.size, blockAligned: block.bytes, rgba8: rgba.bytes, problems: [...new Set([...block.problems, ...rgba.problems])] },
    settleDocuments: { count: near.length, of: w.catalog.shards.length, rawBytes: near.reduce((a, e) => a + statSync(join(worldDir, e.path)).size, 0) },
  };
}

export async function measureSizes(o: { worldDir: string; at: string; commit: string; dirty?: string[] | 'unmeasured' }): Promise<SizesReport> {
  const executors: SizesReport['executors'] = [];
  for (const executor of ['poof', 'playcanvas', 'wgpu'] as const) {
    const e = EXECUTOR_ENTRIES[executor];
    executors.push({ executor, bundle: await bundleEntry(e.code), contains: e.contains, leavesOut: LEAVES_OUT });
  }
  const worker = await bundleEntry(undefined, DECODE_WORKER);
  return {
    format: 'pof.trial-sizes/1', at: o.at, commit: o.commit, ...(o.dirty === undefined ? {} : { dirty: o.dirty }), executors,
    decodeWorker: { rawBytes: worker.rawBytes, brotliBytes: worker.brotliBytes },
    basisJs: measureBytes(new Uint8Array(readFileSync(join(BASIS_DIR, 'basis_transcoder.js')))),
    basisWasm: measureBytes(new Uint8Array(readFileSync(join(BASIS_DIR, 'basis_transcoder.wasm')))),
    kernel: kernelSizes(),
    ...(await contentBytes(o.worldDir)),
  };
}

const n = (v: Measured<number>): string => (v === 'unmeasured' ? 'unmeasured' : v.toLocaleString('en-US'));
const pairText = (v: Measured<ByteSize>): string => (v === 'unmeasured' ? 'unmeasured | unmeasured' : `${n(v.rawBytes)} | ${n(v.brotliBytes)}`);
const within = (v: Measured<boolean>): string => (v === 'unmeasured' ? 'unmeasured' : v ? 'yes' : 'NO');
/** Which of the two blob figures is summed: the larger. */
const summed = (mine: Measured<number>, other: Measured<number>, onTie: boolean): string =>
  (mine === 'unmeasured' || other === 'unmeasured' ? '-' : mine > other || (mine === other && onTie) ? n(mine) : '-');

export function sizesMarkdown(r: SizesReport): string {
  const docs = r.bootstrap.documents;
  const out = [
    '# Phase 2: download sizes', '',
    `- at: ${r.at}; commit: ${codeText(r)}`,
    `- budget per executor: ${BUDGET_BYTES.toLocaleString('en-US')} bytes (code and documents as Brotli-11, blobs as stored)`,
    '',
    'Which content the runtime loads today: the AS-BUILT first-frame content, the root layer at level 0, which is what the runtime fetches before it can draw anything. The D11 bootstrap set (the root with capped textures and the spawn cell\'s coarse layer) is PLANNED: no code path asks for the capped root, so it is not what the runtime loads, and its sum says what the plan would cost, not what a first load costs now.',
    '', '## Code', '',
    '| part | raw bytes | Brotli-11 bytes | contains |', '| --- | ---: | ---: | --- |',
    ...r.executors.map((e) => `| ${e.executor} bundle | ${n(e.bundle.rawBytes)} | ${n(e.bundle.brotliBytes)} | ${e.contains}; leaves out ${e.leavesOut} |`),
    `| decode worker | ${n(r.decodeWorker.rawBytes)} | ${n(r.decodeWorker.brotliBytes)} | engine-stream's decode worker with meshoptimizer's decoder |`,
    `| basis_transcoder.js | ${n(r.basisJs.rawBytes)} | ${n(r.basisJs.brotliBytes)} | three's Basis transcoder glue, as served |`,
    `| basis_transcoder.wasm | ${n(r.basisWasm.rawBytes)} | ${n(r.basisWasm.brotliBytes)} | the transcoder, as served |`,
    `| kernel glue (poof_kernel.js) | ${pairText(r.kernel.glue)} | wgpu only, the served file |`,
    `| kernel wasm, both backends | ${pairText(r.kernel.full)} | wgpu only, the served file, sha256 ${r.kernel.fullSha256} |`,
    `| kernel wasm, WebGPU only | ${pairText(r.kernel.webgpuOnly)} | a measurement only, never served or summed (from pkg/size.json, when it describes the served build) |`,
    ...(r.kernel.hint ? ['', `Kernel: ${r.kernel.hint}.`] : []),
    ...(r.kernel.note ? ['', `Kernel: ${r.kernel.note}.`] : []),
    '', '## Content', '',
    `World ${r.bootstrap.world}, catalog sha256 ${r.bootstrap.catalogSha256}. Documents are summed as Brotli-11, as they would be served; blobs as stored, since they are already compressed, for a block-compressed target and for rgba8, the larger summed.`,
    '',
    '| content | raw bytes | Brotli-11 bytes | in the as-built sum | in the planned sum |', '| --- | ---: | ---: | ---: | ---: |',
    ...(docs === 'unmeasured' ? ['| documents | unmeasured | unmeasured | unmeasured | unmeasured |']
      : docs.files.map((f, i) => `| document ${f.name} | ${n(f.rawBytes)} | ${n(f.brotliBytes)} | ${i < FIRST_FRAME_DOCUMENTS ? n(f.brotliBytes) : '-'} | ${n(f.brotliBytes)} |`)),
    `| AS BUILT first-frame blobs (${n(r.firstFrame.resources)} resources: the root layer at level 0), block-compressed target | ${n(r.firstFrame.blockAligned)} | (stored compressed) | ${summed(r.firstFrame.blockAligned, r.firstFrame.rgba8, true)} | - |`,
    `| AS BUILT first-frame blobs, rgba8 target | ${n(r.firstFrame.rgba8)} | (stored compressed) | ${summed(r.firstFrame.rgba8, r.firstFrame.blockAligned, false)} | - |`,
    `| PLANNED D11 bootstrap blobs, block-compressed target | ${n(r.bootstrap.blockAligned)} | (stored compressed) | - | ${summed(r.bootstrap.blockAligned, r.bootstrap.rgba8, true)} |`,
    `| PLANNED D11 bootstrap blobs, rgba8 target | ${n(r.bootstrap.rgba8)} | (stored compressed) | - | ${summed(r.bootstrap.rgba8, r.bootstrap.blockAligned, false)} |`,
    ...(r.firstFrame.problems.length > 0 ? ['', `The root could not be bound whole: ${r.firstFrame.problems.join('; ')}.`] : []),
    '', '## Per executor', '',
    `Code: the executor bundle, the decode worker and the two Basis files (and for wgpu the kernel glue and the served wasm), each as Brotli-11. As built: code, the world and catalog documents, and the first-frame blobs (level policy ${r.firstFrame.policy}): what the runtime loads today before its first frame. Planned: code, all three documents and the D11 bootstrap blobs: not what the runtime loads.`,
    '',
    '| executor | code (Brotli-11) | AS BUILT content | AS BUILT sum | within 4,194,304 | PLANNED D11 content | PLANNED sum | within 4,194,304 |',
    '| --- | ---: | ---: | ---: | --- | ---: | ---: | --- |',
    ...totalsOf(r).map((t) => `| ${t.executor} | ${n(t.codeBrotli)} | ${n(t.asBuilt.contentBytes)} | ${n(t.asBuilt.total)} | ${within(t.asBuilt.within)} | ${n(t.planned.contentBytes)} | ${n(t.planned.total)} | ${within(t.planned.within)} |`),
    '', '## What no sum contains', '',
    ...NOT_IN_ANY_SUM.map((s) => `- ${s}`),
    `- shard documents a settle at the spawn reads beyond the spawn's own: ${r.settleDocuments === 'unmeasured' ? 'unmeasured' : `${n(r.settleDocuments.count)} of the catalog's ${n(r.settleDocuments.of)}, ${n(r.settleDocuments.rawBytes)} raw bytes in all`}`,
  ];
  return `${out.join('\n')}\n`;
}
