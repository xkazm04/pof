/**
 * Phase 2's report (`pof.trial-phase2/1`) and its two readings: the phase check and the Markdown. Pure: no Node, no
 * browser. The run that fills it is `phase2Run.ts`.
 *
 * A cell is one browser, one graphics API, one executor and one executor configuration. Its pages ran the world
 * frame's modes in the order views (one page per view), route (every pass in one page), late, timed; each mode keeps
 * what its page answered (`harness/world.ts`'s result types), with the route's diagnosis captures reduced to their ids,
 * and the host page's service counters (the work the host did for the page). Before its modes, a cell's probe page ran
 * the probe scene and the conformance steps; its result is kept on the cell and a required cell whose probe did not
 * pass is blocked (ruling R39). Every figure the run did not observe is `unmeasured`, never 0 (ruling 7).
 */
import type { ExecutorInfo, TextureTarget } from '@pof-std/engine-render3d';
import type { RuntimeStats } from '@pof-std/engine-stream';
import type { HostServices, LateResult, RouteResult, TimedResult } from '../harness/world.ts';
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
/** The size of every capture and reference (`REFERENCE_SIZE` of `src/views.ts`), repeated here as the view ids are (a test holds them equal). */
export const PHASE2_CAPTURE_SIZE = { width: 320, height: 180 } as const;
/** The desktop envelope's working set, 800 MiB: no settled pass may hold more in the ledger. */
export const LEDGER_CEILING = 838_860_800;
/** The twelve outdoor views (`src/views.ts` `VIEW_IDS`), repeated here so this module stays free of the views' imports. */
export const PHASE2_VIEW_IDS: readonly string[] = [
  'spawn-eye', 'town-centre-eye', 'town-centre-oblique', 'bridge-west-eye', 'bridge-west-oblique', 'cliff-top-eye', 'cliff-top-oblique',
  'far-corner-eye', 'far-corner-oblique', 'rural-fast-25', 'rural-fast-50', 'rural-fast-75',
];
/**
 * What each browser id is. `chrome-gpu` is the Chrome installed on the machine (Playwright's `channel: 'chrome'`).
 * `firefox` is the Firefox build Playwright ships and patches, not the Firefox installed on the machine: its version is
 * Playwright's, recorded per browser. `chromium-swiftshader` is Playwright's Chromium on the SwiftShader software rasteriser.
 */
export const BROWSER_NAMES: Record<BrowserId, string> = {
  'chrome-gpu': 'installed Chrome',
  firefox: 'Playwright\'s Firefox build (not the installed Firefox)',
  'chromium-swiftshader': 'Playwright\'s Chromium on SwiftShader',
};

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
  /**
   * The host page's service counters when the runner last read them (`harness/chunkHost.ts`): requests, bytes, and the
   * WORK the host did, timed in the host page (`fetchMs` in HTTP, `verifyMs` in sha256). Per page, so for the route it
   * covers every pass and the cold start, and for the views it is summed over the twelve pages. `unmeasured` when no
   * page of the mode could be read.
   */
  host: Measured<HostServices>;
}

/** One of the twelve views: its page's own checks and the runner's comparison with the CPU reference. */
export interface ViewRecord {
  id: string;
  /** The page's status: settled at the pose with no coverage or lifecycle problem and the ledger reconciled with the executor. */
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
 * The late-arrival result, and whether the run ended with nothing left: the page's `release.zero` (what `releaseAll`
 * left after the last step: live reservations, ledger bytes and the executor's entries). `unmeasured` for a result
 * without release figures, and an unmeasured figure never passes the phase check.
 */
export type LateRecord = LateResult & { zeroLiveAtEnd: Measured<boolean> };

/** The timed traversal as answered; `valid` is false when the page was hidden on some frame (its frame times are then throttled). */
export type TimedRecord = TimedResult & { valid: boolean };

/**
 * The cell's probe page (phase 1a's probe frame, opened before the cell's modes): the probe scene with its destroy
 * step and presentation check, then the conformance sequence. `conformance` counts its steps: `total` of them, `failed`
 * not ok, `notRun` not run because the executor does not do yet what the step checks (never a pass), `passed` the rest.
 * A cell with a non-default configuration carries the probe of its executor and API (the probe page takes no configuration).
 */
export interface ProbeRecord {
  status: CellStatus;
  /** Empty only for a pass. */
  detail: string;
  conformance: Measured<{ passed: number; failed: number; notRun: number; total: number }>;
}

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
  /** The probe page's result (R39): a required cell whose probe did not pass is blocked. */
  probe: ProbeRecord;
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

/**
 * The code a run ran, read from git and the kernel's build output: HEAD, the tree of `standard/` at HEAD
 * (`git rev-parse HEAD:standard`), the paths `git status --porcelain -- standard` lists as changed or untracked
 * (`standard/trials/evidence/`, the run's own output folder, left out), and the sha256 of the two served kernel files
 * (`standard/kernels/poof-kernel/pkg/poof_kernel_bg.wasm` and its glue `poof_kernel.js`, which git ignores).
 * `unmeasured` where git or the file cannot say.
 *
 * What a run EXECUTES is the tree of `standard/`, its uncommitted changes and the two kernel files: a change in any of
 * them during a run voids its verdict (`codeProblems`). `commit` is recorded and printed, and does not void by itself:
 * other sessions commit to this checkout, and a commit that leaves the tree of `standard/` unchanged changes nothing the
 * run executes (`codeNotes`).
 */
export interface CodeState {
  commit: Measured<string>;
  standardTree: Measured<string>;
  dirty: Measured<string[]>;
  kernelWasmSha256: Measured<string>;
  kernelGlueSha256: Measured<string>;
}

export const CULL_CHECK_FORMAT = 'pof.trial-cull-check/1';
/**
 * The culling check (`cli.ts phase2 cullcheck`, `src/cullCheck.ts`), committed as `standard/trials/phase2/cull-check.json`:
 * every reference pose captured on the CPU reference twice, with and without the planner's frustum culling, and the
 * two captures required to be identical in entity ids and depth. It is the one check of culling that does not go
 * through the planner's own list: the references, the executors and the coverage verifier all draw the culled list.
 */
export interface CullCheck {
  format: typeof CULL_CHECK_FORMAT;
  /** When the check ran (ISO 8601) and how long it took. */
  date: string;
  seconds: number;
  catalogSha256: string;
  policy: string;
  size: { width: number; height: number };
  /** Poses checked: the views and the route's poses. */
  poses: number;
  views: number;
  routePoses: number;
  /** Every pose's two captures were identical, entity ids and depth, bit for bit. */
  equal: boolean;
  /**
   * How much the culling removed, so `equal` is known to have judged something: instances the culled draw list left
   * out, summed over the poses, and the poses where it left out at least one.
   */
  culledInstances: number;
  posesWithCulling: number;
  /** The first pose whose captures differ, with the first differing pixel and how many pixels differ there; absent when equal. */
  firstDifference?: { pose: string; x: number; y: number; what: 'entity id' | 'depth'; culled: number; unculled: number; differingPixels: number };
}

export interface Phase2Report {
  format: typeof PHASE2_FORMAT;
  at: string;
  /** HEAD when the run started (`code.start.commit`). */
  commit: string;
  /**
   * The code at the start and at the end of the run (the trial server serves the working tree live for hours in a
   * checkout other sessions commit to). `end` is `unmeasured` in a report written while the run was still going. A
   * verdict needs both, with what the run executes equal at both (the tree of `standard/`, the kernel files) and nothing
   * dirty: see `codeProblems`; a HEAD that moved over an unchanged tree is a note (`codeNotes`).
   */
  code: { start: CodeState; end: Measured<CodeState> };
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
   * The references the captures were compared with, recorded apart from the world: the index's catalog, policy and size
   * (each must equal the world's, or the run is refused before a browser launches), the sha256 of `index.json` as the
   * runner read it (every route page must report the same hash), and how the index compares with the committed
   * `standard/trials/phase2/references-index.json`: `[]` when every entry is equal field by field (id, file, sha256, pose, camera cell, counts, draw hash, holes, terrain entities),
   * the differences otherwise, `unmeasured` when the committed copy is absent (a full run refuses to start unless `[]`).
   */
  references: {
    catalogSha256: Measured<string>; policy: Measured<string>; size: Measured<{ width: number; height: number }>; indexSha256: Measured<string>;
    committedDifferences: Measured<string[]>;
  };
  /** The committed culling check as the run read it; `unmeasured` when the file is absent. A verdict needs one that is equal, for this catalog and policy. */
  cullCheck: Measured<CullCheck>;
  /** World pages that answered a result; a full run with none writes no evidence. */
  worldResults: number;
  /** Wall time of the whole run. */
  ms: number;
  cells: Phase2Cell[];
}

export interface CellKey2 { browser: BrowserId; api: Phase2Api; executor: Phase2Executor; config: ExecutorConfig }

/** Executors 1 and 2 on WebGL2 and WebGPU, executor 3 on WebGPU, in installed Chrome and in Playwright's Firefox build, default configuration. */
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
  /** `no-verdict` for a partial run, while the thresholds are not frozen, or when the run cannot vouch for its code or its checks, whatever the cells say. */
  verdict: 'pass' | 'blocked' | 'no-verdict';
  pass: boolean;
  /** Why there is no verdict (empty when there is one). */
  noVerdict: string[];
  /** Each blocking condition, prefixed with its cell. */
  reasons: string[];
  /** Required cells absent from the report. */
  missing: CellKey2[];
  /** What is worth saying and voids nothing: HEAD moved during the run while the tree of `standard/` did not change. */
  notes: string[];
}

/**
 * The conformance steps the phase 2 exit check judges: the steps of boundary versions 1 and 2, which come first in
 * `CONFORMANCE_STEPS` of `harness/conformance.ts` (a test holds the two equal). The boundary version 3 steps after them
 * belong to phase 3: an executor that still draws as version 2 records most of them as not run, which must not block
 * the phase 2 check, so `conformanceCount` counts these first steps only.
 */
export const PROBE_CONFORMANCE_STEPS = 23;

/**
 * Why a probe page does not vouch for its executor and API (R39); undefined when it does. The probe must have passed,
 * and its conformance sequence must be whole: all `PROBE_CONFORMANCE_STEPS` steps run and none failed. A step that was
 * not run counts as ok in the probe's own status (an executor still at an older boundary skips the newer steps), so the
 * status alone does not say the 23 steps were checked; an `unmeasured` count says nothing was.
 */
export function probeProblem(p: ProbeRecord): string | undefined {
  if (p.status !== 'pass') return `probe: ${p.status}${p.detail ? `: ${p.detail}` : ''}`;
  const k = p.conformance;
  if (k === 'unmeasured') return 'probe: the conformance steps are unmeasured (the probe page reported none)';
  if (k.failed !== 0 || k.notRun !== 0 || k.total !== PROBE_CONFORMANCE_STEPS) {
    return `probe: conformance ${k.passed} of ${k.total} steps passed (${k.failed} failed, ${k.notRun} not run): all ${PROBE_CONFORMANCE_STEPS} must run and pass`;
  }
  return undefined;
}

/** Why a required cell does not meet the phase's conditions; empty when it does. `indexSha256` is the reference index the runner checked. */
export function cellProblems(c: Phase2Cell, thresholds: Thresholds, indexSha256: Measured<string>): string[] {
  const why: string[] = [];
  if (c.status === 'unsupported') return [`unsupported: ${c.detail}`];
  // R39: the probe page ran the probe scene and the conformance steps on this executor and API; its failure is the cell's,
  // and so is a conformance sequence that did not run whole.
  const probe = probeProblem(c.probe);
  if (probe !== undefined) why.push(probe);
  if (c.onCommonTarget !== true) {
    why.push(c.onCommonTarget === false
      ? `ran texture target ${String(c.target)}, not the common target ${String(c.commonTarget)}`
      : 'the common texture target is unmeasured');
  }
  why.push(...viewsProblems(c.views));
  why.push(...routeProblems(c.route, thresholds, indexSha256));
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

function routeProblems(m: ModeRecord<RouteRecord>, thresholds: Thresholds, indexSha256: Measured<string>): string[] {
  const gate = modeGate('route', m);
  if (gate !== undefined || m.result === 'unmeasured') return [gate ?? 'route: no result'];
  const r = m.result;
  const why: string[] = [];
  if (m.status !== 'pass') why.push(`route: ${m.status}${m.detail ? `: ${m.detail}` : ''}`);
  if (r.route !== EXIT_ROUTE) why.push(`route: walked ${r.route}, not ${EXIT_ROUTE}`);
  if (r.fullPoses !== EXIT_ROUTE_POSES) why.push(`route: the route has ${r.fullPoses} poses, not ${EXIT_ROUTE_POSES}`);
  if (!r.exitCheck.pass) {
    const e = r.exitCheck;
    why.push(`route: not an exit-check pass (complete ${e.complete}, two passes ${e.twoPasses}, high water within 2 % ${String(e.highWaterWithin2Pct)}, ticks refused at the ceiling ${e.refusedAtCeiling}, reconciled ${String(e.reconciled)})`);
  }
  for (const p of r.passes) {
    if (p.ledgerPeakTotal > LEDGER_CEILING) why.push(`route: pass ${p.pass}'s ledger peak ${p.ledgerPeakTotal} bytes is above ${LEDGER_CEILING}`);
  }
  if (r.release === 'unmeasured') why.push('route: the release was not measured');
  else if (!r.release.zero) why.push('route: the release left reservations or executor resources');
  if (JSON.stringify(r.thresholds) !== JSON.stringify(thresholds)) why.push('route: compared under other thresholds than the report records');
  // The page read the reference index itself: it must be the bytes the runner checked.
  if (indexSha256 === 'unmeasured' || r.referenceIndexSha256 !== indexSha256) {
    why.push(`route: compared against the reference index ${String(r.referenceIndexSha256)}, the runner checked ${indexSha256}`);
  }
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
    why.push(r.zeroLiveAtEnd === false
      ? `late: the release at the end was not zero (${lateReleaseText(r)})`
      : 'late: the release at the end is unmeasured (the late result reports no release figures)');
  }
  return why;
}

/** What a late run's release left, in words: live reservations, ledger bytes and the executor's entries are told apart. */
function lateReleaseText(r: LateRecord): string {
  const x = r.release;
  if (x === undefined || x === 'unmeasured') return 'no release figures';
  return `${x.liveReservations} live reservations, ${x.ledgerTotal} ledger bytes, meshGpu ${num(x.meshGpu)}, textureGpu ${num(x.textureGpu)}, meshCpu ${num(x.meshCpu)}, textureCpu ${num(x.textureCpu)}${x.lifecycle.length > 0 ? `, ${x.lifecycle.length} lifecycle problems` : ''}`;
}

/** Why one reading of the code cannot be vouched for: git could not identify it, or `standard/` had uncommitted changes. */
export function codeStateProblems(s: CodeState, when: 'start' | 'end'): string[] {
  const why: string[] = [];
  if (s.commit === 'unmeasured' || s.standardTree === 'unmeasured') why.push(`git could not identify the code at the ${when} of the run`);
  if (s.dirty === 'unmeasured') why.push(`whether standard/ was clean at the ${when} of the run is unmeasured`);
  else if (s.dirty.length > 0) why.push(`standard/ had ${s.dirty.length} uncommitted path(s) at the ${when} of the run (${s.dirty.slice(0, 3).join(', ')}${s.dirty.length > 3 ? ', ...' : ''})`);
  return why;
}

/**
 * Why the run cannot vouch for the code it ran; empty when it can. The code must be identified at the start and at the
 * end, what the run executes must be the same at both (the tree of `standard/` and the two served kernel files), and
 * `standard/` must have had no uncommitted change at either end. HEAD moving is not one of them: with the tree of
 * `standard/` unchanged it is a note (`codeNotes`); when the tree changed with it, the tree is what is named here.
 */
export function codeProblems(code: Phase2Report['code']): string[] {
  const { start, end } = code;
  const why = codeStateProblems(start, 'start');
  if (end === 'unmeasured') {
    why.push('the code was not read at the end of the run');
    return why;
  }
  why.push(...codeStateProblems(end, 'end'));
  if (start.standardTree !== end.standardTree) why.push(`the tree of standard/ changed during the run (${start.standardTree} to ${end.standardTree})`);
  if (start.kernelWasmSha256 !== end.kernelWasmSha256) why.push(`the served kernel changed during the run (${start.kernelWasmSha256} to ${end.kernelWasmSha256})`);
  if (start.kernelGlueSha256 !== end.kernelGlueSha256) why.push(`the served kernel glue changed during the run (${start.kernelGlueSha256} to ${end.kernelGlueSha256})`);
  return why;
}

/**
 * What the code readings are worth saying and void nothing: HEAD moved during the run while the tree of `standard/`
 * did not change (another session committed elsewhere in the repository; nothing the run executes changed).
 */
export function codeNotes(code: Phase2Report['code']): string[] {
  const { start, end } = code;
  if (end === 'unmeasured' || start.commit === end.commit) return [];
  if (start.standardTree === 'unmeasured' || start.standardTree !== end.standardTree) return [];
  return [`HEAD moved from ${start.commit} to ${end.commit} during the run; the tree of standard/ did not change`];
}

/** Why the committed culling check does not cover this run; empty when it does. */
export function cullCheckProblems(c: Measured<CullCheck>, world: { catalogSha256: Measured<string>; policy: Measured<string> }): string[] {
  if (c === 'unmeasured') return ['there is no culling check (standard/trials/phase2/cull-check.json): run npm run trial:phase2 -- cullcheck'];
  const why: string[] = [];
  if (c.format !== CULL_CHECK_FORMAT) why.push(`the culling check's format is ${String(c.format)}, not ${CULL_CHECK_FORMAT}`);
  if (c.catalogSha256 !== world.catalogSha256) why.push(`the culling check is for catalog ${c.catalogSha256}, the world's is ${world.catalogSha256}`);
  if (c.policy !== world.policy) why.push(`the culling check is for policy ${c.policy}, the pages use ${world.policy}`);
  if (c.equal !== true) why.push(`the culling check failed${c.firstDifference ? `: ${c.firstDifference.pose} differs in ${c.firstDifference.what} at (${c.firstDifference.x}, ${c.firstDifference.y})` : ''}`);
  // An `equal` over other poses, at another size, or with nothing culled judged something else, or nothing.
  const views = PHASE2_VIEW_IDS.length;
  if (c.poses !== views + EXIT_ROUTE_POSES || c.views !== views || c.routePoses !== EXIT_ROUTE_POSES) {
    why.push(`the culling check covers ${String(c.poses)} poses (${String(c.views)} views, ${String(c.routePoses)} route poses), not the ${views + EXIT_ROUTE_POSES} reference poses (${views} views, ${EXIT_ROUTE_POSES} route poses)`);
  }
  if (c.size?.width !== PHASE2_CAPTURE_SIZE.width || c.size?.height !== PHASE2_CAPTURE_SIZE.height) {
    why.push(`the culling check's captures are ${String(c.size?.width)} x ${String(c.size?.height)}, not ${PHASE2_CAPTURE_SIZE.width} x ${PHASE2_CAPTURE_SIZE.height}`);
  }
  if (!(c.culledInstances > 0)) why.push(`the culling check judged nothing: its culling left out ${String(c.culledInstances)} instances`);
  return why;
}

/**
 * The phase verdict. Every required cell (executors 1 and 2 on WebGL2 and WebGPU in installed Chrome and in
 * Playwright's Firefox build, executor 3 on WebGPU in both) must be present, supported, with a probe page that passed
 * (the probe scene and the conformance steps, R39), on the common texture target, with all twelve views passing (the
 * page's checks and the comparison), a route that is the full settled exit check (`exitCheck.pass` from the page on
 * `rural-fast` with 101 poses, every pass's ledger peak within 800 MiB, the release zero, the report's thresholds, and
 * the reference index the runner checked), and a late-arrival run that passed with no problem, no step that held
 * nothing and a release that left nothing. Findings and reported cells never block; the timed traversal is never a
 * condition. There is no verdict, though the reasons are still listed, for a partial run, while the thresholds are not
 * frozen, when what the run executes changed or was dirty during the run (`codeProblems`: the tree of `standard/`, its
 * uncommitted changes, the served kernel files; a moved HEAD over an unchanged tree is only a note), when the
 * references are not the committed ones, or without a passing culling check for the world's reference poses.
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
    for (const why of cellProblems(c, r.thresholds, r.references.indexSha256)) reasons.push(`${cellName(k)}: ${why}`);
  }
  const noVerdict: string[] = [];
  if (r.partial) noVerdict.push(`a partial run (${r.filters.join(', ')}): the phase check does not apply`);
  if (r.thresholds.frozen !== true) noVerdict.push('thresholds.json is not frozen: no verdict until it is');
  noVerdict.push(...codeProblems(r.code));
  const d = r.references.committedDifferences;
  if (d === 'unmeasured') noVerdict.push('the references were not compared with the committed standard/trials/phase2/references-index.json');
  else if (d.length > 0) noVerdict.push(`the references differ from the committed index (${d.slice(0, 2).join('; ')}${d.length > 2 ? '; ...' : ''})`);
  noVerdict.push(...cullCheckProblems(r.cullCheck, r.world));
  const pass = noVerdict.length === 0 && reasons.length === 0;
  return { verdict: noVerdict.length > 0 ? 'no-verdict' : pass ? 'pass' : 'blocked', pass, noVerdict, reasons, missing, notes: codeNotes(r.code) };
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
const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;
const whole = (v: Measured<number>, unit = 'ms'): string => (v === 'unmeasured' ? UNMEASURED : num(Math.round(v), unit));

function modeText<T>(m: ModeRecord<T>, summary: (r: T) => string): string {
  if (m.status === 'not-run') return `not run (${esc(m.detail)})`;
  const head = m.status === 'pass' ? 'pass' : `${m.status}${m.detail ? `: ${esc(m.detail).slice(0, 160)}` : ''}`;
  return m.result === 'unmeasured' ? head : `${head}; ${summary(m.result)}`;
}

const viewsSummary = (r: ViewsRecord): string => `${r.passed}/${PHASE2_VIEW_IDS.length} views`;
const routeSummary = (r: RouteRecord): string =>
  `${r.passes.map((p) => `${p.passed}/${p.passed + p.failed}`).join(', ')} poses; exit check ${r.exitCheck.pass ? 'pass' : 'no'}; release ${r.release === 'unmeasured' ? UNMEASURED : r.release.zero ? 'zero' : 'NOT zero'}`;
const lateSummary = (r: LateRecord): string => `${r.steps.length} steps, ${r.ticks} ticks, ${r.problems.length} problems, zero at end ${String(r.zeroLiveAtEnd)}`;
const timedSummary = (r: TimedRecord): string =>
  `${r.valid ? '' : 'INVALID (page hidden), '}${r.stalled ? 'STALLED, ' : ''}spine p95 ${num(r.work.spineMs.p95, 'ms')}, upload wait p95 ${num(r.work.uploadWaitMs.p95, 'ms')}, render p95 ${num(r.work.renderMs.p95, 'ms')}, interval p95 ${num(r.frameMs.p95, 'ms')}, ${r.frames} frames, ${num(r.metres)} of ${num(r.lengthMetres)} m`;

/** The probe page's result in a cell: its status and how many conformance steps passed. */
function probeText(p: ProbeRecord): string {
  const k = p.conformance;
  const steps = k === 'unmeasured' ? `conformance ${UNMEASURED}` : `conformance ${k.passed}/${k.total}${k.notRun > 0 ? ` (${k.notRun} not run)` : ''}`;
  return `${p.status === 'pass' ? 'pass' : `${p.status}${p.detail ? `: ${esc(p.detail).slice(0, 160)}` : ''}`}; ${steps}`;
}

function cellsTable(cells: readonly Phase2Cell[]): string[] {
  const out = [
    '| browser | api | executor | adapter | target | probe | views | route | late | timed |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const c of cells) {
    const target = c.target === 'unmeasured' ? UNMEASURED : `${c.target}${c.onCommonTarget === true ? '' : c.onCommonTarget === false ? ` (common ${String(c.commonTarget)})` : ' (common unmeasured)'}`;
    const exec = `${c.executor}${c.config === 'default' ? '' : ` (${c.config})`}`;
    const adapter = c.info !== 'unmeasured' && typeof c.info.adapter === 'string' && c.info.adapter !== '' ? esc(c.info.adapter) : UNMEASURED;
    if (c.status === 'unsupported') {
      out.push(`| ${c.browser} | ${c.api} | ${exec} | ${adapter} | ${target} | ${probeText(c.probe)} | unsupported: ${esc(c.detail)} | - | - | - |`);
      continue;
    }
    out.push(`| ${c.browser} | ${c.api} | ${exec} | ${adapter} | ${target} | ${probeText(c.probe)} | ${modeText(c.views, viewsSummary)} | ${modeText(c.route, routeSummary)} | ${modeText(c.late, lateSummary)} | ${modeText(c.timed, timedSummary)} |`);
  }
  return out;
}

const routeOf = (c: Phase2Cell): RouteRecord | undefined => (c.route.result === 'unmeasured' ? undefined : c.route.result);
const timedOf = (c: Phase2Cell): TimedRecord | undefined => (c.timed.result === 'unmeasured' ? undefined : c.timed.result);
const label = (c: Phase2Cell): string => `${c.browser} / ${c.api} / ${c.executor}${c.config === 'default' ? '' : ` (${c.config})`}`;
const reconcileText = (r: Measured<RuntimeStats['reconcile']>): string =>
  (r === 'unmeasured' ? UNMEASURED : `${r.equal ? 'equal' : 'NOT equal'} (ledger ${num(r.ledger)}, executor ${num(r.executor)}${r.variantGpu === undefined ? '' : `, wrap variants ${num(r.variantGpu)}`})`);

function memoryLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => routeOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Memory per executor and configuration (settled route)', '',
    'Per pass. Ledger peak: the largest ledger total after any tick (exact; the ceiling is 838,860,800 B). It varies with in-flight timing from run to run: it is reported as observed. Content high water: the executor\'s largest `meshGpu + textureGpu - textureVariantGpu` after any tick. meshCpu, textureCpu (retained copies), wasmMemory and the reconcile (the ledger\'s kept bytes against the executor\'s own counters, in bytes) are read at the end of the pass. Ticks refused at the ceiling: ticks that met a refusal, not the resources that could not start. Release: what `releaseAll` left after the last pass, and the WebAssembly memory read after it (a WebAssembly memory never shrinks: it is the page\'s high-water mark, not what the kernel holds).',
    '',
    '| cell | pass | ledger peak | content high water | meshCpu | textureCpu | wasmMemory | reconcile at the end | ticks refused at the ceiling | release |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |',
  ];
  for (const c of rows) {
    const r = routeOf(c)!;
    for (const p of r.passes) {
      const x = r.release;
      const rel = p.pass !== r.passes.length ? ''
        : x === 'unmeasured' ? UNMEASURED
          : `${x.zero ? 'zero' : `NOT zero (live ${x.liveReservations}, ledger ${x.ledgerTotal}, meshGpu ${num(x.meshGpu)}, textureGpu ${num(x.textureGpu)})`}; wasmMemory after ${num(x.wasmMemory, 'B')}`;
      out.push(`| ${label(c)} | ${p.pass} | ${mib(p.ledgerPeakTotal)} | ${mib(p.contentHighWater)} | ${num(p.meshCpu, 'B')} | ${num(p.textureCpu, 'B')} | ${num(p.wasmMemory, 'B')} | ${reconcileText(p.reconcile)} | ${p.counters.refusedAtCeiling} | ${rel} |`);
    }
    out.push(`| ${label(c)} | ratio | high water last pass over first: ${num(r.highWaterRatio)} | | | | | | | |`);
    if (r.failure !== 'unmeasured') out.push(`| ${label(c)} | stopped | ${esc(r.failure).slice(0, 300)} | | | | | | | |`);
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
    'Two kinds of time, never to be compared with each other. WORK is measured where the work runs, with no waiting in it: decode work inside the decode worker (it travels back in the decode\'s reply), delivery in the spine, and the host page\'s fetch and sha256 work in the host page (next table, per page). LATENCY is request to answer as the frame sees it, so it holds the wait on the pages\' event loops and in the one decode worker\'s queue; latencies of concurrent requests overlap, so their sums exceed the pass\'s wall time.',
    '',
    '(a) fetch latency: every chunk request from the frame\'s request to the verified bytes handled in the frame. Decode latency: every successful decode from its call to its answer (worker round trip and queue included). Decode work: the same decodes\' own time in the worker (inflate, transcode, mesh decode). (b) delivery: the spine\'s assembly of resource batches (work); batch copy and staged bytes: the executor\'s `lastBatchCopyBytes` / `lastBatchStagedBytes` summed over accepted batches (only the WebAssembly kernel reports them). (c) applyResources: wall time of every `applyResources` call (also the executor-side part of (b), and what the executor awaits before it answers); it ends before the GPU finishes its asynchronous upload. applyWorld: wall time of world batches.',
    '',
    '| cell | pass | pass wall time | (a) fetch LATENCY | requests / bytes | (a) decode LATENCY | (a) decode WORK | (b) delivery | (b) batch copy bytes | (b) staged bytes | (c) applyResources | batches / upload bytes | (c) applyWorld |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const c of rows) {
    for (const p of routeOf(c)!.passes) {
      const b = p.boundaries;
      out.push(`| ${label(c)} | ${p.pass} | ${secs(p.ms)} | ${num(Math.round(b.fetchLatencyMs), 'ms')} | ${num(b.fetches)} / ${num(b.fetchedBytes)} B | ${num(Math.round(b.decodeLatencyMs), 'ms')} | ${num(Math.round(b.decodeWorkMs), 'ms')} | ${num(Math.round(b.deliveryMs), 'ms')} | ${num(b.batchCopyBytes, 'B')} | ${num(b.batchStagedBytes, 'B')} | ${num(Math.round(b.applyResourcesMs), 'ms')} | ${num(b.resourceBatches)} / ${num(b.uploadedBytes)} B | ${num(Math.round(b.applyWorldMs), 'ms')} (${num(b.worldBatches)} batches) |`);
    }
  }
  out.push(
    '', 'The host page\'s work for the route page (every pass, the cold start and the reference files; measured in the host page and copied by the runner). Fetch work: each request from its `fetch` call to its body in hand (the browser\'s queueing for a socket, the server\'s read and the loopback transfer; requests overlap, so it still sums concurrent HTTP). Verify work: sha256 of what was fetched.',
    '',
    '| cell | chunk requests / refused | chunk bytes | chunk fetch WORK | chunk verify WORK | documents: requests, fetch + verify | references: requests, fetch |',
    '| --- | ---: | ---: | ---: | ---: | --- | --- |',
  );
  for (const c of rows) {
    const h = c.route.host;
    if (h === 'unmeasured') {
      out.push(`| ${label(c)} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} |`);
      continue;
    }
    out.push(`| ${label(c)} | ${num(h.chunks.requests)} / ${num(h.chunks.refused)} | ${num(h.chunks.bytes)} B | ${whole(h.chunks.fetchMs)} | ${whole(h.chunks.verifyMs)} | ${num(h.docs.requests)}, ${whole(h.docs.fetchMs)} + ${whole(h.docs.verifyMs)} | ${num(h.refs.requests)}, ${whole(h.refs.fetchMs)} |`);
  }
  return out;
}

const median = (xs: number[]): Measured<number> => {
  if (xs.length === 0) return 'unmeasured';
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
};

/** Per pass: poses passed, worst idDiff, draw hashes equal, poses reconciled, ticks to settle (median, max), and the failing poses. */
function routePoseLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => routeOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Settled route, per pose (summary; every pose is in the JSON)', '',
    'Reconciled: poses where the memory ledger\'s kept bytes equalled the executor\'s own counters after the settle (a pose where they differ fails). Reference index: the sha256 of the index.json the page read, which the phase check requires to be the runner\'s.',
    '',
    '| cell | pass | poses passed | worst idDiff | draw hash equal | reconciled | coverage problems | ticks median / max | wall time | failing poses |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const c of rows) {
    const r = routeOf(c)!;
    for (const p of r.passes) {
      const comps = p.transitions.map((t) => t.comparison).filter((x): x is Comparison => x !== 'unmeasured');
      const worst: Measured<number> = comps.length === 0 ? 'unmeasured' : Math.max(...comps.map((x) => x.idDiff));
      const hashes = p.transitions.map((t) => t.drawHashEqual).filter((x): x is boolean => x !== 'unmeasured');
      const recs = p.transitions.map((t) => t.reconcile).filter((x): x is RuntimeStats['reconcile'] => x !== undefined && x !== 'unmeasured');
      const cover = p.transitions.map((t) => t.coverageProblems).filter((x): x is number => x !== 'unmeasured');
      const ticks = p.transitions.map((t) => t.ticks);
      const failing = p.transitions.filter((t) => !t.pass);
      const failText = failing.length === 0 ? '-' : failing.slice(0, 5).map((t) => `${t.id}: ${esc(t.why.join('; ')).slice(0, 120)}`).join('<br>') + (failing.length > 5 ? `<br>and ${failing.length - 5} more` : '');
      out.push(`| ${label(c)} | ${p.pass} | ${p.passed}/${p.transitions.length} | ${worst === 'unmeasured' ? UNMEASURED : `${(worst * 100).toFixed(3)} %`} | ${hashes.length === 0 ? UNMEASURED : `${hashes.filter(Boolean).length}/${hashes.length}`} | ${recs.length === 0 ? UNMEASURED : `${recs.filter((x) => x.equal).length}/${recs.length}`} | ${cover.length === 0 ? UNMEASURED : cover.reduce((a, b) => a + b, 0)} | ${num(median(ticks))} / ${ticks.length === 0 ? UNMEASURED : Math.max(...ticks)} | ${secs(p.ms)} | ${failText} |`);
    }
    out.push(`| ${label(c)} | reference index | ${String(r.referenceIndexSha256)} | | | | | | | |`);
  }
  return out;
}

const share = (t: TimedRecord): string => {
  const s = t.intervalShare;
  return s === 'unmeasured' ? UNMEASURED : `${pct(s.one)} / ${pct(s.two)} / ${pct(s.threeOrMore)}`;
};
const four = (p: TimedRecord['frameMs']): string => `${num(p.p50)} / ${num(p.p95)} / ${num(p.p99)} / ${num(p.max)}`;

function timedLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => timedOf(c) !== undefined);
  if (rows.length === 0) return [];
  const out = [
    '', '## Timed traversal: one traversal per cell, fixed order, one machine (recorded, never a pass condition)', '',
    'Each cell is one real-time traversal, in the run\'s fixed order, with no repeat and no cooldown, in one GPU process per browser: differences of a few percent between cells are not findings. The page answers `fail` when a frame was not drawn, when the executor reported a GPU error after a frame it had answered as drawn (late errors), or when animation frames stopped. A traversal from a page that was hidden on some frame is INVALID: a hidden page throttles animation frames.',
    '',
    'Per-frame times: milliseconds of wall time on the page\'s thread, as p50 / p95 / p99 / max; none is CPU time and the GPU process\'s own time is in none. Tick wall: the awaited runtime tick, which is not one kind of work: it is the spine plus the upload wait. Upload wait: the tick\'s time inside the executor (`applyResources` and `applyWorld`: its uploads and GPU object creation, which differ per executor) INCLUDING what the executor waits for before it answers, on WebGPU its error scopes\' answer from the GPU process, during which the browser may run other tasks, on WebGL2 the synchronous `getError`. Spine: tick wall minus upload wait, the runtime\'s own part of the tick (the same code for every executor), an upper bound on its CPU work. Plan: the frame plan. Render: the executor\'s `render` call alone. Refresh: the display\'s refresh interval measured over idle animation frames before the clock starts, and the clock\'s resolution.',
    '',
    '| cell | valid | frames | metres | refresh interval (clock resolution) | tick wall | upload wait | spine | plan | render | tick wall + plan + render | harness reads | undrawn | late errors | render error | problems |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |',
  ];
  for (const c of rows) {
    const t = timedOf(c)!;
    const valid = `${t.valid ? 'yes' : 'INVALID (page hidden)'}${t.stalled ? ', STALLED (no animation frame)' : ''}`;
    const late = t.lateErrorFrames === 0 ? '0' : `${t.lateErrorFrames}: ${esc(t.lateErrors.join('; ')).slice(0, 200)}`;
    out.push(`| ${label(c)} | ${valid} | ${num(t.frames)} | ${num(Math.round(t.metres))} / ${num(Math.round(t.lengthMetres))} | ${num(t.display.refreshMs, 'ms')} (${num(t.display.clockResolutionMs, 'ms')}) | ${four(t.work.tickWallMs)} | ${four(t.work.uploadWaitMs)} | ${four(t.work.spineMs)} | ${four(t.work.planMs)} | ${four(t.work.renderMs)} | ${four(t.work.totalMs)} | ${four(t.work.harnessMs)} | ${t.undrawnFrames} | ${late} | ${t.renderError === 'unmeasured' ? 'none' : esc(t.renderError).slice(0, 160)} | ${t.problems.length === 0 ? 'none' : esc(t.problems.join('; ')).slice(0, 200)} |`);
  }
  out.push(
    '', 'Intervals between animation frames, quantised to the display\'s refresh interval: an interval lasts a whole number of refreshes, so these percentiles say how many refreshes frames took, not what the renderer cost (the desktop envelope\'s gates, p95 16.7 ms and p99 25 ms, are one refresh at 60 Hz: 16.7 against 16.9 ms is timer rounding). Share: the fraction of intervals that lasted one, two, and three or more refreshes. Slow frames: intervals over 100 ms, with the upload bytes and batches of the tick that filled them.',
    '',
    '| cell | interval p50 / p95 / p99 / max (ms) | share at 1 / 2 / 3+ refreshes | slow frames |',
    '| --- | ---: | ---: | --- |',
  );
  for (const c of rows) {
    const t = timedOf(c)!;
    const slow = t.slowFrames.length === 0 ? '0' : `${t.slowFrames.length}: ${t.slowFrames.slice(0, 3).map((s) => `${num(Math.round(s.ms))} ms at ${num(Math.round(s.metres))} m (${num(s.uploadedBytes)} B, ${s.batches} batches)`).join('; ')}`;
    out.push(`| ${label(c)} | ${four(t.frameMs)} | ${share(t)} | ${slow} |`);
  }
  out.push(
    '', 'Cells shown from a parent: terrain drawn coarser than the policy wants at that distance, gathered only on frames where the runtime counts such a cell or the tick reports a problem, so the counts are a lower bound (episodes; cell-frames summed; the runtime\'s own fallback count summed over every frame beside it). Nearest observed: the smallest ground distance from the camera to such a cell when it first showed, among the stretches gathered; the true nearest may be smaller. How far streaming lags the camera belongs to the decode path (the requests in flight wait for the decode workers; detail is last in the request order), not to the level policy.',
    '',
    '| cell | requests in flight / decode workers | parent episodes / cell-frames | runtime fallback cell-frames | nearest observed parent cell (the true nearest may be smaller) | longest parent stretch |',
    '| --- | ---: | ---: | ---: | ---: | --- |',
  );
  for (const c of rows) {
    const t = timedOf(c)!;
    const long = t.parentCells.longest[0];
    const longText = long === undefined ? '-' : `cell (${long.cell.x}, ${long.cell.z}) ${long.frames} frames from ${num(Math.round(long.startMetres), 'm')}, wanted rank ${long.wanted}, shown ${long.shown}`;
    out.push(`| ${label(c)} | ${t.pipeline.concurrency} / ${t.pipeline.decodeWorkers} | ${num(t.parentCells.episodes)} / ${num(t.parentCells.cellFrames)} | ${num(t.parentCells.fallbackCellFrames)} | ${whole(t.parentCells.nearestMetres, 'm')} | ${longText} |`);
  }
  out.push('', '## Envelopes (maxima over the timed traversal beside each envelope\'s ceiling)', '');
  out.push('Triangles and instances are counts; draw groups are the runtime\'s planned groups; draw calls are each executor\'s own count of its last colour pass and are not comparable across executors; ledger total in bytes. `not declared`: the envelope names no ceiling for that figure.', '');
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
    'Per view: the page\'s checks (settled at the pose, no coverage or lifecycle problem, the ledger reconciled with the executor) and the runner\'s `compareCapture` against the CPU reference. idDiff: fraction of pixels whose id differs. Reconcile: the ledger\'s kept bytes against the executor\'s own counters at the settled pose.',
    '',
    '| cell | view | pass | idDiff | interiorDiff | missing / extra / shrunk | depthOver | reconcile | why |',
    '| --- | --- | --- | ---: | ---: | --- | ---: | --- | --- |',
  ];
  for (const c of rows) {
    for (const v of (c.views.result as ViewsRecord).views) {
      const k = v.comparison;
      const cmp = k === 'unmeasured'
        ? `${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED} | ${UNMEASURED}`
        : `${(k.idDiff * 100).toFixed(3)} % | ${(k.interiorDiff * 100).toFixed(3)} % | ${k.missingEntities.length} / ${k.extraEntities.length} / ${k.shrunkEntities.length} | ${(k.depthOver * 100).toFixed(3)} %`;
      const why = [...(v.detail ? [v.detail] : []), ...(k === 'unmeasured' ? [] : k.why)].join('; ');
      out.push(`| ${label(c)} | ${v.id} | ${v.pass ? 'pass' : 'FAIL'} | ${cmp} | ${reconcileText(v.reconcile)} | ${esc(why).slice(0, 200) || '-'} |`);
    }
  }
  return out;
}

function lateLines(cells: readonly Phase2Cell[]): string[] {
  const rows = cells.filter((c) => c.late.result !== 'unmeasured');
  if (rows.length === 0) return [];
  const out = [
    '', '## Late arrival', '',
    'A step whose rule matched no request held nothing and fails the run; only a step the script marked skipped is exempt (its note says why).',
    '',
    '| cell | step | ticks | cold ticks | matches | note |', '| --- | --- | ---: | ---: | --- | --- |',
  ];
  for (const c of rows) {
    const r = c.late.result as LateRecord;
    for (const s of r.steps) out.push(`| ${label(c)} | ${s.name}${s.skipped === true ? ' (skipped)' : ''} | ${s.ticks} | ${s.coldTicks} | ${s.matches.join(', ') || '-'} | ${esc(s.note ?? '') || '-'} |`);
    const end = r.zeroLiveAtEnd === true ? 'the release left nothing' : r.zeroLiveAtEnd === false ? `the release was NOT zero: ${lateReleaseText(r)}` : 'the release is unmeasured';
    out.push(`| ${label(c)} | (all) | ${r.ticks} | | refused in step ${r.refusedInStep} | ${r.problems.length} problems; ${end}${r.failure !== undefined && r.failure !== 'unmeasured' ? `; stopped ${esc(r.failure).slice(0, 200)}` : ''} |`);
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

function codeLines(r: Phase2Report): string[] {
  const one = (s: Measured<CodeState>): string => (s === 'unmeasured' ? UNMEASURED
    : `HEAD ${s.commit}, tree of standard/ ${s.standardTree}, ${s.dirty === 'unmeasured' ? 'cleanliness unmeasured' : s.dirty.length === 0 ? 'standard/ clean' : `standard/ DIRTY (${s.dirty.length} paths: ${esc(s.dirty.slice(0, 5).join(', '))})`}, kernel wasm sha256 ${s.kernelWasmSha256}, kernel glue sha256 ${s.kernelGlueSha256}`);
  return [`- code at the start: ${one(r.code.start)}`, `- code at the end: ${one(r.code.end)}`, ...codeNotes(r.code).map((n) => `- note: ${n}`)];
}

function cullLine(r: Phase2Report): string {
  const c = r.cullCheck;
  if (c === 'unmeasured') return '- culling check: none (standard/trials/phase2/cull-check.json is absent)';
  const problems = cullCheckProblems(c, r.world);
  return `- culling check (${c.date}): ${c.poses} poses (${c.views} views, ${c.routePoses} route poses) captured on the CPU reference with and without frustum culling: ${c.equal ? 'identical ids and depth' : 'DIFFERENT'}; culling left out ${num(c.culledInstances)} instances over ${c.posesWithCulling} poses; catalog ${c.catalogSha256}${problems.length > 0 ? `; NOT valid for this run: ${esc(problems.join('; '))}` : ''}`;
}

/**
 * The phase check and the required cells' table first, then findings and reported cells, then the figures (the views,
 * memory per executor and configuration, the boundaries, the route's poses, late arrival, the timed traversal, the
 * envelopes) and the figures' known limits. An absent figure prints `unmeasured`, never 0.
 */
export function phase2Markdown(r: Phase2Report): string {
  const v = phaseCheck(r);
  const head = v.verdict === 'no-verdict' ? `**no verdict** (${v.noVerdict.map(esc).join('; ')})` : `**${v.verdict}**`;
  const d = r.references.committedDifferences;
  const committed = d === 'unmeasured' ? 'not compared with the committed index' : d.length === 0 ? 'every entry equal to the committed index, field by field' : `DIFFERS from the committed index: ${esc(d.slice(0, 3).join('; '))}`;
  const out: string[] = [
    '# Phase 2: static renderers on the 1 km world', '',
    `- phase check: ${head}; ${v.reasons.length} blocking condition(s) in required cells, ${v.missing.length} required cell(s) missing`,
    `- at: ${r.at}; commit: ${r.commit}; wall time ${secs(r.ms)}`,
    ...codeLines(r),
    `- machine: ${esc(r.machine.os)}; cpu ${esc(r.machine.cpu)}; gpu ${esc(r.machine.gpu)}`,
    `- world: ${r.world.name}; catalog sha256 ${r.world.catalogSha256} (from the world's own documents); level policy ${r.world.policy}`,
    `- references: catalog sha256 ${r.references.catalogSha256}; policy ${r.references.policy}; size ${r.references.size === 'unmeasured' ? 'unmeasured' : `${r.references.size.width} x ${r.references.size.height}`}; index.json sha256 ${r.references.indexSha256}; ${committed}`,
    cullLine(r),
    `- world pages that answered: ${r.worldResults}`,
    `- thresholds: ${r.thresholds.frozen ? 'frozen' : 'NOT frozen'} (${esc(JSON.stringify(r.thresholds))})`,
    ...(r.partial ? [`- filters: ${r.filters.join(', ')}`] : []),
    ...r.browsers.map((b) => `- ${b.id}: ${BROWSER_NAMES[b.id] ?? b.id}, version ${b.version}; WebGL renderer ${esc(String(b.renderer))}`),
  ];
  if (v.reasons.length > 0) {
    out.push('', v.verdict === 'no-verdict' ? '## What would block the phase' : '## Why the phase is blocked', '');
    for (const why of v.reasons.slice(0, 60)) out.push(`- ${esc(why)}`);
    if (v.reasons.length > 60) out.push(`- and ${v.reasons.length - 60} more`);
  }
  const required = r.cells.filter((c) => c.role === 'required');
  const findings = r.cells.filter((c) => c.role === 'finding');
  const reported = r.cells.filter((c) => c.role === 'reported');
  const cellsNote = 'Adapter: the string the executor reported for the device it drew on (a software adapter here would mean the cell did not run on the GPU). Probe: the cell\'s probe page, which runs the probe scene and the conformance steps before the modes; a required cell whose probe did not pass is blocked.';
  out.push('', '## Required cells', '', cellsNote, '', ...(required.length === 0 ? ['none in this run'] : cellsTable(required)));
  if (findings.length > 0) out.push('', '## Findings cells (never blocking: SwiftShader, the kernel on WebGL2)', '', ...cellsTable(findings));
  if (reported.length > 0) out.push('', '## Reported cells (PlayCanvas with release-sources, not required)', '', ...cellsTable(reported));
  out.push(...viewsLines(r.cells), ...memoryLines(r.cells), ...boundaryLines(r.cells), ...routePoseLines(r.cells), ...lateLines(r.cells), ...timedLines(r.cells), ...noteLines(r.cells));
  return `${out.join('\n')}\n`;
}
