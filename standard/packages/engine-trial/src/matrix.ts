/**
 * Runs the probe across browsers, graphics APIs and executors: one fresh page per cell, each framing the
 * probe in a sandboxed iframe (see `harness/`). Never throws for a cell: a browser that cannot launch
 * makes its cells `unsupported`, a cell with no result within `cellTimeoutMs` is `fail` / `timeout`.
 */
import { execFileSync } from 'node:child_process';
import { arch, cpus, release, type } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, type Browser, type Page } from '@playwright/test';
import type { ExecutorId, GraphicsApi } from '@pof-std/engine-render3d';
import type { TrialFrameResult } from '../harness/frame.ts';
import type { TrialHostState } from '../harness/host.ts';
import { API_ORDER, BROWSER_ORDER, EXECUTOR_ORDER, type BrowserId, type ProbeCell, type ProbeReport } from './report.ts';
import { startTrialServer, type TrialServer } from './server.ts';

export interface MatrixOptions {
  browsers?: BrowserId[];
  apis?: GraphicsApi[];
  executors?: ExecutorId[];
  /** Firefox only: run it headed. chrome-gpu is always headed, chromium-swiftshader always headless. */
  headed?: boolean;
  /** Default 30_000. Bounds the probe itself, after the page has loaded. */
  cellTimeoutMs?: number;
  /** The harness's own tests: `hang` applies to the first cell only, `registry-empty` to every cell. */
  testHook?: 'hang' | 'registry-empty';
}

/** Chromium on SwiftShader (software GL, deterministic, no GPU), as in engine-pixi's harness. */
export const SWIFTSHADER_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const GPU_ARGS = ['--use-angle=default', '--ignore-gpu-blocklist', '--enable-gpu'];
const LOAD_TIMEOUT_MS = 60_000;
const UNMEASURED = 'unmeasured';
/** Which browser's WebGL renderer names the machine's GPU best, first wins. */
const RENDERER_PREFERENCE: readonly BrowserId[] = ['chrome-gpu', 'firefox', 'chromium-swiftshader'];

interface CellPlan { browser: BrowserId; api: GraphicsApi; executor: ExecutorId }

/** cpu pairs only with api cpu; the GPU executors only with webgl2 and webgpu. */
const pairs = (api: GraphicsApi, executor: ExecutorId): boolean => (executor === 'cpu') === (api === 'cpu');

export function planCells(o: MatrixOptions = {}): CellPlan[] {
  const out: CellPlan[] = [];
  for (const browser of o.browsers ?? BROWSER_ORDER) {
    for (const api of o.apis ?? API_ORDER) {
      for (const executor of o.executors ?? EXECUTOR_ORDER) {
        if (pairs(api, executor)) out.push({ browser, api, executor });
      }
    }
  }
  return out;
}

function launch(browser: BrowserId, headed: boolean): Promise<Browser> {
  if (browser === 'chromium-swiftshader') return chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
  if (browser === 'chrome-gpu') return chromium.launch({ channel: 'chrome', headless: false, args: GPU_ARGS });
  return firefox.launch({ headless: !headed });
}

const firstLine = (e: unknown): string => {
  const s = (e instanceof Error ? e.message : String(e)).split(/\r?\n/).find((l) => l.trim() !== '') ?? 'unknown error';
  return s.trim().slice(0, 300);
};

const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === 'TimeoutError';

function commit(): string {
  try {
    const repo = fileURLToPath(new URL('../../../../', import.meta.url));
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^[0-9a-f]{40}$/.test(sha) ? sha : UNMEASURED;
  } catch {
    return UNMEASURED;
  }
}

function cellQuery(c: CellPlan, hook: MatrixOptions['testHook'], first: boolean): string {
  const q = new URLSearchParams({ executor: c.executor, api: c.api });
  if (hook === 'hang' && first) q.set('hang', '1');
  if (hook === 'registry-empty') q.set('registry', 'empty');
  return q.toString();
}

async function runCell(
  page: Page, server: TrialServer, plan: CellPlan, version: string, query: string, timeoutMs: number,
): Promise<{ cell: ProbeCell; renderer?: string }> {
  const t0 = performance.now();
  const base = { ...plan, browserVersion: version, failures: [] };
  const fail = (detail: string): ProbeCell => ({ ...base, status: 'fail', detail, ms: performance.now() - t0 });
  try {
    await page.goto(`${server.url}host.html?${query}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
  } catch (e) {
    return { cell: fail(`load: ${isTimeout(e) ? 'timeout' : firstLine(e)}`) };
  }
  let state: TrialHostState;
  try {
    const handle = await page.waitForFunction(() => (window.__trial?.result ? window.__trial : undefined), null, { timeout: timeoutMs });
    state = (await handle.jsonValue()) as TrialHostState;
  } catch (e) {
    return { cell: fail(isTimeout(e) ? 'timeout' : `wait: ${firstLine(e)}`) };
  }
  const r = state.result as TrialFrameResult;
  const renderer = state.webglRenderer;
  const extra = { ...(renderer === undefined ? {} : { renderer }) };
  if (r.origin !== 'null') return { cell: fail(`sandbox: the frame's origin is ${r.origin}, not opaque`), ...extra };
  const cell: ProbeCell = {
    ...base,
    status: r.status,
    detail: r.detail,
    failures: r.failures,
    ...(r.info === undefined ? {} : { info: r.info }),
    ...(r.stats === undefined ? {} : { stats: r.stats }),
    ms: r.ms,
  };
  return { cell, ...extra };
}

export async function runMatrix(o: MatrixOptions = {}): Promise<ProbeReport> {
  const at = new Date().toISOString();
  const plan = planCells(o);
  const timeoutMs = o.cellTimeoutMs ?? 30_000;
  const cells: ProbeCell[] = [];
  const renderers = new Map<BrowserId, string>();
  let server: TrialServer | undefined;
  try {
    if (plan.length > 0) server = await startTrialServer();
    const browsers = [...new Set(plan.map((c) => c.browser))];
    let index = 0;
    for (const id of browsers) {
      const mine = plan.filter((c) => c.browser === id);
      const t0 = performance.now();
      let browser: Browser;
      try {
        browser = await launch(id, o.headed === true);
      } catch (e) {
        const detail = `launch: ${firstLine(e)}`;
        const ms = performance.now() - t0;
        for (const c of mine) cells.push({ ...c, browserVersion: UNMEASURED, status: 'unsupported', detail, failures: [], ms });
        index += mine.length;
        continue;
      }
      try {
        const version = browser.version() || UNMEASURED;
        const context = await browser.newContext({ viewport: { width: 320, height: 320 } });
        for (const c of mine) {
          const page = await context.newPage();
          try {
            const { cell, renderer } = await runCell(page, server!, c, version, cellQuery(c, o.testHook, index === 0), timeoutMs);
            cells.push(cell);
            if (renderer !== undefined && !renderers.has(id)) renderers.set(id, renderer);
          } finally {
            index++;
            await page.close();
          }
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server?.close();
  }
  const gpu = RENDERER_PREFERENCE.map((b) => renderers.get(b)).find((x) => x !== undefined) ?? UNMEASURED;
  return {
    format: 'pof.trial-probe/1',
    at,
    commit: commit(),
    machine: { os: `${type()} ${release()} ${arch()}`, cpu: cpus()[0]?.model.trim() || UNMEASURED, gpu },
    cells,
    env: [],
  };
}
