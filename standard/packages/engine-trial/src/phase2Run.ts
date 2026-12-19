/**
 * Phase 2's run: three renderers through the cooked 1 km world in real browsers (`cli.ts phase2 run`), the download
 * sizes (`phase2 sizes`, `sizes.ts`) and the look screenshots (`phase2 shots`). Everything outside the world page:
 * the page's modes are `harness/world.ts`'s.
 *
 * Per browser, per API: one probe page per executor (the phase 1a probe frame, which answers the executor's info or
 * `unsupported`) gives each executor's texture targets; the common target is the first of `COMMON_TARGET_ORDER` that
 * executors 1 and 2 (poof, playcanvas) both accept, and every page of that browser and API is given it. An executor
 * that does not accept it runs its own first target, and the report says so.
 *
 * Per cell, one fresh page per mode in the order views (one page per view: the mode takes one pose), route (every
 * pass in one page), late, timed (brought to the front first: a hidden page throttles animation frames). The views'
 * captures are compared with the CPU references in the runner (the views mode answers the capture; the route compares
 * in the frame). A page that fails or times out fails its mode with the detail and the run goes on. SwiftShader cells
 * run the views only (ruling R34); PlayCanvas with `release-sources` runs the settled route only, in Chrome.
 *
 * Every timeout is a named constant of at least three times the duration measured on this machine.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, release, type } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import type { ExecutorInfo, TextureTarget } from '@pof-std/engine-render3d';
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
import { readReference, type ReferenceIndex } from './references.ts';
import type { BrowserId, CellStatus } from './report.ts';
import { startTrialServer, type TrialServer } from './server.ts';

// Timeouts (measured on this machine with installed Chrome, Poof on WebGPU; each at least three times that).
/** The page's own load. */
export const LOAD_TIMEOUT_MS = 60_000;
/** The phase 1a probe frame answers in a few seconds. */
export const PROBE_PAGE_MS = 60_000;
/**
 * One view page: a cold start and one settle, measured at 2.8 to 12.5 s (Poof; the twelve together 69 s on WebGPU and
 * 110 s on WebGL2). Generous, because PlayCanvas compiles pipelines on first use and Firefox has not been timed.
 */
export const VIEW_PAGE_MS = 180_000;
/** One view page on SwiftShader: capped (R34); a timeout there is a recorded finding. */
export const SWIFTSHADER_VIEW_PAGE_MS = 240_000;
/**
 * One settled pass of the full route: about 2.05 minutes on WebGPU (4.1 minutes for two), 168.6 s for a one-pass page
 * on WebGL2 with its cold start. The page's timeout is three times this per pass.
 */
export const ROUTE_PASS_MS = 170_000;
/** The late-arrival sequence on the trial world: 21.8 s measured (Poof, WebGL2, installed Chrome). */
export const LATE_PAGE_MS = 300_000;
/** The full timed traversal: about 201 s at 32 m/s plus the start settle. */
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
const UNMEASURED = 'unmeasured';
const SOFTWARE = 'not run on a software rasteriser';
const RELEASE_SOURCES_ONLY = 'release-sources runs the settled route only';

export interface Phase2RunOptions {
  worldDir: string;
  thresholds: Thresholds;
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

interface ProbeAnswer { status: CellStatus; detail: string; info: Measured<ExecutorInfo>; renderer?: string }

/** A world page's result as it crosses to the runner: the views' buffers as arrays, the route's captures as ids. */
type PageViews = Omit<ViewsResult, 'entityIds' | 'depth' | 'color'> & { ids: number[]; depth: number[] };
type PageWorld = Omit<TrialWorldResult, 'views' | 'route'> & { views?: PageViews; route?: RouteRecord };
interface PageAnswer { world?: PageWorld; error?: string; ms: number }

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

async function probe(browser: Browser, url: string, executor: Phase2Executor, api: Phase2Api): Promise<ProbeAnswer> {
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
async function worldPage(browser: Browser, url: string, query: string, o: { viewport: { width: number; height: number }; timeoutMs: number; front?: boolean }): Promise<PageAnswer> {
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

/** The reference index of a policy, read once from `<world>/.refs/<policy>/index.json`. */
function referenceReader(worldDir: string): (policy: string) => ReferenceIndex | undefined {
  const cache = new Map<string, ReferenceIndex | undefined>();
  return (policy) => {
    if (!cache.has(policy)) {
      const file = join(worldDir, '.refs', policy, 'index.json');
      cache.set(policy, existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ReferenceIndex) : undefined);
    }
    return cache.get(policy);
  };
}

const notRun = <T>(detail: string): ModeRecord<T> => ({ status: 'not-run', detail, ms: UNMEASURED, result: UNMEASURED });
const pageFailed = <T>(a: PageAnswer): ModeRecord<T> => ({ status: 'fail', detail: a.error ?? 'no result', ms: a.ms, result: UNMEASURED });

interface CellContext {
  browser: Browser;
  url: string;
  o: Phase2RunOptions;
  refs: (policy: string) => ReferenceIndex | undefined;
}

function baseQuery(c: PlannedCell, target: TextureTarget | 'auto', mode: string): URLSearchParams {
  const q = new URLSearchParams({ mode, world: 'trial', executor: c.executor, api: c.api, target });
  if (c.config === 'release-sources') q.set('executorConfig', 'release-sources');
  return q;
}

/** The twelve views, one page each, every capture compared with its reference in the runner. */
async function runViews(x: CellContext, c: PlannedCell, target: TextureTarget | 'auto', seen: (w: PageWorld) => void): Promise<ModeRecord<ViewsRecord>> {
  const index = x.refs('levels-v1');
  if (index === undefined) return { status: 'fail', detail: 'the world has no references at .refs/levels-v1 (run npm run trial:phase2 -- refs)', ms: UNMEASURED, result: UNMEASURED };
  const views: ViewRecord[] = [];
  let ms = 0;
  let stop: CellStatus | undefined;
  for (const id of PHASE2_VIEW_IDS) {
    const entry = index.entries.find((e) => e.id === id);
    if (entry === undefined) {
      views.push({ id, status: 'fail', detail: 'no reference entry', pass: false, comparison: UNMEASURED, coverageProblems: UNMEASURED, lifecycle: UNMEASURED, reconcile: UNMEASURED, ms: 0 });
      continue;
    }
    const q = baseQuery(c, target, 'views');
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch'] as const) q.set(k, String(entry.pose[k]));
    const timeoutMs = c.browser === 'chromium-swiftshader' ? SWIFTSHADER_VIEW_PAGE_MS : VIEW_PAGE_MS;
    const a = await worldPage(x.browser, x.url, q.toString(), { viewport: WORLD_VIEWPORT, timeoutMs });
    ms += a.ms;
    const w = a.world;
    if (w === undefined) {
      views.push({ id, status: 'fail', detail: a.error ?? 'no result', pass: false, comparison: UNMEASURED, coverageProblems: UNMEASURED, lifecycle: UNMEASURED, reconcile: UNMEASURED, ms: a.ms });
      continue;
    }
    seen(w);
    if (w.status === 'unsupported' || w.status === 'not-built') {
      stop = w.status;
      views.push({ id, status: w.status, detail: w.detail, pass: false, comparison: UNMEASURED, coverageProblems: UNMEASURED, lifecycle: UNMEASURED, reconcile: UNMEASURED, ms: a.ms });
      break;
    }
    const v = w.views;
    let comparison: Measured<Comparison> = UNMEASURED;
    let detail = w.detail;
    if (v !== undefined) {
      try {
        const ref = readReference(new Uint8Array(readFileSync(join(x.o.worldDir, '.refs', index.policy, entry.file))), index.size);
        comparison = compareCapture(
          ref, { width: v.width, height: v.height, entityIds: Uint32Array.from(v.ids), depth: Float32Array.from(v.depth) },
          { near: entry.pose.near, far: entry.pose.far }, x.o.thresholds, new Set(entry.terrainEntities),
        );
      } catch (e) {
        detail = [detail, `comparison: ${firstLine(e)}`].filter((s) => s !== '').join('; ');
      }
    }
    views.push({
      id, status: w.status, detail, pass: w.status === 'pass' && comparison !== UNMEASURED && comparison.pass, comparison,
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
  const a = await worldPage(x.browser, x.url, q.toString(), { viewport, timeoutMs, front: mode === 'timed' });
  const w = a.world;
  if (w === undefined) return pageFailed(a);
  seen(w);
  const head = { status: w.status, detail: w.detail, ms: a.ms };
  if (mode === 'route') return { ...head, result: w.route ?? UNMEASURED };
  if (mode === 'late') return { ...head, result: w.late === undefined ? UNMEASURED : { ...w.late, zeroLiveAtEnd: UNMEASURED } };
  return { ...head, result: w.timed === undefined ? UNMEASURED : { ...w.timed, valid: w.timed.visibleThroughout } };
}

const STATUS_RANK: Record<CellStatus, number> = { pass: 0, unsupported: 1, 'not-built': 2, fail: 3 };

/** One cell: its modes in order, each its own page(s); a page answering unsupported or not-built ends the cell. */
async function runCell(x: CellContext, c: PlannedCell, version: string, probe: ProbeAnswer, common: Measured<TextureTarget>): Promise<Phase2Cell> {
  const log = x.o.log ?? (() => {});
  const own: Measured<readonly TextureTarget[]> = probe.info === UNMEASURED ? UNMEASURED : probe.info.textureTargets;
  const target = targetFor(own, common);
  const cell: Phase2Cell = {
    browser: c.browser, browserVersion: version, api: c.api, executor: c.executor, config: c.config, role: roleOf(c),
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
  }
  const ran = MODE_ORDER.map((m) => modeOf(cell, m)).filter((r) => r.status !== 'not-run');
  const worst = ran.reduce<CellStatus>((s, r) => (STATUS_RANK[r.status as CellStatus] > STATUS_RANK[s] ? (r.status as CellStatus) : s), 'pass');
  cell.status = worst;
  cell.detail = MODE_ORDER.filter((m) => { const s = modeOf(cell, m).status; return s !== 'pass' && s !== 'not-run'; })
    .map((m) => `${m}: ${modeOf(cell, m).status}`).join('; ');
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

/** Runs the planned cells, one browser at a time, and never rejects for a cell. */
export async function runPhase2Matrix(o: Phase2RunOptions): Promise<Phase2Report> {
  const t0 = performance.now();
  const at = new Date().toISOString();
  const log = o.log ?? (() => {});
  const plan = planPhase2Cells(o);
  const cells: Phase2Cell[] = [];
  const browsers: Phase2Browser[] = [];
  const refs = referenceReader(o.worldDir);
  let server: TrialServer | undefined;
  try {
    if (plan.length > 0) server = await startTrialServer({ worldDir: o.worldDir });
    const url = server?.url ?? '';
    for (const id of [...new Set(plan.map((c) => c.browser))]) {
      const mine = plan.filter((c) => c.browser === id);
      let browser: Browser;
      try {
        browser = await launchBrowser(id, o.headed === true);
      } catch (e) {
        const detail = `launch: ${firstLine(e)}`;
        log(`${id}: ${detail}`);
        browsers.push({ id, version: UNMEASURED, renderer: UNMEASURED });
        for (const c of mine) cells.push(failedCell(c, UNMEASURED, detail));
        continue;
      }
      const version = browserVersion(browser);
      let renderer: Measured<string> = UNMEASURED;
      try {
        for (const api of [...new Set(mine.map((c) => c.api))]) {
          // Executors 1 and 2 decide the common target, so both are probed whatever the filter.
          const executors = [...new Set<Phase2Executor>(['poof', 'playcanvas', ...mine.filter((c) => c.api === api).map((c) => c.executor)])];
          const probes = new Map<Phase2Executor, ProbeAnswer>();
          for (const e of executors) {
            if (!browser.isConnected()) break;
            const p = await probe(browser, url, e, api);
            probes.set(e, p);
            if (p.renderer !== undefined && renderer === UNMEASURED) renderer = p.renderer;
          }
          const targets = (e: Phase2Executor): Measured<readonly TextureTarget[]> => {
            const info = probes.get(e)?.info;
            return info === undefined || info === UNMEASURED ? UNMEASURED : info.textureTargets;
          };
          const common = commonTarget(targets('poof'), targets('playcanvas'));
          log(`${id} / ${api}: common texture target ${common}; ${executors.map((e) => `${e} ${probes.get(e)?.status ?? 'not probed'} [${String(targets(e))}]`).join(', ')}`);
          for (const c of mine.filter((x) => x.api === api)) {
            if (!browser.isConnected()) {
              cells.push(failedCell(c, version, 'browser: disconnected'));
              continue;
            }
            const p = probes.get(c.executor) ?? { status: 'fail' as const, detail: 'not probed', info: UNMEASURED };
            try {
              cells.push(await runCell({ browser, url, o, refs }, c, version, p, common));
            } catch (e) {
              cells.push(failedCell(c, version, `cell: ${firstLine(e)}`));
            }
          }
        }
      } finally {
        await browser.close().catch(() => {});
      }
      browsers.push({ id, version, renderer });
    }
  } finally {
    await server?.close();
  }
  const gpu = (['chrome-gpu', 'firefox'] as const).map((b) => browsers.find((x) => x.id === b)?.renderer).find((r) => r !== undefined && r !== UNMEASURED) ?? UNMEASURED;
  const index = refs('levels-v1');
  return {
    format: PHASE2_FORMAT, at, commit: gitCommit(), partial: o.filters.length > 0, filters: o.filters,
    machine: { os: `${type()} ${release()} ${arch()}`, cpu: cpus()[0]?.model.trim() || UNMEASURED, gpu },
    browsers, thresholds: o.thresholds,
    world: { name: o.worldDir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? o.worldDir, catalogSha256: index?.catalogSha256 ?? UNMEASURED, policy: index?.policy ?? UNMEASURED },
    ms: performance.now() - t0, cells,
  };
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

const list = <T extends string>(raw: string | undefined, allowed: readonly T[]): T[] | undefined => {
  const xs = (raw ?? '').split(',').filter((s) => s !== '');
  return xs.length > 0 && xs.every((x) => (allowed as readonly string[]).includes(x)) ? (xs as T[]) : undefined;
};
const positiveInt = (raw: string | undefined): number | undefined => {
  const v = Number(raw);
  return Number.isSafeInteger(v) && v > 0 ? v : undefined;
};

/** `run`, `sizes` and `shots`. Exit 2 on bad arguments and for a full run while the thresholds are not frozen. */
/** `thresholds`: tests only (the run reads `thresholds.json` otherwise). */
export async function runPhase2Command(argv: string[], io: Io, d: { worldDir: string; thresholds?: Thresholds }): Promise<number> {
  const cmd = argv[0];
  const bad = (why: string): number => {
    io.error(`${why}\n${RUN_USAGE}`);
    return 2;
  };
  let worldDir = d.worldDir;
  let outDir: string | undefined;
  const filters: string[] = [];
  const o: Omit<Phase2RunOptions, 'worldDir' | 'thresholds' | 'filters'> = {};
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--world') { worldDir = v ?? ''; i++; continue; }
    if (a === '--out') { outDir = v; i++; if (!outDir) return bad('--out expects a folder'); continue; }
    if (cmd === 'sizes') return bad(`unknown argument ${a}`);
    if (a === '--only') {
      const m = /^executor=(.+)$/.exec(v ?? '');
      const xs = m ? list(m[1], PHASE2_EXECUTORS) : undefined;
      if (!xs) return bad(`--only expects executor=<${PHASE2_EXECUTORS.join('|')}>[,...]`);
      o.executors = xs;
    } else if (a === '--apis') {
      const xs = list(v, PHASE2_APIS);
      if (!xs) return bad('--apis expects a comma list of webgl2, webgpu');
      o.apis = xs;
    } else if (cmd === 'shots') {
      return bad(`unknown argument ${a}`);
    } else if (a === '--headed') {
      o.headed = true;
      continue;
    } else if (a === '--browsers') {
      const xs = list(v, PHASE2_BROWSERS);
      if (!xs) return bad(`--browsers expects a comma list of ${PHASE2_BROWSERS.join(', ')}`);
      o.browsers = xs;
    } else if (a === '--modes') {
      const xs = list(v, MODE_ORDER);
      if (!xs) return bad(`--modes expects a comma list of ${MODE_ORDER.join(', ')}`);
      o.modes = xs;
    } else if (a === '--passes') {
      const n = positiveInt(v);
      if (n === undefined) return bad('--passes expects a positive integer');
      o.passes = n;
    } else if (a === '--route-limit') {
      const n = positiveInt(v);
      if (n === undefined) return bad('--route-limit expects a positive integer');
      o.routeLimit = n;
    } else if (a === '--timed-seconds') {
      const n = Number(v);
      if (!(Number.isFinite(n) && n > 0)) return bad('--timed-seconds expects a positive number');
      o.timedSeconds = n;
    } else return bad(`unknown argument ${a}`);
    filters.push(`${a} ${v}`);
    i++;
  }
  if (!worldDir) return bad('--world expects a folder');
  if (cmd === 'sizes') {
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
  if (cmd === 'shots') {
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
  const report = await runPhase2Matrix({ ...o, worldDir, thresholds, filters, log: io.log });
  const dir = outDir ?? EVIDENCE;
  mkdirSync(dir, { recursive: true });
  const base = partial ? 'phase2-static.partial' : 'phase2-static';
  const md = phase2Markdown(report);
  writeFileSync(join(dir, `${base}.json`), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(dir, `${base}.md`), md);
  const v = phaseCheck(report);
  io.log(`wrote ${join(dir, `${base}.json`)} and .md (${(report.ms / 1000).toFixed(1)} s)`);
  if (v.verdict === 'no-verdict') {
    io.log(`no verdict: ${v.noVerdict.join('; ')}${partial ? '; the committed evidence is unchanged' : ''}`);
    return partial ? 0 : 1;
  }
  io.log(`phase check: ${v.verdict}${v.reasons.length > 0 ? ` (${v.reasons.length} blocking condition(s), ${v.missing.length} required cell(s) missing)` : ''}`);
  return v.pass ? 0 : 1;
}
