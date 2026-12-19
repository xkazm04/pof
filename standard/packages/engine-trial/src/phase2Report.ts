/**
 * Phase 2's report (`pof.trial-phase2/1`) and its two readings: the phase check and the Markdown. Pure: no Node, no
 * browser. The run that fills it is `phase2Run.ts`.
 *
 * A cell is one browser, one graphics API, one executor and one executor configuration. Its pages ran the world
 * frame's modes in the order views (one page per view), route (every pass in one page), late, timed; each mode keeps
 * what its page answered (`harness/world.ts`'s result types), with the route's diagnosis captures reduced to their ids.
 * Every figure the run did not observe is `unmeasured`, never 0 (ruling 7).
 */
import type { ExecutorInfo, TextureTarget } from '@pof-std/engine-render3d';
import type { RuntimeStats } from '@pof-std/engine-stream';
import type { LateResult, RouteResult, TimedResult } from '../harness/world.ts';
import type { PolicyRecord } from '../harness/worldOpen.ts';
import type { Comparison, Thresholds } from './compare.ts';
import type { Measured } from './phase2.ts';
import type { BrowserId, CellStatus } from './report.ts';

export const PHASE2_FORMAT = 'pof.trial-phase2/1';
export type Phase2Executor = 'poof' | 'playcanvas' | 'wgpu';
export type Phase2Api = 'webgl2' | 'webgpu';
/** `release-sources`: PlayCanvas drops each texture's sources once uploaded (`executorConfig=release-sources`). */
export type ExecutorConfig = 'default' | 'release-sources';
export type ModeName = 'views' | 'route' | 'late' | 'timed';

export const PHASE2_EXECUTORS: readonly Phase2Executor[] = ['poof', 'playcanvas', 'wgpu'];
export const PHASE2_APIS: readonly Phase2Api[] = ['webgl2', 'webgpu'];
export const PHASE2_BROWSERS: readonly BrowserId[] = ['chrome-gpu', 'firefox', 'chromium-swiftshader'];
export const MODE_ORDER: readonly ModeName[] = ['views', 'route', 'late', 'timed'];
/** The texture targets in the order the common one is chosen: the first that executors 1 and 2 both accept. */
export const COMMON_TARGET_ORDER: readonly TextureTarget[] = ['bc7', 'astc4x4', 'etc2', 'rgba8'];
/** The route of the settled exit check, and its poses: transitions 0 to 100 (`ROUTE_TRANSITIONS + 1` of `harness/worldRoute.ts`). */
export const EXIT_ROUTE = 'rural-fast';
export const EXIT_ROUTE_POSES = 101;
/** The desktop envelope's working set, 800 MiB: no settled pass may hold more in the ledger. */
export const LEDGER_CEILING = 838_860_800;
/** The twelve outdoor views (`src/views.ts` `VIEW_IDS`), repeated here so this module stays free of the views' imports. */
export const PHASE2_VIEW_IDS: readonly string[] = [
  'spawn-eye', 'town-centre-eye', 'town-centre-oblique', 'bridge-west-eye', 'bridge-west-oblique', 'cliff-top-eye', 'cliff-top-oblique',
  'far-corner-eye', 'far-corner-oblique', 'rural-fast-25', 'rural-fast-50', 'rural-fast-75',
];

/**
 * What a cell is to the phase: `required` (it must pass), `finding` (recorded, never blocking: SwiftShader cells and
 * the kernel on WebGL2) or `reported` (PlayCanvas with `release-sources`, its settled route in Chrome).
 */
export type CellRole = 'required' | 'finding' | 'reported';

/** A mode's page and what it answered. `not-run` (filtered out, or not run on a software rasteriser) carries why in `detail`. */
export interface ModeRecord<T> {
  status: CellStatus | 'not-run';
  /** Empty only for a pass. */
  detail: string;
  /** Wall time of the mode's pages in the runner (load included); `unmeasured` when no page ran. */
  ms: Measured<number>;
  /** What the page answered; `unmeasured` when it gave no result (not run, a load failure, a timeout). */
  result: Measured<T>;
}

/** One of the twelve views: its page's own checks and the runner's comparison with the CPU reference. */
export interface ViewRecord {
  id: string;
  /** The page's status: settled at the pose with no coverage or lifecycle problem. */
  status: CellStatus;
  detail: string;
  /** The page passed and the comparison passed. */
  pass: boolean;
  /** `compareCapture` of the page's capture against the reference, in the runner; `unmeasured` when there was no capture. */
  comparison: Measured<Comparison>;
  coverageProblems: Measured<number>;
  lifecycle: Measured<string[]>;
  reconcile: Measured<RuntimeStats['reconcile']>;
  /** The view page's wall time; `unmeasured` when no page ran for it. */
  ms: Measured<number>;
}

export interface ViewsRecord { views: ViewRecord[]; passed: number; failed: number }

/** The route result as kept: the diagnosis captures' buffers are dropped (they serve a look, not the report), their ids kept. */
export type RouteRecord = Omit<RouteResult, 'captures'> & { captures: { pass: number; id: string }[] };

/**
 * The late-arrival result, and whether the run ended with zero live reservations: the page's `release.zero` (what
 * `releaseAll` left after the last step). `unmeasured` only for a result without release figures, and an unmeasured
 * figure never passes the phase check.
 */
export type LateRecord = LateResult & { zeroLiveAtEnd: Measured<boolean> };

/** The timed traversal as answered; `valid` is false when the page was hidden on some frame (its frame times are then throttled). */
export type TimedRecord = TimedResult & { valid: boolean };

export interface Phase2Cell {
  browser: BrowserId;
  browserVersion: string;
  api: Phase2Api;
  executor: Phase2Executor;
  config: ExecutorConfig;
  role: CellRole;
  /** The worst status of the modes that ran (`unsupported` when the browser lacks the API); the phase check reads the modes. */
  status: CellStatus;
  detail: string;
  /** The texture target every page of the cell was given, and the browser and API's common target. */
  target: Measured<TextureTarget>;
  commonTarget: Measured<TextureTarget>;
  onCommonTarget: Measured<boolean>;
  info: Measured<ExecutorInfo>;
  decode: Measured<'worker' | 'inprocess'>;
  policy: Measured<PolicyRecord>;
  views: ModeRecord<ViewsRecord>;
  route: ModeRecord<RouteRecord>;
  late: ModeRecord<LateRecord>;
  timed: ModeRecord<TimedRecord>;
}

export interface Phase2Browser { id: BrowserId; version: string; renderer: Measured<string> }

export interface Phase2Report {
  format: typeof PHASE2_FORMAT;
  at: string;
  commit: string;
  /** Any filter given (`--only`, `--browsers`, `--passes`, `--modes`, `--route-limit`, `--timed-seconds`): never a verdict. */
  partial: boolean;
  filters: string[];
  machine: { os: string; cpu: string; gpu: string };
  browsers: Phase2Browser[];
  /** `standard/trials/phase2/thresholds.json` as the run read it; without `frozen: true` there is no verdict. */
  thresholds: Thresholds;
  /** The world as its own documents say: the catalog sha256 `world.json` records (the catalog checked against it), and the level policy every page uses. */
  world: { name: string; catalogSha256: Measured<string>; policy: Measured<string> };
  /**
   * The references the views were compared with, recorded apart from the world: the index's catalog, policy and size
   * (each must equal the world's, or the run is refused before a browser launches) and the sha256 of `index.json`.
   */
  references: { catalogSha256: Measured<string>; policy: Measured<string>; size: Measured<{ width: number; height: number }>; indexSha256: Measured<string> };
  /** World pages that answered a result; a full run with none writes no evidence. */
  worldResults: number;
  /** Wall time of the whole run. */
  ms: number;
  cells: Phase2Cell[];
}

export interface CellKey2 { browser: BrowserId; api: Phase2Api; executor: Phase2Executor; config: ExecutorConfig }

/** Executors 1 and 2 on WebGL2 and WebGPU, executor 3 on WebGPU, in installed Chrome and Firefox, default configuration. */
export function requiredPhase2Cells(): CellKey2[] {
  const out: CellKey2[] = [];
  for (const browser of ['chrome-gpu', 'firefox'] as const) {
    for (const api of PHASE2_APIS) for (const executor of ['poof', 'playcanvas'] as const) out.push({ browser, api, executor, config: 'default' });
    out.push({ browser, api: 'webgpu', executor: 'wgpu', config: 'default' });
  }
  return out;
}

/** The role of a cell: required as listed above, `reported` for a non-default configuration, `finding` otherwise. */
export function roleOf(k: CellKey2): CellRole {
  if (k.config !== 'default') return 'reported';
  return requiredPhase2Cells().some((r) => sameCell(r, k)) ? 'required' : 'finding';
}

export const sameCell = (a: CellKey2, b: CellKey2): boolean =>
  a.browser === b.browser && a.api === b.api && a.executor === b.executor && a.config === b.config;

export const cellName = (k: CellKey2): string => `${k.browser} / ${k.api} / ${k.executor}${k.config === 'default' ? '' : ` (${k.config})`}`;

export interface Phase2Verdict {
  /** `no-verdict` for a partial run or while the thresholds are not frozen, whatever the cells say. */
  verdict: 'pass' | 'blocked' | 'no-verdict';
  pass: boolean;
  /** Why there is no verdict (empty when there is one). */
  noVerdict: string[];
  /** Each blocking condition, prefixed with its cell. */
  reasons: string[];
  /** Required cells absent from the report. */
  missing: CellKey2[];
}

/** Why a required cell does not meet the phase's conditions; empty when it does. */
export function cellProblems(c: Phase2Cell, thresholds: Thresholds): string[] {
  const why: string[] = [];
  if (c.status === 'unsupported') return [`unsupported: ${c.detail}`];
  if (c.onCommonTarget !== true) {
    why.push(c.onCommonTarget === false
      ? `ran texture target ${String(c.target)}, not the common target ${String(c.commonTarget)}`
      : 'the common texture target is unmeasured');
  }
  why.push(...viewsProblems(c.views));
  why.push(...routeProblems(c.route, thresholds));
  why.push(...lateProblems(c.late));
  return why;
}

function modeGate<T>(name: ModeName, m: ModeRecord<T>): string | undefined {
  if (m.status === 'not-run') return `${name}: not run (${m.detail})`;
  if (m.result === 'unmeasured') return `${name}: ${m.status}, no result${m.detail ? ` (${m.detail})` : ''}`;
  return undefined;
}

function viewsProblems(m: ModeRecord<ViewsRecord>): string[] {
  const gate = modeGate('views', m);
  if (gate !== undefined || m.result === 'unmeasured') return [gate ?? 'views: no result'];
  const why: string[] = [];
  const seen = new Set(m.result.views.map((v) => v.id));
  const absent = PHASE2_VIEW_IDS.filter((id) => !seen.has(id));
  if (absent.length > 0) why.push(`views: ${absent.length} of the twelve views absent (${absent.join(', ')})`);
  for (const v of m.result.views) {
    if (v.pass) continue;
    const because = [...(v.detail ? [v.detail] : []), ...(v.comparison === 'unmeasured' ? ['no comparison'] : v.comparison.why)];
    why.push(`views: ${v.id} failed${because.length > 0 ? `: ${because.join('; ')}` : ''}`);
  }
  return why;
}

function routeProblems(m: ModeRecord<RouteRecord>, thresholds: Thresholds): string[] {
  const gate = modeGate('route', m);
  if (gate !== undefined || m.result === 'unmeasured') return [gate ?? 'route: no result'];
  const r = m.result;
  const why: string[] = [];
  if (m.status !== 'pass') why.push(`route: ${m.status}${m.detail ? `: ${m.detail}` : ''}`);
  if (r.route !== EXIT_ROUTE) why.push(`route: walked ${r.route}, not ${EXIT_ROUTE}`);
  if (r.fullPoses !== EXIT_ROUTE_POSES) why.push(`route: the route has ${r.fullPoses} poses, not ${EXIT_ROUTE_POSES}`);
  if (!r.exitCheck.pass) {
    const e = r.exitCheck;
    why.push(`route: not an exit-check pass (complete ${e.complete}, two passes ${e.twoPasses}, high water within 2 % ${String(e.highWaterWithin2Pct)}, refused at ceiling ${e.refusedAtCeiling})`);
  }
  for (const p of r.passes) {
    if (p.ledgerPeakTotal > LEDGER_CEILING) why.push(`route: pass ${p.pass}'s ledger peak ${p.ledgerPeakTotal} bytes is above ${LEDGER_CEILING}`);
  }
  if (!r.release.zero) why.push('route: the release left reservations or executor resources');
  if (JSON.stringify(r.thresholds) !== JSON.stringify(thresholds)) why.push('route: compared under other thresholds than the report records');
  return why;
}

function lateProblems(m: ModeRecord<LateRecord>): string[] {
  const gate = modeGate('late', m);
  if (gate !== undefined || m.result === 'unmeasured') return [gate ?? 'late: no result'];
  const r = m.result;
  const why: string[] = [];
  if (m.status !== 'pass') why.push(`late: ${m.status}${m.detail ? `: ${m.detail}` : ''}`);
  if (r.problems.length > 0) why.push(`late: ${r.problems.length} coverage or lifecycle problems`);
  if (r.heldNothing.length > 0) why.push(`late: steps that held nothing: ${r.heldNothing.join(', ')}`);
  if (r.zeroLiveAtEnd !== true) {
    why.push(r.zeroLiveAtEnd === false ? 'late: live reservations remained at the end' : 'late: zero live reservations at the end is unmeasured (the late result does not report it)');
  }
  return why;
}

/**
 * The phase verdict. Every required cell (executors 1 and 2 on WebGL2 and WebGPU in Chrome and Firefox, executor 3 on
 * WebGPU in both) must be present, supported, on the common texture target, with all twelve views passing (the page's
 * checks and the comparison), a route that is the full settled exit check (`exitCheck.pass` from the page on
 * `rural-fast` with 101 poses, every pass's ledger peak within 800 MiB, the release zero, the report's thresholds),
 * and a late-arrival run that passed with no problem, no step that held nothing and zero live reservations at the end.
 * Findings and reported cells never block; the timed traversal is never a condition. A partial run or thresholds not
 * frozen give no verdict, though the reasons are still listed.
 */
export function phaseCheck(r: Phase2Report): Phase2Verdict {
  const reasons: string[] = [];
  const missing: CellKey2[] = [];
  for (const k of requiredPhase2Cells()) {
    const c = r.cells.find((x) => sameCell(x, k));
    if (c === undefined) {
      missing.push(k);
      reasons.push(`${cellName(k)}: required, missing from the report`);
      continue;
    }
    for (const why of cellProblems(c, r.thresholds)) reasons.push(`${cellName(k)}: ${why}`);
  }
  const noVerdict: string[] = [];
  if (r.partial) noVerdict.push(`a partial run (${r.filters.join(', ')}): the phase check does not apply`);
  if (r.thresholds.frozen !== true) noVerdict.push('thresholds.json is not frozen: no verdict until it is');
  const pass = noVerdict.length === 0 && reasons.length === 0;
  return { verdict: noVerdict.length > 0 ? 'no-verdict' : pass ? 'pass' : 'blocked', pass, noVerdict, reasons, missing };
}

// ---------------------------------------------------------------------------------------------------------------
// Markdown

const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const UNMEASURED = 'unmeasured';

/** A count with thousands separators, or `unmeasured`; never a 0 for an absent figure. */
export function num(v: Measured<number> | undefined, unit = ''): string {
  if (v === undefined || v === 'unmeasured') return UNMEASURED;
  const s = Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return unit ? `${s} ${unit}` : s;
}

const mib = (v: Measured<number>): string => (v === 'unmeasured' ? UNMEASURED : `${num(v)} B (${(v / 1048576).toFixed(1)} MiB)`);
const secs = (ms: Measured<number>): string => (ms === 'unmeasured' ? UNMEASURED : `${(ms / 1000).toFixed(1)} s`);
const ceiling = (c: number | 'not declared'): string => (c === 'not declared' ? 'not declared' : num(c));

function modeText<T>(m: ModeRecord<T>, summary: (r: T) => string): string {
  if (m.status === 'not-run') return `not run (${esc(m.detail)})`;
  const head = m.status === 'pass' ? 'pass' : `${m.status}${m.detail ? `: ${esc(m.detail).slice(0, 160)}` : ''}`;
  return m.result === 'unmeasured' ? head : `${head}; ${summary(m.result)}`;
}

const viewsSummary = (r: ViewsRecord): string => `${r.passed}/${PHASE2_VIEW_IDS.length} views`;
const routeSummary = (r: RouteRecord): string =>
  `${r.passes.map((p) => `${p.passed}/${p.passed + p.failed}`).join(', ')} poses; exit check ${r.exitCheck.pass ? 'pass' : 'no'}; release ${r.release.zero ? 'zero' : 'NOT zero'}`;
const lateSummary = (r: LateRecord): string => `${r.steps.length} steps, ${r.ticks} ticks, ${r.problems.length} problems, zero at end ${String(r.zeroLiveAtEnd)}`;
const timedSummary = (r: TimedRecord): string =>
  `${r.valid ? '' : 'INVALID (page hidden), '}p95 ${num(r.frameMs.p95, 'ms')}, ${r.frames} frames, ${num(r.metres)} of ${num(r.lengthMetres)} m`;

function cellsTable(cells: readonly Phase2Cell[]): string[] {
  const out = [
    '| browser | api | executor | target | views | route | late | timed |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const c of cells) {
    const target = c.target === 'unmeasured' ? UNMEASURED : `${c.target}${c.onCommonTarget === true ? '' : c.onCommonTarget === false ? ` (common ${String(c.commonTarget)})` : ' (common unmeasured)'}`;
    const exec = `${c.executor}${c.config === 'default' ? '' : ` (${c.config})`}`;
    if (c.status === 'unsupported') {
      out.push(`| ${c.browser} | ${c.api} | ${exec} | ${target} | unsupported: ${esc(c.detail)} | - | - | - |`);
      continue;
    }
    out.push(`| ${c.browser} | ${c.api} | ${exec} | ${target} | ${modeText(c.views, viewsSummary)} | ${modeText(c.route, routeSummary)} | ${modeText(c.late, lateSummary)} | ${modeText(c.timed, timedSummary)} |`);
  }
  return out;
}

const routeOf = (c: Phase2Cell): RouteRecord | undefined => (c.route.result === 'unmeasured' ? undefined : c.route.result);
const timedOf = (c: Phase2Cell): TimedRecord | undefined => (c.timed.result === 'unmeasured' ? undefined : c.timed.result);
const label = (c: Phase2Cell): string => `${c.browser} / ${c.api} / ${c.executor}${c.config === 'default' ? '' : ` (${c.config})`}`;

function memoryLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => routeOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Memory per executor and configuration (settled route)', '',
    'Per pass. Ledger peak: the largest ledger total after any tick (exact; the ceiling is 838,860,800 B). It varies with in-flight timing from run to run: it is reported as observed. Content high water: the executor\'s largest `meshGpu + textureGpu - textureVariantGpu` after any tick. meshCpu, textureCpu (retained copies) and wasmMemory are read at the end of the pass. Release: what `releaseAll` left after the last pass.',
    '',
    '| cell | pass | ledger peak | content high water | meshCpu | textureCpu | wasmMemory | refused at ceiling | release |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const c of rows) {
    const r = routeOf(c)!;
    for (const p of r.passes) {
      const rel = p.pass === r.passes.length ? (r.release.zero ? 'zero' : `NOT zero (live ${r.release.liveReservations}, ledger ${r.release.ledgerTotal}, meshGpu ${num(r.release.meshGpu)}, textureGpu ${num(r.release.textureGpu)})`) : '';
      out.push(`| ${label(c)} | ${p.pass} | ${mib(p.ledgerPeakTotal)} | ${mib(p.contentHighWater)} | ${num(p.meshCpu, 'B')} | ${num(p.textureCpu, 'B')} | ${num(p.wasmMemory, 'B')} | ${p.counters.refusedAtCeiling} | ${rel} |`);
    }
    out.push(`| ${label(c)} | ratio | high water last pass over first: ${num(r.highWaterRatio)} | | | | | | |`);
  }
  out.push('', 'Ledger peak by class (bytes; a lower bound per class: sampled after each tick, so a hold made and dropped between ticks is missed):', '');
  out.push('| cell | pass | compressed | scratch | decoded | gpu | cpuRetained |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const c of rows) {
    for (const p of routeOf(c)!.passes) {
      const b = p.ledgerPeakByClass;
      out.push(`| ${label(c)} | ${p.pass} | ${num(b.compressed)} | ${num(b.scratch)} | ${num(b.decoded)} | ${num(b.gpu)} | ${num(b.cpuRetained)} |`);
    }
  }
  return out;
}

function boundaryLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => routeOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## The three boundaries (plan decision D2), per settled pass', '',
    '(a) fetch: wall time of every chunk request (host fetch, sha256 check, transfer), and decode: inflate and transcode in the decode worker with its round trip and queue, successful decodes only. Both are sums of concurrent work (up to eight requests in flight), not elapsed time. (b) delivery: the spine\'s assembly of resource batches; batch copy and staged bytes: the executor\'s `lastBatchCopyBytes` / `lastBatchStagedBytes` summed over accepted batches (only the WebAssembly kernel reports them). (c) applyResources: wall time of every `applyResources` call (also the executor-side part of (b)); it ends before the GPU finishes its asynchronous upload. applyWorld: wall time of world batches.',
    '',
    '| cell | pass | (a) fetch | requests / bytes | (a) decode | (b) delivery | (b) batch copy bytes | (b) staged bytes | (c) applyResources | batches / upload bytes | (c) applyWorld |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const c of rows) {
    for (const p of routeOf(c)!.passes) {
      const b = p.boundaries;
      out.push(`| ${label(c)} | ${p.pass} | ${num(Math.round(b.fetchMs), 'ms')} | ${num(b.fetches)} / ${num(b.fetchedBytes)} B | ${num(Math.round(b.decodeMs), 'ms')} | ${num(Math.round(b.deliveryMs), 'ms')} | ${num(b.batchCopyBytes, 'B')} | ${num(b.batchStagedBytes, 'B')} | ${num(Math.round(b.applyResourcesMs), 'ms')} | ${num(b.resourceBatches)} / ${num(b.uploadedBytes)} B | ${num(Math.round(b.applyWorldMs), 'ms')} (${num(b.worldBatches)} batches) |`);
    }
  }
  return out;
}

const median = (xs: number[]): Measured<number> => {
  if (xs.length === 0) return 'unmeasured';
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
};

/** Per pass: poses passed, worst idDiff, draw hashes equal, ticks to settle (median, max), and the failing poses. */
function routePoseLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => routeOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Settled route, per pose (summary; every pose is in the JSON)', '',
    '| cell | pass | poses passed | worst idDiff | draw hash equal | coverage problems | ticks median / max | wall time | failing poses |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const c of rows) {
    for (const p of routeOf(c)!.passes) {
      const comps = p.transitions.map((t) => t.comparison).filter((x): x is Comparison => x !== 'unmeasured');
      const worst: Measured<number> = comps.length === 0 ? 'unmeasured' : Math.max(...comps.map((x) => x.idDiff));
      const hashes = p.transitions.map((t) => t.drawHashEqual).filter((x): x is boolean => x !== 'unmeasured');
      const cover = p.transitions.map((t) => t.coverageProblems).filter((x): x is number => x !== 'unmeasured');
      const ticks = p.transitions.map((t) => t.ticks);
      const failing = p.transitions.filter((t) => !t.pass);
      const failText = failing.length === 0 ? '-' : failing.slice(0, 5).map((t) => `${t.id}: ${esc(t.why.join('; ')).slice(0, 120)}`).join('<br>') + (failing.length > 5 ? `<br>and ${failing.length - 5} more` : '');
      out.push(`| ${label(c)} | ${p.pass} | ${p.passed}/${p.transitions.length} | ${worst === 'unmeasured' ? UNMEASURED : `${(worst * 100).toFixed(3)} %`} | ${hashes.length === 0 ? UNMEASURED : `${hashes.filter(Boolean).length}/${hashes.length}`} | ${cover.length === 0 ? UNMEASURED : cover.reduce((a, b) => a + b, 0)} | ${num(median(ticks))} / ${ticks.length === 0 ? UNMEASURED : Math.max(...ticks)} | ${secs(p.ms)} | ${failText} |`);
    }
  }
  return out;
}

function timedLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => timedOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Timed traversal (recorded, never a pass condition)', '',
    'Frame time: nearest-rank percentiles over the intervals between consecutive animation frames (ms), the first frames after the start settle included; the desktop envelope\'s gates are p95 16.7 ms and p99 25 ms. A traversal from a page that was hidden on some frame is INVALID: a hidden page throttles animation frames. Slow frames: intervals over 100 ms, with the upload bytes and batches of the tick that filled them. Cells from a parent: terrain drawn coarser than the policy wants at that distance (episodes; cell-frames summed).',
    '',
    '| cell | valid | frames | metres | p50 | p95 | p99 | max | slow frames | undrawn | render error | problems | parent episodes / cell-frames | longest parent stretch |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- | --- | ---: | --- |',
  ];
  for (const c of rows) {
    const t = timedOf(c)!;
    const slow = t.slowFrames.length === 0 ? '0' : `${t.slowFrames.length}: ${t.slowFrames.slice(0, 3).map((s) => `${num(Math.round(s.ms))} ms at ${num(Math.round(s.metres))} m (${num(s.uploadedBytes)} B, ${s.batches} batches)`).join('; ')}`;
    const long = t.parentCells.longest[0];
    const longText = long === undefined ? '-' : `cell (${long.cell.x}, ${long.cell.z}) ${long.frames} frames, wanted rank ${long.wanted}, shown ${long.shown}`;
    out.push(`| ${label(c)} | ${t.valid ? 'yes' : 'INVALID (page hidden)'} | ${num(t.frames)} | ${num(Math.round(t.metres))} / ${num(Math.round(t.lengthMetres))} | ${num(t.frameMs.p50, 'ms')} | ${num(t.frameMs.p95, 'ms')} | ${num(t.frameMs.p99, 'ms')} | ${num(t.frameMs.max, 'ms')} | ${slow} | ${t.undrawnFrames} | ${t.renderError === 'unmeasured' ? 'none' : esc(t.renderError).slice(0, 160)} | ${t.problems.length === 0 ? 'none' : esc(t.problems.join('; ')).slice(0, 200)} | ${num(t.parentCells.episodes)} / ${num(t.parentCells.cellFrames)} | ${longText} |`);
  }
  out.push('', '## Envelopes (maxima over the timed traversal beside each envelope\'s ceiling)', '');
  out.push('Triangles and instances are counts; draw groups are the runtime\'s planned groups; draw calls are the executor\'s last colour pass; ledger total in bytes. `not declared`: the envelope names no ceiling for that figure.', '');
  out.push('| cell | figure | max | desktop-reference-v1 | phone-floor-v1 |', '| --- | --- | ---: | ---: | ---: |');
  for (const c of rows) {
    const e = timedOf(c)!.envelope;
    for (const [name, f] of Object.entries(e)) out.push(`| ${label(c)} | ${name} | ${num(f.max)} | ${ceiling(f.desktop)} | ${ceiling(f.phoneFloor)} |`);
  }
  return out;
}

function viewsLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => c.views.result !== 'unmeasured');
  if (rows.length === 0) return [];
  const out = [
    '', '## The twelve views', '',
    'Per view: the page\'s checks (settled at the pose, no coverage or lifecycle problem) and the runner\'s `compareCapture` against the CPU reference. idDiff: fraction of pixels whose id differs.',
    '',
    '| cell | view | pass | idDiff | interiorDiff | missing / extra / shrunk | depthOver | why |',
    '| --- | --- | --- | ---: | ---: | --- | ---: | --- |',
  ];
  for (const c of rows) {
    for (const v of (c.views.result as ViewsRecord).views) {
      const k = v.comparison;
      const cmp = k === 'unmeasured'
        ? `${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED}`
        : `${(k.idDiff * 100).toFixed(3)} % | ${(k.interiorDiff * 100).toFixed(3)} % | ${k.missingEntities.length} / ${k.extraEntities.length} / ${k.shrunkEntities.length} | ${(k.depthOver * 100).toFixed(3)} %`;
      const why = [...(v.detail ? [v.detail] : []), ...(k === 'unmeasured' ? [] : k.why)].join('; ');
      out.push(`| ${label(c)} | ${v.id} | ${v.pass ? 'pass' : 'FAIL'} | ${cmp} | ${esc(why).slice(0, 200) || '-'} |`);
    }
  }
  return out;
}

function lateLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => c.late.result !== 'unmeasured');
  if (rows.length === 0) return [];
  const out = ['', '## Late arrival', '', '| cell | step | ticks | cold ticks | matches | note |', '| --- | --- | ---: | ---: | --- | --- |'];
  for (const c of rows) {
    const r = c.late.result as LateRecord;
    for (const s of r.steps) out.push(`| ${label(c)} | ${s.name} | ${s.ticks} | ${s.coldTicks} | ${s.matches.join(', ') || '-'} | ${esc(s.note ?? '') || '-'} |`);
    out.push(`| ${label(c)} | (all) | ${r.ticks} | | refused in step ${r.refusedInStep} | ${r.problems.length} problems; zero live reservations at the end: ${String(r.zeroLiveAtEnd)} |`);
    for (const p of r.problems.slice(0, 5)) out.push(`|  | problem | | | | ${esc(p)} |`);
  }
  return out;
}

function noteLines(cells: readonly Phase2Cell[]): string[] {
  const notes = new Set<string>();
  for (const c of cells) {
    for (const n of routeOf(c)?.notes ?? []) notes.add(n);
    for (const n of timedOf(c)?.notes ?? []) notes.add(n);
  }
  return notes.size === 0 ? [] : ['', '## Known limits of the figures', '', ...[...notes].map((n) => `- ${esc(n)}`)];
}

/**
 * The phase check and the required cells' table first, then findings and reported cells, then the figures (the views,
 * memory per executor and configuration, the boundaries, the route's poses, late arrival, the timed traversal, the
 * envelopes) and the figures' known limits. An absent figure prints `unmeasured`, never 0.
 */
export function phase2Markdown(r: Phase2Report): string {
  const v = phaseCheck(r);
  const head = v.verdict === 'no-verdict' ? `**no verdict** (${v.noVerdict.map(esc).join('; ')})` : `**${v.verdict}**`;
  const out: string[] = [
    '# Phase 2: static renderers on the 1 km world', '',
    `- phase check: ${head}; ${v.reasons.length} blocking condition(s) in required cells, ${v.missing.length} required cell(s) missing`,
    `- at: ${r.at}; commit: ${r.commit}; wall time ${secs(r.ms)}`,
    `- machine: ${esc(r.machine.os)}; cpu ${esc(r.machine.cpu)}; gpu ${esc(r.machine.gpu)}`,
    `- world: ${r.world.name}; catalog sha256 ${r.world.catalogSha256} (from the world's own documents); level policy ${r.world.policy}`,
    `- references: catalog sha256 ${r.references.catalogSha256}; policy ${r.references.policy}; size ${r.references.size === 'unmeasured' ? 'unmeasured' : `${r.references.size.width} x ${r.references.size.height}`}; index.json sha256 ${r.references.indexSha256}`,
    `- world pages that answered: ${r.worldResults}`,
    `- thresholds: ${r.thresholds.frozen ? 'frozen' : 'NOT frozen'} (${esc(JSON.stringify(r.thresholds))})`,
    ...(r.partial ? [`- filters: ${r.filters.join(', ')}`] : []),
    ...r.browsers.map((b) => `- ${b.id}: ${b.version}; WebGL renderer ${esc(String(b.renderer))}`),
  ];
  if (v.reasons.length > 0) {
    out.push('', v.verdict === 'no-verdict' ? '## What would block the phase' : '## Why the phase is blocked', '');
    for (const why of v.reasons.slice(0, 60)) out.push(`- ${esc(why)}`);
    if (v.reasons.length > 60) out.push(`- and ${v.reasons.length - 60} more`);
  }
  const required = r.cells.filter((c) => c.role === 'required');
  const findings = r.cells.filter((c) => c.role === 'finding');
  const reported = r.cells.filter((c) => c.role === 'reported');
  out.push('', '## Required cells', '', ...(required.length === 0 ? ['none in this run'] : cellsTable(required)));
  if (findings.length > 0) out.push('', '## Findings cells (never blocking: SwiftShader, the kernel on WebGL2)', '', ...cellsTable(findings));
  if (reported.length > 0) out.push('', '## Reported cells (PlayCanvas with release-sources, not required)', '', ...cellsTable(reported));
  out.push(...viewsLines(r.cells), ...memoryLines(r.cells), ...boundaryLines(r.cells), ...routePoseLines(r.cells), ...lateLines(r.cells), ...timedLines(r.cells), ...noteLines(r.cells));
  return `${out.join('\n')}\n`;
}
