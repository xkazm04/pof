/**
 * The probe report (`pof.trial-probe/1`) and its two readings: the phase verdict and a Markdown table.
 * Pure: no Node, no browser.
 */
import type { ExecutorId, ExecutorInfo, ExecutorStats, GraphicsApi, ProbeFailure } from '@pof-std/engine-render3d';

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
  commit: string;
  machine: { os: string; cpu: string; gpu: string };
  cells: ProbeCell[];
  /** What the sandboxed frame can reach, two records per browser (isolation 'none', then 'document-isolation-policy'). */
  env: EnvProbe[];
  kernel?: { rawBytes: number; brotliBytes: number };
}

export const BROWSER_ORDER: readonly BrowserId[] = ['chromium-swiftshader', 'chrome-gpu', 'firefox'];
export const API_ORDER: readonly GraphicsApi[] = ['cpu', 'webgl2', 'webgpu'];
export const EXECUTOR_ORDER: readonly ExecutorId[] = ['cpu', 'playcanvas', 'poof', 'wgpu'];

/** Blocking: every 'fail' and 'not-built' cell, and every non-pass cell with an empty detail. */
export function phaseCheck(r: ProbeReport): { pass: boolean; blocking: ProbeCell[] } {
  const blocking = r.cells.filter(
    (c) => c.status === 'fail' || c.status === 'not-built' || (c.status !== 'pass' && c.detail.trim() === ''),
  );
  return { pass: blocking.length === 0, blocking };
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

function envText(v: EnvFrameProbes[keyof EnvFrameProbes]): string {
  if (isError(v)) return `error: ${v.error.slice(0, ENV_ERROR_CHARS)}`;
  if (typeof v === 'string' || typeof v === 'boolean') return String(v);
  if ('no' in v) return `no (${v.no})`;
  if ('renderer' in v) return `${v.renderer}; parallel compile: ${v.parallelShaderCompile ? 'yes' : 'no'}`;
  return `${v.vendor || '?'} / ${v.architecture || '?'}; features: ${v.features.join(', ') || 'none'}`;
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

/**
 * One row per browser and api, a column per executor; then the failures of every non-pass cell; then the
 * environment table. Environment results are findings: they never enter the phase check.
 */
export function toMarkdown(r: ProbeReport): string {
  const verdict = phaseCheck(r);
  const executors = ordered(r.cells.map((c) => c.executor), EXECUTOR_ORDER);
  const browsers = ordered(r.cells.map((c) => c.browser), BROWSER_ORDER);
  const apis = ordered(r.cells.map((c) => c.api), API_ORDER);
  const out: string[] = [
    '# Phase 1a probe',
    '',
    `- at: ${r.at}`,
    `- commit: ${r.commit}`,
    `- machine: ${esc(r.machine.os)}; cpu ${esc(r.machine.cpu)}; gpu ${esc(r.machine.gpu)}`,
    `- phase check: **${verdict.pass ? 'pass' : 'blocked'}** (${verdict.blocking.length} blocking of ${r.cells.length} cells)`,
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
  for (const b of browsers) out.push(`- ${b}: ${versions.get(b) ?? 'unmeasured'}`);
  const notPass = r.cells.filter((c) => c.status !== 'pass');
  if (notPass.length > 0) {
    out.push('', '## Not passing', '');
    for (const c of notPass) {
      out.push(`- ${c.browser} / ${c.api} / ${c.executor}: ${c.status}: ${esc(c.detail) || '(no detail)'}`);
      for (const f of c.failures) out.push(`  - ${f.sample} ${f.field}: expected ${f.expected}, got ${f.actual}`);
    }
  }
  if (r.env.length > 0) out.push('', ...envTable(r.env));
  return `${out.join('\n')}\n`;
}
