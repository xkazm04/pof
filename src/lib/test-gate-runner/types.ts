/**
 * Test-gate runner — the executor seam that drains `deferred` L3/L4 pipeline
 * artifacts into real pass/fail verdicts. See docs/catalog/L3-L4-RUNNER.md.
 */

import type { GateEvidence } from '@/types/observation';

export type GateTier = 'L3' | 'L4';

/** One timed input in a behavioural scenario. `key` = real simulated key through the
 *  IMC (e.g. "W"/"SpaceBar"); else `action` (path) + `value` injects the post-modifier
 *  vector directly. */
export interface GateScenarioInput {
  key?: string;
  action?: string;
  value?: [number, number];
  /** Non-input event at `start`: 'activate_ability' + eventArg=<gameplay tag> (e.g.
   *  'Ability.Fireball') activates it directly on the pawn's ASC — bypasses Boolean-key
   *  input fidelity gaps to test the ability's *effect*. */
  event?: string;
  eventArg?: string;
  start: number;
  duration: number;
}

/** An assertion over the observed result of a scenario. All must hold to pass.
 *  Discriminators are the calibration-proven ones (arm-droop variance = animation,
 *  displacement = movement) — not symbolic "test returned PASS". */
export type AttrName = 'health' | 'stamina' | 'mana';

export type GateAssertion =
  | { kind: 'animated'; minSwingDeg?: number } // arm-droop varies across samples (walk cycle); default ≥10°
  | { kind: 'moved'; minDist?: number; in3D?: boolean } // pawn displaced ≥ minDist; 2D by default, hypot3 when `in3D` and loc_z present; default ≥50
  | { kind: 'static'; maxSwingDeg?: number }   // arm-droop ~constant (T-pose / not animating); default ≤5°
  | { kind: 'montage-playing' }                // a montage played in ≥1 sample (attack/cast/dodge fired)
  | { kind: 'attribute-drop'; name: AttrName; minDelta?: number } // resource consumed (max−min ≥ minDelta; default 1)
  | { kind: 'min-speed'; minSpeed?: number }   // peak observed speed ≥ minSpeed (real locomotion velocity); default ≥50
  | { kind: 'vertical-displacement'; minRise?: number } // max |loc_z − startZ| ≥ minRise — a jump/knockback lifts the pawn (previously unobservable); default ≥50
  | { kind: 'ability-activated'; tag?: string }; // montage played OR any resource dropped (the ability committed); `tag` names the requested ability so an unresolvable tag reports LOUDLY (not the generic "no effect")

/** A behavioural L3 scenario: drive timed inputs in a real game loop, then assert on
 *  the *observed* effect (the harness `observation.run_scenario` contract). */
export interface GateScenario {
  map: string;
  totalSeconds: number;
  numSamples: number;
  settle?: number;
  /** Optional: force-play an anim asset at Begin (single-node) — isolates mesh vs ABP. */
  playAnim?: string;
  /** Destroy AI-possessed pawns at scenario start so combat can't interfere with the observed
   *  behaviour (e.g. isolate locomotion — enemies otherwise stagger the player). Honored by the
   *  L4 capture path already; the L3 spawn writer now forwards it too. */
  disableAI?: boolean;
  inputs: GateScenarioInput[];
  assert: GateAssertion[];
}

/** One deferred Test Gate to run, derived from a `pipeline_artifacts` row. */
export interface GateJob {
  catalogId: string;
  entityId: string;
  step: string;
  tier: GateTier;
  /** L3 only — the UE automation test/filter, recovered from the deferred reason. */
  testName?: string;
  /** L3 behavioural — a scenario to drive + observe (faithful gate). Takes precedence
   *  over `testName` in the spawn executor. */
  scenario?: GateScenario;
  /**
   * Explicit gameplay-ability tag for scenario resolution, read from the artifact's
   * `data.abilityTag`. The documented escape hatch for an entityId whose blind PascalCase does
   * NOT match the registered tag (which otherwise reads as "no montage and no resource" —
   * indistinguishable from a broken ability). Honored by BOTH key-building sites: the L3
   * `collectDeferred` and the L4 `captureResolver`.
   */
  abilityTag?: string;
  /** The original deferred reason (for context / skip messages). */
  reason?: string;
  /** Hash of the content the gate was collected for. A verdict lands only while the step still holds it. */
  contentHash?: string;
}

/** The outcome of running a gate. `deferred` = the run proved the test is PLANNED but
 *  not registered in UE (an honest wait, not a red failure). */
interface GateVerdictBase {
  /** Human-readable; becomes the artifact's new `reason`. */
  detail: string;
  /**
   * L4: the rendered frame this verdict was judged from. Surfaced as a first-class field so
   * the loop CLOSES — the agent is handed a frame to READ with its own eyes, not trusted to
   * remember to look. The automated judge — whichever eye the vision plan reached — catches
   * only gross errors (T-pose, black scene, missing humanoid); it will pass a mannequin
   * standing in a non-attack or miss debug cruft. Reviewing this PNG is what catches those.
   */
  screenshot?: string;
  /**
   * Structured, SIZE-BOUNDED proof behind this verdict — which markers matched, the observed
   * scenario stats/samples, the captured frame, the judge text. `drainOne` merges this into the
   * artifact's `data.evidence` so the judge fleet + /status audit can judge the verdict directly
   * instead of re-running the gate. Schema + caps: `GateEvidence` in `@/types/observation`.
   */
  /** Executor-specific payload (logs, assertion results) — for debugging. */
  raw?: unknown;
}

/** `pass` / `fail` are CLAIMS about a run, so they must carry the observation that decided them
 *  (Tiers of Truth: no verdict without ground truth). `deferred` is an honest wait and may omit it. */
export type GateVerdict =
  | (GateVerdictBase & {
      status: 'deferred';
      /** Structured, SIZE-BOUNDED proof behind this verdict (`GateEvidence` in `@/types/observation`). */
      evidence?: GateEvidence;
    })
  | (GateVerdictBase & {
      status: 'pass' | 'fail';
      /** Structured, SIZE-BOUNDED proof behind this verdict — REQUIRED for pass/fail. `drainOne`
       *  merges it into the artifact's `data.evidence` so the judge fleet + /status can audit it. */
      evidence: GateEvidence;
    });

/**
 * The outcome of resolving an L4 frame for a job — richer than a bare path so the executor
 * can stamp WHAT was actually photographed into evidence, and honestly DEFER (never a silent
 * VerticalSlice fallback) when a scenario's declared map can't be rendered.
 */
export interface CaptureResolution {
  /** The rendered frame path, or null if none was produced. */
  screenshot: string | null;
  /** The map actually photographed — stamped into evidence. */
  map?: string;
  /** True when a per-gate scenario drove the frame (vs a generic settle). */
  scenarioDriven?: boolean;
  /**
   * Set when the resolver DECLINED honestly — e.g. a scenario-declared map produced no frame
   * (missing/unlit). The L4 gate stays `deferred` with this reason; it is NOT silently retried
   * on the default lit slice (that would judge the wrong scene).
   */
  deferredReason?: string;
}

/**
 * A screenshot resolver's return. Legacy `string | null` stays valid (an operator-supplied
 * path / the default null resolver); the autonomous capture resolver returns the richer
 * {@link CaptureResolution} so map/entity/scenario metadata reaches the evidence.
 */
export type ScreenshotResolution = string | null | CaptureResolution;

/**
 * Runs gates of a single tier. The seam: the bridge (running editor), spawn
 * (headless UnrealEditor-Cmd), and visual-bridge (RHI + the routed eye) executors all
 * satisfy this, so the run mode is chosen at call time, not baked in.
 */
export interface GateExecutor {
  readonly id: string;
  readonly tier: GateTier;
  /** Can this executor run right now? (e.g. bridge reachable, spawn enabled). */
  available(): Promise<boolean>;
  run(job: GateJob): Promise<GateVerdict>;
  /**
   * Optional grouped-execution pre-pass. Called ONCE per drain pass (after `available()`)
   * with all of this executor's tier-matched jobs, so an executor that can amortise boot
   * cost runs them together and caches per-job verdicts that `run` then returns. The spawn
   * executor uses this to boot ONE headless `UnrealEditor-Cmd` for many automation gates
   * (`Automation RunTests A+B+C;Quit`); jobs it can't group (behavioural scenarios) are left
   * for per-job `run`. Executors that can't batch (bridge, visual) simply omit it.
   */
  prepareBatch?(jobs: GateJob[]): Promise<void>;
}

export interface DrainResult {
  job: GateJob;
  verdict?: GateVerdict;
  /** Set instead of `verdict` when the job was not run (stays deferred). */
  skipped?: string;
}

export interface DrainSummary {
  /** Produced a verdict (pass / fail / deferred) — the executor actually ran the gate. */
  ran: number;
  passed: number;
  failed: number;
  /**
   * Ran to a `deferred` verdict — the gate executed but produced no pass/fail: a judge
   * OUTAGE (L4) or a test-not-registered (both L3 executors report this identically). Distinct
   * from `skipped` (the gate never ran: no executor, unavailable, thrown error, limit). Counted
   * within `ran`, never in `passed`/`failed`.
   */
  deferred: number;
  /** The gate never ran (no/unavailable executor, missing test name, thrown error, limit). */
  skipped: number;
  /** Rendered frames produced by L4 gates this drain — READ these to verify the result by eye. */
  screenshots: string[];
  results: DrainResult[];
}
