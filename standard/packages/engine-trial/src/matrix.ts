/**
 * Runs the probe across browsers, graphics APIs and executors: one fresh page per cell, each framing the
 * probe in a sandboxed iframe (see `harness/`). Never throws for a cell: a browser that cannot launch
 * makes its cells `fail` with the launch error (a browser that did not run proves nothing, so it blocks the phase),
 * a cell with no result within `cellTimeoutMs` is `fail` / `timeout`.
 */
import { execFileSync } from 'node:child_process';
import { arch, cpus, release, type } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, type Browser, type BrowserContext, type Page } from '@playwright/test';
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
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
/**
 * Browsers whose WebGL renderer names the machine's GPU, first wins. chromium-swiftshader is absent on
 * purpose: a software rasteriser is not the machine's GPU, so a SwiftShader-only run leaves gpu unmeasured.
 */
const RENDERER_PREFERENCE: readonly BrowserId[] = ['chrome-gpu', 'firefox'];

export interface CellPlan { browser: BrowserId; api: GraphicsApi; executor: ExecutorId }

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

/** Launches one browser of the trial: chromium-swiftshader headless, chrome-gpu headed, firefox headless unless `headed`. */
export function launchBrowser(browser: BrowserId, headed: boolean): Promise<Browser> {
  if (browser === 'chromium-swiftshader') return chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
  if (browser === 'chrome-gpu') return chromium.launch({ channel: 'chrome', headless: false, args: GPU_ARGS });
  return firefox.launch({ headless: !headed });
}

/** An error's first non-empty line, at most 300 characters. */
export const firstLine = (e: unknown): string => {
  const s = (e instanceof Error ? e.message : String(e)).split(/\r?\n/).find((l) => l.trim() !== '') ?? 'unknown error';
  return s.trim().slice(0, 300);
};

const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === 'TimeoutError';

/** The repository's HEAD commit, or 'unmeasured' when git cannot say. */
export function gitCommit(): string {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^[0-9a-f]{40}$/.test(sha) ? sha : UNMEASURED;
  } catch {
    return UNMEASURED;
  }
}

/** The run's own output folder: a changed file there is the run's evidence, not its code. */
const EVIDENCE_PATH = 'standard/trials/evidence/';

/** The paths `git status --porcelain` lists, the run's own output folder (`standard/trials/evidence/`) left out. */
export function dirtyPaths(porcelain: string): string[] {
  return porcelain.split(/\r?\n/).filter((l) => l.length > 3).map((l) => l.slice(3).replace(/^"|"$/g, ''))
    .filter((p) => !(p.split(' -> ').pop() ?? p).startsWith(EVIDENCE_PATH));
}

/** The changed or untracked paths under `standard/`, or 'unmeasured' when git cannot say. */
function uncommittedPaths(): string[] | 'unmeasured' {
  try {
    return dirtyPaths(execFileSync('git', ['status', '--porcelain', '--', 'standard'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }));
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
  page: Page, baseUrl: string, plan: CellPlan, version: string, query: string, timeoutMs: number,
): Promise<{ cell: ProbeCell; renderer?: string }> {
  const t0 = performance.now();
  const base = { ...plan, browserVersion: version, failures: [] };
  const fail = (detail: string): ProbeCell => ({ ...base, status: 'fail', detail, ms: performance.now() - t0 });
  try {
    await page.goto(`${baseUrl}host.html?${query}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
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
    ...(r.presentation === undefined ? {} : { presentation: r.presentation }),
    ...(r.conformance === undefined ? {} : { conformance: r.conformance }),
    ms: r.ms,
  };
  return { cell, ...extra };
}

/** The browser's version, or 'unmeasured' when it cannot say. */
export function browserVersion(browser: Browser): string {
  try {
    return browser.version() || UNMEASURED;
  } catch {
    return UNMEASURED;
  }
}

/**
 * Runs `run` once per item, each on a fresh page of one shared context, and never rejects. A context or page
 * that cannot be created gives that item `fail(item, '<step>: <error>', t0)` (the context is recreated for the
 * next item); once the browser is gone, every remaining item gets `fail(item, 'browser: disconnected', t0)`;
 * a `run` that throws gives `fail(item, 'cell: <error>', t0)`. Each page and finally the context are closed;
 * the caller closes the browser.
 */
export async function forEachPage<P, R>(
  browser: Browser,
  items: readonly P[],
  run: (page: Page, item: P, i: number) => Promise<R>,
  fail: (item: P, detail: string, t0: number) => R,
): Promise<R[]> {
  const out: R[] = [];
  let context: BrowserContext | undefined;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const t0 = performance.now();
    if (!browser.isConnected()) {
      out.push(fail(item, 'browser: disconnected', t0));
      continue;
    }
    if (context === undefined) {
      try {
        context = await browser.newContext({ viewport: { width: 320, height: 320 } });
      } catch (e) {
        out.push(fail(item, `newContext: ${firstLine(e)}`, t0));
        continue;
      }
    }
    let page: Page;
    try {
      page = await context.newPage();
    } catch (e) {
      out.push(fail(item, `newPage: ${firstLine(e)}`, t0));
      await context.close().catch(() => {});
      context = undefined;
      continue;
    }
    try {
      out.push(await run(page, item, i));
    } catch (e) {
      out.push(fail(item, `cell: ${firstLine(e)}`, t0));
    } finally {
      await page.close().catch(() => {});
    }
  }
  await context?.close().catch(() => {});
  return out;
}

export interface BrowserRun {
  /** The trial server's URL, ending with `/`. */
  baseUrl: string;
  timeoutMs: number;
  /** The host page query for the i-th cell of this browser. */
  query: (c: CellPlan, i: number) => string;
}

/**
 * Runs one launched browser's cells and never rejects. A context or page that cannot be created fails that
 * cell with the step and the error (the context is recreated for the next cell); once the browser is gone,
 * every remaining cell fails with `browser: disconnected`. The caller closes the browser.
 */
export async function runBrowserCells(browser: Browser, plan: readonly CellPlan[], run: BrowserRun): Promise<{ cells: ProbeCell[]; renderer?: string }> {
  const version = browserVersion(browser);
  const results = await forEachPage<CellPlan, { cell: ProbeCell; renderer?: string }>(
    browser,
    plan,
    (page, c, i) => runCell(page, run.baseUrl, c, version, run.query(c, i), run.timeoutMs),
    (c, detail, t0) => ({ cell: { ...c, browserVersion: version, status: 'fail', detail, failures: [], ms: performance.now() - t0 } }),
  );
  const renderer = results.find((r) => r.renderer !== undefined)?.renderer;
  const cells = results.map((r) => r.cell);
  return renderer === undefined ? { cells } : { cells, renderer };
}

export async function runMatrix(o: MatrixOptions = {}): Promise<ProbeReport> {
  const at = new Date().toISOString();
  // Read before the first page: the server serves the working tree, and other sessions commit while the matrix runs.
  const commit = gitCommit();
  const dirty = uncommittedPaths();
  const plan = planCells(o);
  const timeoutMs = o.cellTimeoutMs ?? 30_000;
  const cells: ProbeCell[] = [];
  const renderers = new Map<BrowserId, string>();
  let server: TrialServer | undefined;
  try {
    if (plan.length > 0) server = await startTrialServer();
    const baseUrl = server?.url ?? '';
    const browsers = [...new Set(plan.map((c) => c.browser))];
    let offset = 0;
    for (const id of browsers) {
      const mine = plan.filter((c) => c.browser === id);
      const first = offset;
      offset += mine.length;
      const t0 = performance.now();
      let browser: Browser;
      try {
        browser = await launchBrowser(id, o.headed === true);
      } catch (e) {
        const detail = `launch: ${firstLine(e)}`;
        const ms = performance.now() - t0;
        for (const c of mine) cells.push({ ...c, browserVersion: UNMEASURED, status: 'fail', detail, failures: [], ms });
        continue;
      }
      try {
        const r = await runBrowserCells(browser, mine, {
          baseUrl,
          timeoutMs,
          query: (c, i) => cellQuery(c, o.testHook, first + i === 0),
        });
        cells.push(...r.cells);
        if (r.renderer !== undefined) renderers.set(id, r.renderer);
      } finally {
        await browser.close().catch(() => {});
      }
    }
  } finally {
    await server?.close();
  }
  const gpu = RENDERER_PREFERENCE.map((b) => renderers.get(b)).find((x) => x !== undefined) ?? UNMEASURED;
  return {
    format: 'pof.trial-probe/1',
    at,
    commit,
    dirty,
    machine: { os: `${type()} ${release()} ${arch()}`, cpu: cpus()[0]?.model.trim() || UNMEASURED, gpu },
    cells,
    env: [],
    ...(renderers.size === 0 ? {} : { renderers: Object.fromEntries(renderers) }),
  };
}
