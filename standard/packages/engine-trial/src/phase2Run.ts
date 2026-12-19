/**
 * Phase 2's run: three renderers through the cooked 1 km world in real browsers (`cli.ts phase2 run`), the download
 * sizes (`phase2 sizes`, `sizes.ts`) and the look screenshots (`phase2 shots`). Everything outside the world page:
 * the page's modes are `harness/world.ts`'s.
 *
 * Before any browser launches, the run opens the world (`openReferenceWorld`: the catalog must hash to `world.json`'s
 * record) and the references at `.refs/<policy>/index.json`, and refuses an index whose catalog, policy or size is not
 * the world's (`referenceProblems`); a full run also refuses a world whose catalog differs from the committed
 * `standard/trials/phase2/references-index.json`.
 *
 * Per browser, per API: one probe page per executor (the phase 1a probe frame, which answers the executor's info or
 * `unsupported`) gives each executor's texture targets; the common target is the first of `COMMON_TARGET_ORDER` that
 * executors 1 and 2 (poof, playcanvas) both accept, and every page of that browser and API is given it. An executor
 * that does not accept it runs its own first target, and the report says so.
 *
 * Per cell, one fresh page per mode in the order views (one page per view: the mode takes one pose), route (every
 * pass in one page), late, timed (brought to the front first: a hidden page throttles animation frames). The views'
 * captures are compared with the CPU references in the runner, each reference file checked against its index sha256
 * and the page's policy against the index's. A page that fails or times out fails its mode with the detail and the run
 * goes on. SwiftShader cells run the views only (ruling R34); PlayCanvas with `release-sources` runs the settled route
 * only, in Chrome.
 *
 * After every cell mode the report so far is handed to `onProgress`, marked partial and interrupted, so a run that
 * dies loses at most one page's work. The browsers are reached through a `PageDriver` (Playwright and the trial server
 * by default), the seam the run's own tests drive without a browser.
 *
 * Every timeout is a named constant of at least three times the duration measured on this machine.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { arch, cpus, release, type } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import type { ExecutorInfo, TextureTarget } from '@pof-std/engine-render3d';
import { LEVELS_V1 } from '@pof-std/engine-world';
import type { TrialFrameResult } from '../harness/frame.ts';
import type { TrialHostState } from '../harness/host.ts';
import type { TrialWorldResult, ViewsResult } from '../harness/world.ts';
import { compareCapture, type Comparison, type Thresholds } from './compare.ts';
import { browserVersion, firstLine, gitCommit, launchBrowser } from './matrix.ts';
import type { Measured } from './phase2.ts';
import {
  COMMON_TARGET_ORDER, EXIT_ROUTE, MODE_ORDER, PHASE2_APIS, PHASE2_BROWSERS, PHASE2_EXECUTORS, PHASE2_FORMAT, PHASE2_VIEW_IDS, cellName, phase2Markdown,
  phaseCheck, roleOf, type CellKey2, type LateRecord, type ModeName, type ModeRecord, type Phase2Api, type Phase2Browser, type Phase2Cell, type Phase2Executor,
  type Phase2Report, type RouteRecord, type TimedRecord, type ViewRecord, type ViewsRecord,
} from './phase2Report.ts';
import { openReferenceWorld, readReference, type ReferenceIndex } from './references.ts';
import type { BrowserId, CellStatus } from './report.ts';
import { startTrialServer } from './server.ts';
import { REFERENCE_SIZE } from './views.ts';

// Timeouts (measured on this machine with installed Chrome; each at least three times that).
/** The page's own load. */
export const LOAD_TIMEOUT_MS = 60_000;
/** The phase 1a probe frame answers in a few seconds. */
export const PROBE_PAGE_MS = 60_000;
/**
 * One view page: a cold start and one settle, measured at 2.8 to 12.5 s (Poof; the twelve together 69 s on WebGPU and
 * 110 s on WebGL2; Firefox 117 to 137 s for twelve). Generous, because PlayCanvas compiles pipelines on first use.
 */
export const VIEW_PAGE_MS = 180_000;
/** One view page on SwiftShader: capped (R34); measured about 9 s; a timeout there is a recorded finding. */
export const SWIFTSHADER_VIEW_PAGE_MS = 240_000;
/**
 * One settled pass of the full route: about 2.05 minutes on WebGPU (4.1 minutes for two), 168.6 s for a one-pass page
 * on WebGL2 with its cold start. The page's timeout is three times this per pass.
 */
export const ROUTE_PASS_MS = 170_000;
/** The late-arrival sequence on the trial world: 18 to 27 s measured (all three executors, installed Chrome). */
export const LATE_PAGE_MS = 300_000;
/** The full timed traversal: 206 to 209 s measured at 32 m/s with the start settle. */
export const TIMED_PAGE_MS = 660_000;
/** A present page for a screenshot: one settle and ten frames. */
export const PRESENT_PAGE_MS = 180_000;
/** How often the runner looks for the page's result: never on animation frames, which would disturb the timed traversal. */
const POLL_MS = 500;

const PROBE_VIEWPORT = { width: 320, height: 320 };
const WORLD_VIEWPORT = { width: 400, height: 260 };
const TIMED_VIEWPORT = { width: 1280, height: 720 };
export const SHOT_VIEWS = ['town-centre-eye', 'cliff-top-oblique', 'route-050'] as const;
const SHOT_SIZE = { width: 1920, height: 1080 };
const EVIDENCE = fileURLToPath(new URL('../../../trials/evidence/', import.meta.url));
const THRESHOLDS_FILE = fileURLToPath(new URL('../../../trials/phase2/thresholds.json', import.meta.url));
const COMMITTED_INDEX = fileURLToPath(new URL('../../../trials/phase2/references-index.json', import.meta.url));
const UNMEASURED = 'unmeasured';
const SOFTWARE = 'not run on a software rasteriser';
const RELEASE_SOURCES_ONLY = 'release-sources runs the settled route only';
/** The filter an in-progress report carries, so it can never be read as a verdict. */
export const INTERRUPTED = 'interrupted: written while the run was still going';

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------------------------------------------------------
// References

/** The world's catalog hash and the references the views are compared with, checked against each other. */
export interface OpenedReferences {
  worldDir: string;
  /** The catalog sha256 `world.json` records; `openReferenceWorld` has checked the catalog's bytes against it. */
  worldCatalogSha256: string;
  index: ReferenceIndex;
  /** sha256 of `index.json` as read. */
  indexSha256: string;
}

/** Why an index cannot be compared with this world: catalog, policy or size not the world's, or the committed copy's catalog not the world's. */
export function referenceProblems(o: {
  worldCatalog: string;
  index: Pick<ReferenceIndex, 'catalogSha256' | 'policy' | 'size'>;
  policy: string;
  /** The committed `references-index.json`'s catalog, checked for a full run only. */
  committedCatalog?: string;
}): string[] {
  const out: string[] = [];
  if (o.index.catalogSha256 !== o.worldCatalog) out.push(`the references are for catalog ${o.index.catalogSha256}, the world's catalog is ${o.worldCatalog}`);
  if (o.index.policy !== o.policy) out.push(`the references are for policy ${o.index.policy}, the pages use ${o.policy}`);
  if (o.index.size.width !== REFERENCE_SIZE.width || o.index.size.height !== REFERENCE_SIZE.height) {
    out.push(`the references are ${o.index.size.width} x ${o.index.size.height}, the captures are ${REFERENCE_SIZE.width} x ${REFERENCE_SIZE.height}`);
  }
  if (o.committedCatalog !== undefined && o.committedCatalog !== o.worldCatalog) {
    out.push(`the committed standard/trials/phase2/references-index.json is for catalog ${o.committedCatalog}, the world's catalog is ${o.worldCatalog}`);
  }
  return out;
}

/** Opens the world and its references for `LEVELS_V1`; an `error` names every refusal. */
export async function openReferences(worldDir: string, o: { full: boolean }): Promise<OpenedReferences | { error: string }> {
  let worldCatalogSha256: string;
  try {
    worldCatalogSha256 = (await openReferenceWorld(worldDir)).catalogSha256;
  } catch (e) {
    return { error: `the world at ${worldDir}: ${firstLine(e)}` };
  }
  const file = join(worldDir, '.refs', LEVELS_V1.id, 'index.json');
  if (!existsSync(file)) return { error: `the world has no references at ${file} (run npm run trial:phase2 -- refs)` };
  const bytes = new Uint8Array(readFileSync(file));
  const index = JSON.parse(new TextDecoder().decode(bytes)) as ReferenceIndex;
  const committedCatalog = o.full && existsSync(COMMITTED_INDEX) ? (JSON.parse(readFileSync(COMMITTED_INDEX, 'utf8')) as { catalogSha256: string }).catalogSha256 : undefined;
  const problems = referenceProblems({ worldCatalog: worldCatalogSha256, index, policy: LEVELS_V1.id, ...(committedCatalog === undefined ? {} : { committedCatalog }) });
  if (problems.length > 0) return { error: `refusing the references: ${problems.join('; ')}` };
  return { worldDir, worldCatalogSha256, index, indexSha256: sha256(bytes) };
}

// ---------------------------------------------------------------------------------------------------------------
// Planning

export interface Phase2RunOptions {
  worldDir: string;
  thresholds: Thresholds;
  references: OpenedReferences;
  browsers?: BrowserId[];
  apis?: Phase2Api[];
  executors?: Phase2Executor[];
  modes?: ModeName[];
  passes?: number;
  /** `limit` of the route page: only the first k poses (never an exit-check pass). */
  routeLimit?: number;
  /** `seconds` of the timed page. */
  timedSeconds?: number;
  /** Firefox headed; chrome-gpu is always headed, SwiftShader always headless. */
  headed?: boolean;
  /** The filters as given, for the report; any filter makes the run partial. */
  filters: string[];
  log?: (line: string) => void;
  /** The report so far, after every cell mode: partial and marked `INTERRUPTED`. */
  onProgress?: (r: Phase2Report) => void;
  /** Tests only: replaces Playwright and the trial server. */
  driver?: PageDriver;
}

export interface PlannedCell extends CellKey2 {
  /** The modes the cell runs, in `MODE_ORDER`, and why each other mode is not run. */
  modes: ModeName[];
  notRun: Partial<Record<ModeName, string>>;
}

/** The cells a run plans, browser by browser, API by API, executor by executor, the `release-sources` cell after its default one. */
export function planPhase2Cells(o: Pick<Phase2RunOptions, 'browsers' | 'apis' | 'executors' | 'modes'>): PlannedCell[] {
  const asked = o.modes ?? MODE_ORDER;
  const out: PlannedCell[] = [];
  const plan = (k: CellKey2, allowed: readonly ModeName[], why: string): PlannedCell => {
    const notRun: Partial<Record<ModeName, string>> = {};
    const modes: ModeName[] = [];
    for (const m of MODE_ORDER) {
      if (!asked.includes(m)) notRun[m] = 'filtered out by --modes';
      else if (!allowed.includes(m)) notRun[m] = why;
      else modes.push(m);
    }
    return { ...k, modes, notRun };
  };
  for (const browser of o.browsers ?? PHASE2_BROWSERS) {
    for (const api of o.apis ?? PHASE2_APIS) {
      for (const executor of o.executors ?? PHASE2_EXECUTORS) {
        const software = browser === 'chromium-swiftshader';
        out.push(plan({ browser, api, executor, config: 'default' }, software ? ['views'] : MODE_ORDER, SOFTWARE));
        if (executor === 'playcanvas' && browser === 'chrome-gpu' && asked.includes('route')) {
          out.push(plan({ browser, api, executor, config: 'release-sources' }, ['route'], RELEASE_SOURCES_ONLY));
        }
      }
    }
  }
  return out;
}

/** The first of `COMMON_TARGET_ORDER` both lists hold; `unmeasured` when either list is. */
export function commonTarget(a: Measured<readonly TextureTarget[]>, b: Measured<readonly TextureTarget[]>): Measured<TextureTarget> {
  if (a === UNMEASURED || b === UNMEASURED) return UNMEASURED;
  return COMMON_TARGET_ORDER.find((t) => a.includes(t) && b.includes(t)) ?? UNMEASURED;
}

/** The target a cell is given: the common one when the executor lists it, else its own first; `auto` when its list is unknown. */
export function targetFor(own: Measured<readonly TextureTarget[]>, common: Measured<TextureTarget>): TextureTarget | 'auto' {
  if (own === UNMEASURED) return 'auto';
  if (common !== UNMEASURED && own.includes(common)) return common;
  return COMMON_TARGET_ORDER.find((t) => own.includes(t)) ?? 'auto';
}

// ---------------------------------------------------------------------------------------------------------------
// The page driver: Playwright by default

export interface ProbeAnswer { status: CellStatus; detail: string; info: Measured<ExecutorInfo>; renderer?: string }

/** A world page's result as it crosses to the runner: the views' buffers as arrays, the route's captures as ids. */
export type PageViews = Omit<ViewsResult, 'entityIds' | 'depth' | 'color'> & { ids: number[]; depth: number[] };
export type PageWorld = Omit<TrialWorldResult, 'views' | 'route'> & { views?: PageViews; route?: RouteRecord };
/** What a world page answered, or why it gave nothing (`error`: a load failure, a timeout, a closed browser). */
export interface PageAnswer { world?: PageWorld; error?: string; ms: number }
export interface PageOptions { viewport: { width: number; height: number }; timeoutMs: number; front?: boolean }

/** One launched browser: probe pages and world pages, each a fresh page that never rejects. */
export interface DriverBrowser {
  version: string;
  connected(): boolean;
  probe(executor: Phase2Executor, api: Phase2Api): Promise<ProbeAnswer>;
  world(query: string, o: PageOptions): Promise<PageAnswer>;
  close(): Promise<void>;
}

export interface PageDriver {
  launch(id: BrowserId, headed: boolean): Promise<DriverBrowser>;
  close(): Promise<void>;
}

const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === 'TimeoutError';

async function withPage<T>(browser: Browser, viewport: { width: number; height: number }, run: (page: Page) => Promise<T>): Promise<T> {
  const page = await browser.newPage({ viewport });
  try {
    return await run(page);
  } finally {
    // A page made by `browser.newPage` owns its context; closing the page closes it.
    await page.close().catch(() => {});
  }
}

async function probePage(browser: Browser, url: string, executor: Phase2Executor, api: Phase2Api): Promise<ProbeAnswer> {
  try {
    return await withPage(browser, PROBE_VIEWPORT, async (page) => {
      await page.goto(`${url}host.html?${new URLSearchParams({ executor, api })}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
      const handle = await page.waitForFunction(() => (window.__trial?.result ? window.__trial : undefined), null, { timeout: PROBE_PAGE_MS, polling: POLL_MS });
      const state = (await handle.jsonValue()) as TrialHostState;
      const r = state.result as TrialFrameResult;
      const out: ProbeAnswer = { status: r.status, detail: r.detail, info: r.info ?? UNMEASURED };
      if (state.webglRenderer !== undefined) out.renderer = state.webglRenderer;
      return out;
    });
  } catch (e) {
    return { status: 'fail', detail: `probe: ${isTimeout(e) ? 'timeout' : firstLine(e)}`, info: UNMEASURED };
  }
}

/** Opens a world page on `query`, waits for its one result and copies it out (the views' buffers as arrays, the route's captures reduced to ids). */
async function worldPage(browser: Browser, url: string, query: string, o: PageOptions): Promise<PageAnswer> {
  const t0 = performance.now();
  try {
    return await withPage(browser, o.viewport, async (page) => {
      await page.goto(`${url}host.html?${query}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
      if (o.front) await page.bringToFront();
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: o.timeoutMs, polling: POLL_MS });
      const world = await page.evaluate(() => {
        const { views, route, ...rest } = window.__trial!.world!;
        const out: Record<string, unknown> = { ...rest };
        if (views) {
          const { entityIds, depth, color: _color, ...v } = views;
          out.views = { ...v, ids: Array.from(entityIds), depth: Array.from(depth) };
        }
        if (route) {
          const { captures, ...r } = route;
          out.route = { ...r, captures: captures.map((c) => ({ pass: c.pass, id: c.id })) };
        }
        return out;
      });
      return { world: world as PageWorld, ms: performance.now() - t0 };
    });
  } catch (e) {
    return { error: isTimeout(e) ? `timeout after ${Math.round(o.timeoutMs / 1000)} s` : firstLine(e), ms: performance.now() - t0 };
  }
}

/** Playwright's browsers (`launchBrowser`, phase 1a's) on a trial server serving `worldDir`. */
export async function playwrightDriver(worldDir: string): Promise<PageDriver> {
  const server = await startTrialServer({ worldDir });
  return {
    async launch(id, headed) {
      const browser = await launchBrowser(id, headed);
      return {
        version: browserVersion(browser),
        connected: () => browser.isConnected(),
        probe: (executor, api) => probePage(browser, server.url, executor, api),
        world: (query, o) => worldPage(browser, server.url, query, o),
        close: () => browser.close().catch(() => {}),
      };
    },
    close: () => server.close(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// One cell

const notRun = <T>(detail: string): ModeRecord<T> => ({ status: 'not-run', detail, ms: UNMEASURED, result: UNMEASURED });
const pageFailed = <T>(a: PageAnswer): ModeRecord<T> => ({ status: 'fail', detail: a.error ?? 'no result', ms: a.ms, result: UNMEASURED });
const addMs = (a: Measured<number>, b: number): number => (a === UNMEASURED ? b : a + b);

interface CellContext {
  b: DriverBrowser;
  o: Phase2RunOptions;
  /** A world page through the browser, counted when it answers a result. */
  world(query: string, o: PageOptions): Promise<PageAnswer>;
  /** Called after every mode with the cell as it stands. */
  progress(cell: Phase2Cell): void;
}

function baseQuery(c: PlannedCell, target: TextureTarget | 'auto', mode: string): URLSearchParams {
  const q = new URLSearchParams({ mode, world: 'trial', executor: c.executor, api: c.api, target });
  if (c.config === 'release-sources') q.set('executorConfig', 'release-sources');
  return q;
}

const noView = (id: string, status: CellStatus, detail: string, ms: Measured<number>): ViewRecord =>
  ({ id, status, detail, pass: false, comparison: UNMEASURED, coverageProblems: UNMEASURED, lifecycle: UNMEASURED, reconcile: UNMEASURED, ms });

/**
 * The twelve views, one page each, every capture compared with its reference in the runner. A view fails, naming why,
 * when the page used another policy than the references' or the reference file does not hash to its index entry.
 */
async function runViews(x: CellContext, c: PlannedCell, target: TextureTarget | 'auto', seen: (w: PageWorld) => void): Promise<ModeRecord<ViewsRecord>> {
  const { index, worldDir } = x.o.references;
  const views: ViewRecord[] = [];
  let ms: Measured<number> = UNMEASURED;
  let stop: CellStatus | undefined;
  for (const id of PHASE2_VIEW_IDS) {
    const entry = index.entries.find((e) => e.id === id);
    if (entry === undefined) {
      views.push(noView(id, 'fail', 'no reference entry', UNMEASURED));
      continue;
    }
    const q = baseQuery(c, target, 'views');
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch'] as const) q.set(k, String(entry.pose[k]));
    const timeoutMs = c.browser === 'chromium-swiftshader' ? SWIFTSHADER_VIEW_PAGE_MS : VIEW_PAGE_MS;
    const a = await x.world(q.toString(), { viewport: WORLD_VIEWPORT, timeoutMs });
    ms = addMs(ms, a.ms);
    const w = a.world;
    if (w === undefined) {
      views.push(noView(id, 'fail', a.error ?? 'no result', a.ms));
      continue;
    }
    seen(w);
    if (w.status === 'unsupported' || w.status === 'not-built') {
      stop = w.status;
      views.push(noView(id, w.status, w.detail, a.ms));
      break;
    }
    const v = w.views;
    let comparison: Measured<Comparison> = UNMEASURED;
    const why = w.detail === '' ? [] : [w.detail];
    if (v !== undefined) {
      const file = join(worldDir, '.refs', index.policy, entry.file);
      try {
        const bytes = new Uint8Array(readFileSync(file));
        const got = sha256(bytes);
        if (w.policy !== undefined && w.policy.id !== index.policy) why.push(`the page used policy ${w.policy.id}, the references are for ${index.policy}`);
        else if (got !== entry.sha256) why.push(`reference ${entry.file} hashes to ${got}, the index records ${entry.sha256}`);
        else {
          comparison = compareCapture(
            readReference(bytes, index.size), { width: v.width, height: v.height, entityIds: Uint32Array.from(v.ids), depth: Float32Array.from(v.depth) },
            { near: entry.pose.near, far: entry.pose.far }, x.o.thresholds, new Set(entry.terrainEntities),
          );
        }
      } catch (e) {
        why.push(`comparison: ${firstLine(e)}`);
      }
    }
    views.push({
      id, status: w.status, detail: why.join('; '), pass: w.status === 'pass' && comparison !== UNMEASURED && comparison.pass, comparison,
      coverageProblems: v === undefined ? UNMEASURED : v.coverage.length, lifecycle: v === undefined ? UNMEASURED : v.lifecycle,
      reconcile: v === undefined ? UNMEASURED : v.stats.reconcile, ms: a.ms,
    });
  }
  const passed = views.filter((v) => v.pass).length;
  const failing = views.filter((v) => !v.pass);
  const status: CellStatus = stop ?? (failing.length === 0 && views.length === PHASE2_VIEW_IDS.length ? 'pass' : 'fail');
  const detail = stop !== undefined ? failing[failing.length - 1].detail : failing.slice(0, 3).map((v) => `${v.id}: ${v.detail || (v.comparison === UNMEASURED ? 'no comparison' : v.comparison.why.join('; '))}`).join('; ');
  return { status, detail, ms, result: { views, passed, failed: views.length - passed } };
}

async function runMode(x: CellContext, c: PlannedCell, target: TextureTarget | 'auto', mode: 'route' | 'late' | 'timed', seen: (w: PageWorld) => void): Promise<ModeRecord<RouteRecord | LateRecord | TimedRecord>> {
  const q = baseQuery(c, target, mode);
  let timeoutMs = LATE_PAGE_MS;
  let viewport = WORLD_VIEWPORT;
  if (mode === 'route') {
    const passes = x.o.passes ?? 2;
    q.set('route', EXIT_ROUTE);
    q.set('passes', String(passes));
    if (x.o.routeLimit !== undefined) q.set('limit', String(x.o.routeLimit));
    timeoutMs = 3 * passes * ROUTE_PASS_MS;
  } else if (mode === 'timed') {
    q.set('route', EXIT_ROUTE);
    if (x.o.timedSeconds !== undefined) q.set('seconds', String(x.o.timedSeconds));
    timeoutMs = TIMED_PAGE_MS;
    viewport = TIMED_VIEWPORT;
  }
  const a = await x.world(q.toString(), { viewport, timeoutMs, front: mode === 'timed' });
  const w = a.world;
  if (w === undefined) return pageFailed(a);
  seen(w);
  const head = { status: w.status, detail: w.detail, ms: a.ms };
  if (mode === 'route') return { ...head, result: w.route ?? UNMEASURED };
  if (mode === 'late') {
    if (w.late === undefined) return { ...head, result: UNMEASURED };
    // A result from a page older than the release figures has none: unmeasured, which never passes.
    const rel = (w.late as { release?: { zero?: unknown } }).release;
    return { ...head, result: { ...w.late, zeroLiveAtEnd: typeof rel?.zero === 'boolean' ? rel.zero : UNMEASURED } };
  }
  return { ...head, result: w.timed === undefined ? UNMEASURED : { ...w.timed, valid: w.timed.visibleThroughout } };
}

const STATUS_RANK: Record<CellStatus, number> = { pass: 0, unsupported: 1, 'not-built': 2, fail: 3 };

function settleStatus(cell: Phase2Cell): void {
  const ran = MODE_ORDER.map((m) => modeOf(cell, m)).filter((r) => r.status !== 'not-run');
  cell.status = ran.reduce<CellStatus>((s, r) => (STATUS_RANK[r.status as CellStatus] > STATUS_RANK[s] ? (r.status as CellStatus) : s), 'pass');
  cell.detail = MODE_ORDER.filter((m) => { const s = modeOf(cell, m).status; return s !== 'pass' && s !== 'not-run'; })
    .map((m) => `${m}: ${modeOf(cell, m).status}`).join('; ');
}

/** One cell: its modes in order, each its own page(s); a page answering unsupported or not-built ends the cell. */
async function runCell(x: CellContext, c: PlannedCell, probe: ProbeAnswer, common: Measured<TextureTarget>): Promise<Phase2Cell> {
  const log = x.o.log ?? (() => {});
  const own: Measured<readonly TextureTarget[]> = probe.info === UNMEASURED ? UNMEASURED : probe.info.textureTargets;
  const target = targetFor(own, common);
  const cell: Phase2Cell = {
    browser: c.browser, browserVersion: x.b.version, api: c.api, executor: c.executor, config: c.config, role: roleOf(c),
    status: 'pass', detail: '', target: target === 'auto' ? UNMEASURED : target, commonTarget: common,
    onCommonTarget: target === 'auto' || common === UNMEASURED ? UNMEASURED : target === common,
    info: probe.info, decode: UNMEASURED, policy: UNMEASURED,
    views: notRun(c.notRun.views ?? ''), route: notRun(c.notRun.route ?? ''), late: notRun(c.notRun.late ?? ''), timed: notRun(c.notRun.timed ?? ''),
  };
  if (probe.status === 'unsupported' || probe.status === 'not-built') {
    cell.status = probe.status;
    cell.detail = probe.detail;
    for (const m of c.modes) setMode(cell, m, notRun(`the cell is ${probe.status}`));
    log(`${cellName(c)}: ${probe.status}: ${probe.detail}`);
    return cell;
  }
  const seen = (w: PageWorld): void => {
    if (w.target !== undefined) {
      cell.target = w.target;
      cell.onCommonTarget = common === UNMEASURED ? UNMEASURED : w.target === common;
    }
    if (w.info !== undefined) cell.info = w.info;
    if (w.decode !== undefined) cell.decode = w.decode;
    if (w.policy !== undefined) cell.policy = w.policy;
  };
  let ended: CellStatus | undefined;
  for (const m of c.modes) {
    if (ended !== undefined) {
      setMode(cell, m, notRun(`the cell is ${ended}`));
      continue;
    }
    const rec = m === 'views' ? await runViews(x, c, target, seen) : await runMode(x, c, target, m, seen);
    setMode(cell, m, rec);
    if (rec.status === 'unsupported' || rec.status === 'not-built') ended = rec.status;
    log(`${cellName(c)} ${m}: ${rec.status}${rec.detail ? `: ${rec.detail.slice(0, 200)}` : ''} (${rec.ms === UNMEASURED ? UNMEASURED : `${(rec.ms / 1000).toFixed(1)} s`})`);
    settleStatus(cell);
    x.progress(cell);
  }
  settleStatus(cell);
  return cell;
}

function modeOf(cell: Phase2Cell, m: ModeName): ModeRecord<unknown> {
  return cell[m] as ModeRecord<unknown>;
}

function setMode(cell: Phase2Cell, m: ModeName, rec: ModeRecord<unknown>): void {
  (cell as unknown as Record<ModeName, ModeRecord<unknown>>)[m] = rec;
}

function failedCell(c: PlannedCell, version: string, detail: string): Phase2Cell {
  const rec = (m: ModeName): ModeRecord<never> => (c.modes.includes(m) ? { status: 'fail', detail, ms: UNMEASURED, result: UNMEASURED } : notRun(c.notRun[m] ?? ''));
  return {
    browser: c.browser, browserVersion: version, api: c.api, executor: c.executor, config: c.config, role: roleOf(c), status: 'fail', detail,
    target: UNMEASURED, commonTarget: UNMEASURED, onCommonTarget: UNMEASURED, info: UNMEASURED, decode: UNMEASURED, policy: UNMEASURED,
    views: rec('views'), route: rec('route'), late: rec('late'), timed: rec('timed'),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The run

/** Runs the planned cells, one browser at a time, and never rejects for a cell. */
export async function runPhase2Matrix(o: Phase2RunOptions): Promise<Phase2Report> {
  const t0 = performance.now();
  const at = new Date().toISOString();
  const log = o.log ?? (() => {});
  const plan = planPhase2Cells(o);
  const cells: Phase2Cell[] = [];
  const browsers: Phase2Browser[] = [];
  let worldResults = 0;
  const report = (final: boolean, current?: Phase2Cell): Phase2Report => {
    const gpu = (['chrome-gpu', 'firefox'] as const).map((b) => browsers.find((x) => x.id === b)?.renderer).find((r) => r !== undefined && r !== UNMEASURED) ?? UNMEASURED;
    const ref = o.references;
    return {
      format: PHASE2_FORMAT, at, commit: gitCommit(), partial: !final || o.filters.length > 0, filters: final ? o.filters : [...o.filters, INTERRUPTED],
      machine: { os: `${type()} ${release()} ${arch()}`, cpu: cpus()[0]?.model.trim() || UNMEASURED, gpu },
      browsers: [...browsers], thresholds: o.thresholds,
      world: { name: o.worldDir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? o.worldDir, catalogSha256: ref.worldCatalogSha256, policy: LEVELS_V1.id },
      references: { catalogSha256: ref.index.catalogSha256, policy: ref.index.policy, size: ref.index.size, indexSha256: ref.indexSha256 },
      worldResults, ms: performance.now() - t0, cells: current === undefined ? [...cells] : [...cells, structuredClone(current)],
    };
  };
  const progress = (current?: Phase2Cell): void => {
    try {
      o.onProgress?.(report(false, current));
    } catch (e) {
      log(`progress: ${firstLine(e)}`);
    }
  };
  let driver: PageDriver | undefined = o.driver;
  try {
    if (plan.length > 0 && driver === undefined) driver = await playwrightDriver(o.worldDir);
    for (const id of [...new Set(plan.map((c) => c.browser))]) {
      const mine = plan.filter((c) => c.browser === id);
      let b: DriverBrowser;
      try {
        b = await driver!.launch(id, o.headed === true);
      } catch (e) {
        const detail = `launch: ${firstLine(e)}`;
        log(`${id}: ${detail}`);
        browsers.push({ id, version: UNMEASURED, renderer: UNMEASURED });
        for (const c of mine) cells.push(failedCell(c, UNMEASURED, detail));
        progress();
        continue;
      }
      const entry: Phase2Browser = { id, version: b.version, renderer: UNMEASURED };
      browsers.push(entry);
      const x: Omit<CellContext, 'o'> = {
        b,
        world: async (query, po) => {
          const a = await b.world(query, po);
          if (a.world !== undefined) worldResults++;
          return a;
        },
        progress,
      };
      try {
        for (const api of [...new Set(mine.map((c) => c.api))]) {
          // Executors 1 and 2 decide the common target, so both are probed whatever the filter.
          const executors = [...new Set<Phase2Executor>(['poof', 'playcanvas', ...mine.filter((c) => c.api === api).map((c) => c.executor)])];
          const probes = new Map<Phase2Executor, ProbeAnswer>();
          for (const e of executors) {
            if (!b.connected()) break;
            const p = await b.probe(e, api);
            probes.set(e, p);
            if (p.renderer !== undefined && entry.renderer === UNMEASURED) entry.renderer = p.renderer;
          }
          const targets = (e: Phase2Executor): Measured<readonly TextureTarget[]> => {
            const info = probes.get(e)?.info;
            return info === undefined || info === UNMEASURED ? UNMEASURED : info.textureTargets;
          };
          const common = commonTarget(targets('poof'), targets('playcanvas'));
          log(`${id} / ${api}: common texture target ${common}; ${executors.map((e) => `${e} ${probes.get(e)?.status ?? 'not probed'} [${String(targets(e))}]`).join(', ')}`);
          for (const c of mine.filter((k) => k.api === api)) {
            if (!b.connected()) {
              cells.push(failedCell(c, b.version, 'browser: disconnected'));
              progress();
              continue;
            }
            const p = probes.get(c.executor) ?? { status: 'fail' as const, detail: 'not probed', info: UNMEASURED };
            try {
              cells.push(await runCell({ ...x, o }, c, p, common));
            } catch (e) {
              cells.push(failedCell(c, b.version, `cell: ${firstLine(e)}`));
            }
            progress();
          }
        }
      } finally {
        await b.close().catch(() => {});
      }
    }
  } finally {
    // A server that will not close must not lose the cells already run.
    await driver?.close().catch((e: unknown) => log(`closing the trial server: ${firstLine(e)}`));
  }
  return report(true);
}

/** True when a cell the run ran that is not a finding failed (a partial run then exits non-zero). */
export function partialFailed(r: Phase2Report): boolean {
  return r.cells.some((c) => c.role !== 'finding' && (c.status === 'fail' || c.status === 'not-built'));
}

/** `present` pages in installed Chrome at the shot views, each canvas saved as `<executor>-<api>-<view>.png`. */
export async function runShots(o: { worldDir: string; outDir: string; executors?: Phase2Executor[]; apis?: Phase2Api[]; log?: (s: string) => void }): Promise<{ file: string; ok: boolean; detail: string }[]> {
  const log = o.log ?? (() => {});
  const out: { file: string; ok: boolean; detail: string }[] = [];
  mkdirSync(o.outDir, { recursive: true });
  const server = await startTrialServer({ worldDir: o.worldDir });
  try {
    const browser = await launchBrowser('chrome-gpu', true);
    try {
      for (const executor of o.executors ?? PHASE2_EXECUTORS) {
        for (const api of o.apis ?? PHASE2_APIS) {
          for (const view of SHOT_VIEWS) {
            const file = join(o.outDir, `${executor}-${api}-${view}.png`);
            const q = new URLSearchParams({ mode: 'present', world: 'trial', executor, api, view, width: String(SHOT_SIZE.width), height: String(SHOT_SIZE.height) });
            let r: { ok: boolean; detail: string };
            try {
              r = await withPage(browser, SHOT_SIZE, async (page) => {
                await page.goto(`${server.url}host.html?${q}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
                await page.bringToFront();
                await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: PRESENT_PAGE_MS, polling: POLL_MS });
                const w = await page.evaluate(() => ({ status: window.__trial!.world!.status, detail: window.__trial!.world!.detail, present: window.__trial!.world!.present }));
                if (w.status !== 'pass') return { ok: false, detail: `${w.status}: ${w.detail}` };
                await page.frameLocator('iframe').locator('canvas').screenshot({ path: file });
                return { ok: true, detail: `${w.present?.drawCalls ?? '?'} draw calls, ${w.present?.triangles ?? '?'} triangles` };
              });
            } catch (e) {
              r = { ok: false, detail: isTimeout(e) ? 'timeout' : firstLine(e) };
            }
            log(`${executor} / ${api} / ${view}: ${r.ok ? `wrote ${file} (${r.detail})` : r.detail}`);
            out.push({ file, ...r });
          }
        }
      }
    } finally {
      await browser.close().catch(() => {});
    }
  } finally {
    await server.close();
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The commands

interface Io { log(s: string): void; error(s: string): void }

export const RUN_USAGE = [
  'usage: cli.ts phase2 run [--headed] [--only executor=<id>[,<id>]] [--browsers a,b] [--apis webgl2,webgpu] [--passes n] [--modes views,route,late,timed]',
  '                         [--route-limit n] [--timed-seconds s] [--world <dir>] [--out <dir>]',
  '       cli.ts phase2 sizes [--world <dir>] [--out <dir>]',
  '       cli.ts phase2 shots [--only executor=<id>[,<id>]] [--apis webgl2,webgpu] [--world <dir>] [--out <dir>]',
].join('\n');

/** A comma list of allowed values, each once (repeats dropped); undefined when empty or holding anything else. */
const list = <T extends string>(raw: string | undefined, allowed: readonly T[]): T[] | undefined => {
  const xs = [...new Set((raw ?? '').split(',').filter((s) => s !== ''))];
  return xs.length > 0 && xs.every((x) => (allowed as readonly string[]).includes(x)) ? (xs as T[]) : undefined;
};
const positiveInt = (raw: string | undefined): number | undefined => {
  const v = Number(raw);
  return Number.isSafeInteger(v) && v > 0 ? v : undefined;
};

export interface Phase2Args {
  cmd: 'run' | 'sizes' | 'shots';
  worldDir?: string;
  outDir?: string;
  options: Omit<Phase2RunOptions, 'worldDir' | 'thresholds' | 'filters' | 'references'>;
  /** The filters given, as `--name value`; any one makes a run partial. */
  filters: string[];
}

/** Parses `run`, `sizes` and `shots`. An option that takes a value refuses a missing one and one that starts with `--`. */
export function parsePhase2Args(argv: string[]): Phase2Args | { error: string } {
  const cmd = argv[0];
  if (cmd !== 'run' && cmd !== 'sizes' && cmd !== 'shots') return { error: `unknown command ${String(cmd)}` };
  const out: Phase2Args = { cmd, options: {}, filters: [] };
  const o = out.options;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headed') {
      if (cmd !== 'run') return { error: `${cmd} takes no --headed` };
      o.headed = true;
      continue;
    }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) return { error: `${a} expects a value${v === undefined ? '' : `, not ${v}`}` };
    i++;
    if (a === '--world') { out.worldDir = v; continue; }
    if (a === '--out') { out.outDir = v; continue; }
    if (cmd === 'sizes') return { error: `unknown argument ${a}` };
    if (a === '--only') {
      const m = /^executor=(.+)$/.exec(v);
      const xs = m ? list(m[1], PHASE2_EXECUTORS) : undefined;
      if (!xs) return { error: `--only expects executor=<${PHASE2_EXECUTORS.join('|')}>[,...]` };
      o.executors = xs;
    } else if (a === '--apis') {
      const xs = list(v, PHASE2_APIS);
      if (!xs) return { error: '--apis expects a comma list of webgl2, webgpu' };
      o.apis = xs;
    } else if (cmd === 'shots') {
      return { error: `unknown argument ${a}` };
    } else if (a === '--browsers') {
      const xs = list(v, PHASE2_BROWSERS);
      if (!xs) return { error: `--browsers expects a comma list of ${PHASE2_BROWSERS.join(', ')}` };
      o.browsers = xs;
    } else if (a === '--modes') {
      const xs = list(v, MODE_ORDER);
      if (!xs) return { error: `--modes expects a comma list of ${MODE_ORDER.join(', ')}` };
      o.modes = xs;
    } else if (a === '--passes') {
      const n = positiveInt(v);
      if (n === undefined) return { error: '--passes expects a positive integer' };
      o.passes = n;
    } else if (a === '--route-limit') {
      const n = positiveInt(v);
      if (n === undefined) return { error: '--route-limit expects a positive integer' };
      o.routeLimit = n;
    } else if (a === '--timed-seconds') {
      const n = Number(v);
      if (!(Number.isFinite(n) && n > 0)) return { error: '--timed-seconds expects a positive number' };
      o.timedSeconds = n;
    } else return { error: `unknown argument ${a}` };
    out.filters.push(`${a} ${v}`);
  }
  return out;
}

/**
 * `run`, `sizes` and `shots`. Exit 2 on bad arguments, for a full run while the thresholds are not frozen or without
 * `--headed`, and for references that do not belong to the world. `run` rewrites `<base>.inprogress.json` after every
 * cell mode and renames it to `<base>.json` at the end; a full run in which no world page answered writes nothing over
 * the evidence and exits 1; a partial run exits 1 when a cell it ran that is not a finding failed.
 * `thresholds`, `driver` and `references`: tests only (the run reads `thresholds.json`, drives Playwright and opens the world otherwise).
 */
export async function runPhase2Command(argv: string[], io: Io, d: { worldDir: string; thresholds?: Thresholds; driver?: PageDriver; references?: OpenedReferences }): Promise<number> {
  const bad = (why: string): number => {
    io.error(`${why}\n${RUN_USAGE}`);
    return 2;
  };
  const args = parsePhase2Args(argv);
  if ('error' in args) return bad(args.error);
  const worldDir = args.worldDir ?? d.worldDir;
  const { outDir, options: o, filters } = args;
  if (!worldDir) return bad('--world expects a folder');
  if (args.cmd === 'sizes') {
    const { measureSizes, sizesMarkdown } = await import('./sizes.ts');
    const r = await measureSizes({ worldDir, at: new Date().toISOString(), commit: gitCommit() });
    const md = sizesMarkdown(r);
    io.log(md);
    if (outDir !== undefined) {
      mkdirSync(outDir, { recursive: true });
      const report = { ...r, executors: r.executors.map((e) => ({ ...e, bundle: { rawBytes: e.bundle.rawBytes, brotliBytes: e.bundle.brotliBytes, files: e.bundle.files.map((f) => f.name) } })) };
      writeFileSync(join(outDir, 'phase2-sizes.json'), `${JSON.stringify(report, null, 2)}\n`);
      writeFileSync(join(outDir, 'phase2-sizes.md'), md);
      io.log(`wrote ${join(outDir, 'phase2-sizes.json')} and .md`);
    }
    return 0;
  }
  if (args.cmd === 'shots') {
    const shots = await runShots({ worldDir, outDir: outDir ?? join(EVIDENCE, 'phase2-views'), ...(o.executors ? { executors: o.executors } : {}), ...(o.apis ? { apis: o.apis } : {}), log: io.log });
    const failed = shots.filter((s) => !s.ok);
    io.log(`${shots.length - failed.length} of ${shots.length} screenshots written`);
    return failed.length === 0 ? 0 : 1;
  }
  const thresholds = d.thresholds ?? (JSON.parse(readFileSync(THRESHOLDS_FILE, 'utf8')) as Thresholds);
  const partial = filters.length > 0;
  if (!partial && thresholds.frozen !== true) {
    return bad('a full run refuses to start while standard/trials/phase2/thresholds.json says "frozen": false: it could write no verdict. Calibrate with --only executor=poof (a partial run), then freeze the thresholds');
  }
  if (!partial && o.headed !== true) {
    // Measured 2026-12-19: headless Firefox has no WebGPU adapter (its required WebGPU cells would be unsupported), and the timed traversal needs a visible page.
    return bad('a full run needs --headed: headless Firefox has no WebGPU adapter, and the timed traversal needs a visible page');
  }
  const references = d.references ?? (await openReferences(worldDir, { full: !partial }));
  if ('error' in references) return bad(references.error);
  const dir = outDir ?? EVIDENCE;
  mkdirSync(dir, { recursive: true });
  const base = partial ? 'phase2-static.partial' : 'phase2-static';
  const inProgress = join(dir, `${base}.inprogress.json`);
  const writeJson = (file: string, r: Phase2Report): void => writeFileSync(file, `${JSON.stringify(r, null, 2)}\n`);
  io.log(`writing ${inProgress} after every cell mode`);
  const report = await runPhase2Matrix({
    ...o, worldDir, thresholds, filters, references, log: io.log, onProgress: (r) => writeJson(inProgress, r), ...(d.driver ? { driver: d.driver } : {}),
  });
  if (!partial && report.worldResults === 0) {
    writeJson(inProgress, { ...report, partial: true, filters: [...report.filters, 'no world page answered'] });
    io.error(`no world page answered a result: the evidence is unchanged; what the run saw is in ${inProgress}`);
    return 1;
  }
  writeJson(inProgress, report);
  renameSync(inProgress, join(dir, `${base}.json`));
  writeFileSync(join(dir, `${base}.md`), phase2Markdown(report));
  const v = phaseCheck(report);
  io.log(`wrote ${join(dir, `${base}.json`)} and .md (${(report.ms / 1000).toFixed(1)} s)`);
  if (v.verdict === 'no-verdict') {
    io.log(`no verdict: ${v.noVerdict.join('; ')}${partial ? '; the committed evidence is unchanged' : ''}`);
    if (!partial) return 1;
    const failed = partialFailed(report);
    if (failed) io.error('a cell this run ran failed (findings cells do not count)');
    return failed ? 1 : 0;
  }
  io.log(`phase check: ${v.verdict}${v.reasons.length > 0 ? ` (${v.reasons.length} blocking condition(s), ${v.missing.length} required cell(s) missing)` : ''}`);
  return v.pass ? 0 : 1;
}
