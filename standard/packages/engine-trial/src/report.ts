/**
 * The probe report (`pof.trial-probe/1`) and its two readings: the phase verdict and a Markdown table.
 * Pure: no Node, no browser.
 */
import type { ExecutorId, ExecutorInfo, ExecutorStats, GraphicsApi, ProbeFailure, ResourceBytes, TextureTarget } from '@pof-std/engine-render3d';
import type { ConformanceStep } from '../harness/conformance.ts';

export type { ConformanceStep };

/** The presentation check: render, then the canvas read back and compared. The cpu executor presents nothing. */
export interface Presentation {
  status: 'pass' | 'fail' | 'not-applicable';
  detail: string;
}

export type BrowserId = 'chromium-swiftshader' | 'chrome-gpu' | 'firefox';
export type CellStatus = 'pass' | 'fail' | 'unsupported' | 'not-built';

export interface ProbeCell {
  browser: BrowserId;
  browserVersion: string;
  api: GraphicsApi;
  executor: ExecutorId;
  status: CellStatus;
  /** Required non-empty unless status is 'pass'. */
  detail: string;
  failures: ProbeFailure[];
  info?: ExecutorInfo;
  stats?: ExecutorStats;
  presentation?: Presentation;
  /**
   * The conformance sequence on a fresh executor, one entry per step; any failed step fails the cell. A step marked
   * `notRun` (the executor does not do yet what it checks) neither passes nor fails: it is printed as not run.
   */
  conformance?: ConformanceStep[];
  /** Load-and-probe time of the cell (page load, init, the checks, the conformance sequence): not a benchmark. */
  ms: number;
}

/**
 * Why a rendering probe answered no: no `navigator.gpu` (`api-absent`), no `OffscreenCanvas`, no adapter
 * returned, or `getContext` returned null.
 */
export type NoReason = 'api-absent' | 'no-offscreen-canvas' | 'no-adapter' | 'no-context';
/**
 * A probe's outcome: available; absent ('no', for an API that is simply missing); absent for a recorded reason
 * (`{ no }`, the rendering probes); or refused / failed with the browser's own message ('timeout' when cut off).
 */
export type Availability = 'yes' | 'no' | { no: NoReason } | { error: string };
export type EnvIsolation = 'none' | 'document-isolation-policy';

/**
 * The texture targets each graphics API offers the frame, independent of any executor: WebGL2 from raw `getExtension`
 * calls (`EXT_texture_compression_bptc` bc7, `WEBGL_compressed_texture_astc` astc4x4, `WEBGL_compressed_texture_etc`
 * etc2, rgba8 always; empty without a WebGL2 context), WebGPU from the adapter's features (`texture-compression-bc`,
 * `-astc`, `-etc2`, rgba8 always) or 'no-adapter'. In the order a run prefers them.
 */
export interface TextureTargetsProbe { webgl2: TextureTarget[]; webgpu: TextureTarget[] | 'no-adapter' }

/**
 * The environment of the sandboxed game frame in one browser and isolation variant. Every probe catches its own
 * error, so webgl2 and webgpu also carry `{ error }` (a throw or a timeout) beside their value and 'no'.
 */
export interface EnvProbe {
  browser: BrowserId;
  browserVersion: string;
  isolation: EnvIsolation;
  /** `self.origin` in the frame: 'null' while the sandbox holds. */
  origin: string;
  crossOriginIsolated: boolean;
  /** The frame's `isSecureContext`. */
  secureContext: boolean;
  /** A Blob worker's `isSecureContext` (WebGPU is secure-context only), or why the worker could not be asked. */
  workerSecureContext: boolean | { error: string };
  sharedArrayBuffer: 'yes' | 'no' | { error: string };
  indexedDb: 'yes' | 'no' | { error: string };
  blobWorker: 'yes' | 'no' | { error: string };
  offscreenWebgl2InWorker: 'yes' | { no: 'no-offscreen-canvas' | 'no-context' } | { error: string };
  offscreenWebgpuInWorker: 'yes' | { no: NoReason } | { error: string };
  webgl2: { renderer: string; parallelShaderCompile: boolean } | 'no' | { error: string };
  webgpu: { vendor: string; architecture: string; features: string[] } | { no: 'api-absent' | 'no-adapter' } | { error: string };
  /** Absent in reports made before the probe existed (phase 1a). */
  textureTargets?: TextureTargetsProbe | { error: string };
}

/** What the frame measures; the Node side adds the browser, its version and the isolation variant. */
export type EnvFrameProbes = Omit<EnvProbe, 'browser' | 'browserVersion' | 'isolation'>;

export const ENV_FIELDS = [
  'origin', 'crossOriginIsolated', 'secureContext', 'workerSecureContext', 'sharedArrayBuffer', 'indexedDb', 'blobWorker',
  'offscreenWebgl2InWorker', 'offscreenWebgpuInWorker', 'webgl2', 'webgpu',
] as const satisfies readonly (keyof EnvFrameProbes)[];

export const ISOLATION_ORDER: readonly EnvIsolation[] = ['none', 'document-isolation-policy'];

export interface ProbeReport {
  format: 'pof.trial-probe/1';
  at: string;
  /** HEAD when the run started; with `dirty`, what was measured. */
  commit: string;
  /** The paths under `standard/` that differed from `commit` then, the evidence folder left out. Absent in reports from before it was recorded. */
  dirty?: string[] | 'unmeasured';
  machine: { os: string; cpu: string; gpu: string };
  cells: ProbeCell[];
  /** What the sandboxed frame can reach, two records per browser (isolation 'none', then 'document-isolation-policy'). */
  env: EnvProbe[];
  /** The browsers asked for that gave no such records, and why; absent when every one did. */
  envFailures?: { browser: BrowserId; detail: string }[];
  /** The wgpu kernel as `npm run trial:kernel` measured it; present only when the wgpu executor took part. */
  kernel?: KernelSize;
  /** The WebGL renderer string each browser reports to an ordinary page. */
  renderers?: Partial<Record<BrowserId, string>>;
}

export interface KernelSize {
  rawBytes: number;
  brotliBytes: number;
  sha256?: string;
  /** The kernel built without its WebGL2 backend; a measurement only, never served. */
  webgpuOnly?: { rawBytes: number; brotliBytes: number } | 'unmeasured';
  webgpuOnlyReason?: string;
}

export const BROWSER_ORDER: readonly BrowserId[] = ['chromium-swiftshader', 'chrome-gpu', 'firefox'];
export const API_ORDER: readonly GraphicsApi[] = ['cpu', 'webgl2', 'webgpu'];
export const EXECUTOR_ORDER: readonly ExecutorId[] = ['cpu', 'playcanvas', 'poof', 'wgpu'];

export interface CellKey { browser: BrowserId; api: GraphicsApi; executor: ExecutorId }

/** What a required cell may be: 'pass' only, a pass or a non-pass with a detail (a finding), or a pass or unsupported. */
export type Requirement = 'pass' | 'finding' | 'pass-or-unsupported';

/**
 * The cells the phase requires, from the trial spec. In chrome-gpu and firefox: playcanvas and poof pass on webgl2
 * and webgpu, wgpu passes on webgpu, wgpu on webgl2 may be a recorded finding, cpu passes. In chromium-swiftshader:
 * cpu and every executor on webgl2 pass; its webgpu cells may be unsupported.
 */
export function requiredCells(): (CellKey & { requirement: Requirement })[] {
  const out: (CellKey & { requirement: Requirement })[] = [];
  for (const browser of ['chrome-gpu', 'firefox'] as const) {
    out.push({ browser, api: 'cpu', executor: 'cpu', requirement: 'pass' });
    for (const api of ['webgl2', 'webgpu'] as const) {
      for (const executor of ['playcanvas', 'poof'] as const) out.push({ browser, api, executor, requirement: 'pass' });
    }
    out.push({ browser, api: 'webgpu', executor: 'wgpu', requirement: 'pass' });
    out.push({ browser, api: 'webgl2', executor: 'wgpu', requirement: 'finding' });
  }
  const browser = 'chromium-swiftshader';
  out.push({ browser, api: 'cpu', executor: 'cpu', requirement: 'pass' });
  for (const executor of ['playcanvas', 'poof', 'wgpu'] as const) {
    out.push({ browser, api: 'webgl2', executor, requirement: 'pass' });
    out.push({ browser, api: 'webgpu', executor, requirement: 'pass-or-unsupported' });
  }
  return out;
}

const same = (a: CellKey, b: CellKey): boolean => a.browser === b.browser && a.api === b.api && a.executor === b.executor;

/** Whether the browser's environment probe (isolation 'none') shows `api` present; undefined when it was not probed. */
function apiPresent(r: ProbeReport, browser: BrowserId, api: GraphicsApi): boolean | undefined {
  const e = r.env.find((x) => x.browser === browser && x.isolation === 'none');
  if (!e || api === 'cpu') return undefined;
  const v = api === 'webgl2' ? e.webgl2 : e.webgpu;
  return typeof v === 'object' && v !== null && !('no' in v) && !('error' in v);
}

export interface PhaseVerdict {
  pass: boolean;
  /** Cells that block the phase, each with why. */
  blocking: ProbeCell[];
  reasons: string[];
  /** Required cells that are not in the report at all. */
  missing: CellKey[];
}

/**
 * The phase verdict. A required cell blocks when it is missing or not what its requirement allows. Any cell blocks
 * when it is 'fail' or 'not-built' (except a 'finding' cell with a detail), or non-pass without a detail. An
 * 'unsupported' cell blocks when another executor passed in the same browser and api, or when that browser's
 * environment probe shows the api present. A browser that failed to launch has 'fail' cells, so it blocks.
 */
export function phaseCheck(r: ProbeReport): PhaseVerdict {
  const blocking: ProbeCell[] = [];
  const reasons: string[] = [];
  const block = (c: ProbeCell, why: string): void => {
    if (!blocking.includes(c)) {
      blocking.push(c);
      reasons.push(`${c.browser} / ${c.api} / ${c.executor}: ${why}`);
    }
  };
  const required = requiredCells();
  const missing = required.filter((k) => !r.cells.some((c) => same(c, k))).map(({ browser, api, executor }) => ({ browser, api, executor }));
  for (const c of r.cells) {
    const req = required.find((k) => same(k, c))?.requirement;
    const hasDetail = c.detail.trim() !== '';
    if (c.status === 'pass') continue;
    if (!hasDetail) {
      block(c, `${c.status} without a detail`);
      continue;
    }
    if (req === 'finding') continue; // a recorded finding, not blocking
    if (req === 'pass') {
      block(c, `required to pass, is ${c.status}`);
      continue;
    }
    if (c.status === 'fail' || c.status === 'not-built') {
      block(c, c.status);
      continue;
    }
    // unsupported
    const passedHere = r.cells.some((x) => x.browser === c.browser && x.api === c.api && x.status === 'pass');
    if (passedHere) block(c, 'unsupported although another executor passed in the same browser and api');
    else if (apiPresent(r, c.browser, c.api)) block(c, `unsupported although the environment probe shows ${c.api} present`);
  }
  return { pass: blocking.length === 0 && missing.length === 0, blocking, reasons, missing };
}

const ordered = <T>(seen: Iterable<T>, order: readonly T[]): T[] => {
  const set = new Set(seen);
  return [...order.filter((x) => set.has(x)), ...[...set].filter((x) => !order.includes(x))];
};

const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

const cellText = (c: ProbeCell): string => (c.status === 'pass' ? 'pass' : `${c.status}: ${esc(c.detail)}`);

const ENV_ERROR_CHARS = 60;

const isError = (v: unknown): v is { error: string } =>
  typeof v === 'object' && v !== null && typeof (v as { error?: unknown }).error === 'string';

function envText(v: EnvFrameProbes[(typeof ENV_FIELDS)[number]]): string {
  if (isError(v)) return `error: ${v.error.slice(0, ENV_ERROR_CHARS)}`;
  if (typeof v === 'string' || typeof v === 'boolean') return String(v);
  if ('no' in v) return `no (${v.no})`;
  if ('renderer' in v) return `${v.renderer}; parallel compile: ${v.parallelShaderCompile ? 'yes' : 'no'}`;
  return `${v.vendor || '?'} / ${v.architecture || '?'}; features: ${v.features.join(', ') || 'none'}`;
}

/** One row per probe record that measured texture targets: what WebGL2 and WebGPU offer, independent of any executor. */
function targetsTable(env: readonly EnvProbe[]): string[] {
  const rows = env.filter((e) => e.textureTargets !== undefined);
  if (rows.length === 0) return [];
  const list = (v: TextureTarget[] | 'no-adapter'): string => (v === 'no-adapter' ? 'no adapter' : v.join(', ') || 'none');
  const out = ['', '## Texture targets', '', '| browser | isolation | webgl2 | webgpu |', '| --- | --- | --- | --- |'];
  for (const e of rows) {
    const t = e.textureTargets!;
    out.push(isError(t)
      ? `| ${e.browser} | ${e.isolation} | error: ${esc(t.error.slice(0, ENV_ERROR_CHARS))} | - |`
      : `| ${e.browser} | ${e.isolation} | ${list(t.webgl2)} | ${list(t.webgpu)} |`);
  }
  return out;
}

/** One row per browser and isolation, a column per field; `{ error }` as its message cut to 60 characters. */
function envTable(env: readonly EnvProbe[]): string[] {
  const out = [
    '## Environment',
    '',
    `| browser | isolation | ${ENV_FIELDS.join(' | ')} |`,
    `| --- | --- | ${ENV_FIELDS.map(() => '---').join(' | ')} |`,
  ];
  for (const b of ordered(env.map((e) => e.browser), BROWSER_ORDER)) {
    for (const i of ordered(env.map((e) => e.isolation), ISOLATION_ORDER)) {
      for (const e of env.filter((x) => x.browser === b && x.isolation === i)) {
        out.push(`| ${b} | ${i} | ${ENV_FIELDS.map((f) => esc(envText(e[f]))).join(' | ')} |`);
      }
    }
  }
  return out;
}

/** The ResourceBytes entries, in the order the memory table prints them. */
export const MEMORY_ENTRIES = [
  'meshGpu', 'meshCpu', 'instanceGpu', 'instanceCpu', 'worldCpu', 'presentTargetsGpu', 'captureTargetsGpu', 'libraryGpu', 'wasmMemory',
] as const satisfies readonly (keyof ResourceBytes)[];

const cellsInOrder = (r: ProbeReport): ProbeCell[] => {
  const browsers = ordered(r.cells.map((c) => c.browser), BROWSER_ORDER);
  const apis = ordered(r.cells.map((c) => c.api), API_ORDER);
  const executors = ordered(r.cells.map((c) => c.executor), EXECUTOR_ORDER);
  return browsers.flatMap((b) => apis.flatMap((a) => executors.flatMap((e) => r.cells.filter((c) => c.browser === b && c.api === a && c.executor === e))));
};

function kernelLines(k: KernelSize | undefined): string[] {
  if (!k) return [];
  const only = k.webgpuOnly === undefined || k.webgpuOnly === 'unmeasured'
    ? `unmeasured${k.webgpuOnlyReason ? ` (${esc(k.webgpuOnlyReason)})` : ''}`
    : `${k.webgpuOnly.rawBytes} bytes raw, ${k.webgpuOnly.brotliBytes} bytes Brotli-11 (a measurement only, never served)`;
  return [
    '', '## wgpu kernel', '',
    `- served wasm (WebGPU and WebGL2 backends): ${k.rawBytes} bytes raw, ${k.brotliBytes} bytes Brotli-11`,
    `- sha256: ${k.sha256 ?? 'unmeasured'}`,
    `- WebGPU-only build: ${only}`,
  ];
}

/** One row per cell with stats, a column per ResourceBytes entry; '-' where the executor did not report it. */
function memoryTable(cells: readonly ProbeCell[]): string[] {
  const withStats = cells.filter((c) => c.stats !== undefined);
  if (withStats.length === 0) return [];
  const out = [
    '', '## Memory (bytes)', '',
    'Read from stats() after the destroy step and the render step. libraryGpu is a device-wide total tracked by an adopted '
      + "library (PlayCanvas); it overlaps the other entries. A '-' is an entry the executor did not report: unmeasured, not zero.",
    '',
    `| browser | api | executor | ${MEMORY_ENTRIES.join(' | ')} |`,
    `| --- | --- | --- | ${MEMORY_ENTRIES.map(() => '---:').join(' | ')} |`,
  ];
  for (const c of withStats) {
    const b = c.stats!.resourceBytes;
    out.push(`| ${c.browser} | ${c.api} | ${c.executor} | ${MEMORY_ENTRIES.map((k) => (b[k] === undefined ? '-' : String(b[k]))).join(' | ')} |`);
  }
  return out;
}

/** The conformance column: steps passed out of all, and how many were not run (never counted as passed). */
function conformanceText(steps: readonly ConformanceStep[] | undefined): string {
  if (!steps) return '-';
  const notRun = steps.filter((x) => x.notRun).length;
  const passed = steps.filter((x) => x.ok && !x.notRun).length;
  return `${passed}/${steps.length}${notRun > 0 ? `, ${notRun} not run` : ''}`;
}

/** One line per cell with conformance steps that were not run: their names and why. */
function notRunLines(cells: readonly ProbeCell[]): string[] {
  const out: string[] = [];
  for (const c of cells) {
    const skipped = (c.conformance ?? []).filter((x) => x.notRun);
    if (skipped.length === 0) continue;
    const why = [...new Set(skipped.map((x) => x.detail))].join('; ');
    out.push(`- ${c.browser} / ${c.api} / ${c.executor}: ${skipped.map((x) => x.name).join(', ')} (${esc(why)})`);
  }
  return out.length === 0 ? [] : ['', '## Conformance steps not run', '', 'A step not run is neither a pass nor a failure: the executor does not do yet what it checks.', '', ...out];
}

/** One row per cell: the presentation check, the conformance steps passed, and the load-and-probe time. */
function checksTable(cells: readonly ProbeCell[]): string[] {
  const out = [
    '', '## Presentation and conformance', '',
    'ms is load-and-probe time (page load, init, the probe, the presentation check and the conformance sequence), not a benchmark.',
    '',
    '| browser | api | executor | presentation | conformance | ms |',
    '| --- | --- | --- | --- | --- | ---: |',
  ];
  for (const c of cells) {
    const p = c.presentation ? c.presentation.status : '-';
    out.push(`| ${c.browser} | ${c.api} | ${c.executor} | ${p} | ${conformanceText(c.conformance)} | ${Math.round(c.ms)} |`);
  }
  return [...out, ...notRunLines(cells)];
}

/** The commit, and what of the measured files it does not hold. */
export function codeText(r: { commit: string; dirty?: string[] | 'unmeasured' }): string {
  if (r.dirty === undefined || r.dirty.length === 0) return r.commit;
  if (r.dirty === 'unmeasured') return `${r.commit}, uncommitted paths unmeasured`;
  return `${r.commit}, with ${r.dirty.length} uncommitted path(s) under standard/ (${esc(r.dirty.slice(0, 3).join(', '))}${r.dirty.length > 3 ? ', ...' : ''})`;
}

/**
 * One row per browser and api, a column per executor; the browsers with their versions and renderer strings; the
 * kernel's size; the presentation and conformance results; the memory table; then the failures of every non-pass
 * cell and why the phase is blocked; then the environment table. Environment results are findings: they only enter
 * the phase check to judge an 'unsupported' cell.
 */
export function toMarkdown(r: ProbeReport, o: { partial?: boolean } = {}): string {
  const verdict = phaseCheck(r);
  const executors = ordered(r.cells.map((c) => c.executor), EXECUTOR_ORDER);
  const browsers = ordered(r.cells.map((c) => c.browser), BROWSER_ORDER);
  const apis = ordered(r.cells.map((c) => c.api), API_ORDER);
  const out: string[] = [
    '# Phase 1a probe',
    '',
    `- at: ${r.at}`,
    `- commit: ${codeText(r)}`,
    `- machine: ${esc(r.machine.os)}; cpu ${esc(r.machine.cpu)}; gpu ${esc(r.machine.gpu)}`,
    o.partial
      ? `- phase check: **does not apply** (a partial run: --only or --browsers; ${verdict.blocking.length} blocking of ${r.cells.length} cells)`
      : `- phase check: **${verdict.pass ? 'pass' : 'blocked'}** (${verdict.blocking.length} blocking of ${r.cells.length} cells, ${verdict.missing.length} required missing)`,
    '',
    `| browser | api | ${executors.join(' | ')} |`,
    `| --- | --- | ${executors.map(() => '---').join(' | ')} |`,
  ];
  for (const b of browsers) {
    for (const a of apis) {
      const row = r.cells.filter((c) => c.browser === b && c.api === a);
      if (row.length === 0) continue;
      const cols = executors.map((e) => {
        const c = row.find((x) => x.executor === e);
        return c ? cellText(c) : '-';
      });
      out.push(`| ${b} | ${a} | ${cols.join(' | ')} |`);
    }
  }
  const versions = new Map(r.cells.map((c) => [c.browser, c.browserVersion]));
  out.push('', '## Browsers', '');
  for (const b of browsers) {
    const renderer = r.renderers?.[b];
    const note = b === 'firefox' && renderer !== undefined ? ' (Firefox sanitises this string: it reports a generic model, not the real GPU)' : '';
    out.push(`- ${b}: ${versions.get(b) ?? 'unmeasured'}; WebGL renderer: ${renderer === undefined ? 'unmeasured' : esc(renderer)}${note}`);
  }
  out.push(...kernelLines(r.kernel));
  out.push(...checksTable(cellsInOrder(r)));
  out.push(...memoryTable(cellsInOrder(r)));
  const notPass = r.cells.filter((c) => c.status !== 'pass');
  if (notPass.length > 0) {
    out.push('', '## Not passing', '');
    for (const c of notPass) {
      out.push(`- ${c.browser} / ${c.api} / ${c.executor}: ${c.status}: ${esc(c.detail) || '(no detail)'}`);
      for (const f of c.failures) out.push(`  - ${f.sample} ${f.field}: expected ${f.expected}, got ${f.actual}`);
      for (const k of c.conformance ?? []) if (!k.ok) out.push(`  - conformance ${k.name}: ${esc(k.detail)}`);
      if (c.presentation?.status === 'fail') out.push(`  - presentation: ${esc(c.presentation.detail)}`);
    }
  }
  if (!verdict.pass && !o.partial) {
    out.push('', '## Why the phase is blocked', '');
    for (const why of verdict.reasons) out.push(`- ${esc(why)}`);
    for (const m of verdict.missing) out.push(`- ${m.browser} / ${m.api} / ${m.executor}: required, missing from the report`);
  }
  const unmeasured = (r.envFailures ?? []).map((f) => `- ${f.browser}: not measured: ${esc(f.detail)}`);
  if (r.env.length > 0) out.push('', ...envTable(r.env), ...(unmeasured.length > 0 ? ['', ...unmeasured] : []), ...targetsTable(r.env));
  else if (unmeasured.length > 0) out.push('', '## Environment', '', ...unmeasured);
  return `${out.join('\n')}\n`;
}
