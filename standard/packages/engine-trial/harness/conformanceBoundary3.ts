/**
 * The boundary version 3 steps of the conformance sequence: what each one does with the scene's data
 * (`buildBoundary3Scene` of `@pof-std/engine-render3d`), and for which executors it is recorded as not run. Pure, like
 * `conformance.ts`, which runs them: every step starts from a fresh init and shares no state with another.
 *
 * Each lit step captures its views and compares every sample's entity id (exactly), depth and colour (within the
 * conformance tolerance) with what `@pof-std/engine-materials` computes for the fixture. A step is not run, which is
 * neither a pass nor a failure, when the executor says it does not do what the step checks: every step but the two look
 * refusals for an executor that still draws as version 2 (`boundary-v2-drawing`), and the steps that need a shadow map
 * or texture levels for the CPU reference, which reports having none. Only the CPU reference may lack them: any other
 * executor that reports `no-shadow-map` or `no-texture-levels` FAILS the steps that need them (`boundary3Lacking`), so
 * a feature string cannot excuse a GPU executor from a step.
 */
import { BOUNDARY_2_DRAWING, NO_SHADOW_MAP, NO_TEXTURE_LEVELS, frameViolation } from '@pof-std/engine-render3d';
import { SHADING_RULES_REVISION } from '@pof-std/engine-materials';
import type {
  Boundary3Scene, Capture, ConformanceView, DrawnStep, Executor, ExecutorInfo, ExecutorStats, FrameRequest, LitNeed, LitStep, RefusalStep,
} from '@pof-std/engine-render3d';

export const BOUNDARY_3_STEPS = [
  'lit-diffuse', 'lit-specular', 'lit-environment', 'lit-ambient', 'lit-emissive', 'lit-fog', 'lit-display-curve', 'stylised-bands', 'stylised-shade',
  'stylised-suppression', 'sun-visibility', 'row-tint', 'set-attributes', 'masked-coverage', 'debug-outputs', 'shadow', 'shadow-part', 'water',
  'unknown-look', 'wrong-look-hash',
] as const;
export type Boundary3StepName = (typeof BOUNDARY_3_STEPS)[number];

/** The detail of a version 3 step not run on an executor that still draws as version 2. */
export const NOT_RUN_BOUNDARY_2 = `not run: ${BOUNDARY_2_DRAWING}`;
/** The detail of a step not run because the executor reports that it lacks what the step needs. */
export const notRunFor = (feature: string): string => `not run: the executor reports ${feature}`;

/** The two steps that need no version 3 drawing: a refusal is the shared frame rule, which every executor applies. */
const RUN_AT_BOUNDARY_2: ReadonlySet<Boundary3StepName> = new Set(['unknown-look', 'wrong-look-hash']);
const NEED_FEATURE: Record<LitNeed, string> = { 'shadow-map': NO_SHADOW_MAP, 'texture-levels': NO_TEXTURE_LEVELS };

/** The lit step of the scene behind each step name that is one. */
const LIT: Partial<Record<Boundary3StepName, (s: Boundary3Scene) => LitStep>> = {
  'lit-diffuse': (s) => s.diffuse, 'lit-specular': (s) => s.specular, 'lit-environment': (s) => s.environment, 'lit-ambient': (s) => s.ambient,
  'lit-emissive': (s) => s.emissive, 'lit-fog': (s) => s.fog, 'lit-display-curve': (s) => s.displayCurve, 'stylised-bands': (s) => s.stylisedBands,
  'stylised-shade': (s) => s.stylisedShade, 'stylised-suppression': (s) => s.stylisedSuppression, 'sun-visibility': (s) => s.sunVisibility,
  'row-tint': (s) => s.rowTint, 'debug-outputs': (s) => s.debugOutputs, shadow: (s) => s.shadow, 'shadow-part': (s) => s.shadowPart, water: (s) => s.water,
};

/** The executor's id and features, as its init reported them. */
type Reported = Pick<ExecutorInfo, 'executor' | 'features'>;

/** The feature an executor reports that says it lacks what `name` needs, if any. */
function lacking(name: Boundary3StepName, features: readonly string[], scene: Boundary3Scene): string | undefined {
  for (const need of LIT[name]?.(scene).needs ?? []) if (features.includes(NEED_FEATURE[need])) return NEED_FEATURE[need];
  return undefined;
}

/** Why `name` is not run on this executor, or undefined when it runs. Lacking what a step needs excuses the CPU reference alone. */
export function boundary3NotRun(name: Boundary3StepName, info: Reported, scene: Boundary3Scene): string | undefined {
  if (info.features.includes(BOUNDARY_2_DRAWING)) return RUN_AT_BOUNDARY_2.has(name) ? undefined : NOT_RUN_BOUNDARY_2;
  const feature = info.executor === 'cpu' ? lacking(name, info.features, scene) : undefined;
  return feature === undefined ? undefined : notRunFor(feature);
}

/**
 * Why `name` fails before it is run: an executor other than the CPU reference reports that it lacks what the step
 * needs. Undefined for the CPU reference, for an executor still drawing as version 2, and when nothing is lacking.
 */
export function boundary3Lacking(name: Boundary3StepName, info: Reported, scene: Boundary3Scene): string | undefined {
  if (info.executor === 'cpu' || info.features.includes(BOUNDARY_2_DRAWING)) return undefined;
  const feature = lacking(name, info.features, scene);
  return feature === undefined ? undefined : `the ${info.executor} executor reports ${feature}: only the cpu reference may lack what a step needs`;
}

/** What `conformance.ts` gives the steps: the executor, the scene, and its own helpers. */
export interface Boundary3Context {
  ex: Executor;
  scene(): Boundary3Scene;
  /** A fresh init, then the step's resources and world. */
  setUp(d: DrawnStep): Promise<ExecutorInfo>;
  /** Captures the view and throws what differs from it. */
  look(v: ConformanceView, label?: string): Promise<Capture>;
  /** The message a promise rejects with, or undefined when it resolves. */
  rejection(p: () => Promise<unknown>): Promise<string | undefined>;
  /** Whether the executor was given a canvas: `render` presents only then. */
  hasCanvas(): boolean;
}

const json = (v: unknown): string => JSON.stringify(v);
function expect(ok: boolean, want: string): asserts ok {
  if (!ok) throw new Error(want);
}
const hex = (n: number): string => `0x${(n >>> 0).toString(16).padStart(8, '0')}`;

/** The colour pass a capture reports must be the figures `stats()` gives at the top level. */
function colourPassReported(s: ExecutorStats, label: string): void {
  const c = s.passes.colour;
  expect(c !== undefined, `${label}stats().passes has no colour pass after a capture: ${json(s.passes)}`);
  expect(c.triangles === s.triangles && c.instances === s.instances, `${label}passes.colour ${json(c)} is not the top-level ${json({ triangles: s.triangles, instances: s.instances })}`);
}

/** The run of every boundary version 3 step. */
export function boundary3Runs(c: Boundary3Context): Record<Boundary3StepName, () => Promise<string | void>> {
  const lit = (step: (s: Boundary3Scene) => LitStep) => async (): Promise<void> => {
    const d = step(c.scene());
    await c.setUp(d);
    for (const v of d.views) {
      const label = `frame ${v.frame.frame}${v.frame.debugOutput ? ` (${v.frame.debugOutput.kind})` : ''}: `;
      await c.look(v, label);
      colourPassReported(c.ex.stats(), label);
    }
  };
  /** A shadow step: its samples, then the shadow pass in the stats, which a frame without a shadow block does not have. */
  const shadowed = (step: (s: Boundary3Scene) => LitStep & { expect: { casters: number } }) => async (): Promise<void> => {
    const d = step(c.scene());
    await c.setUp(d);
    // The later views first, then the first, whose stats are read below: a step's views differ only in the frame's biases.
    for (const view of d.views.slice(1)) await c.look(view, `frame ${view.frame.frame}: `);
    const v = d.views[0];
    await c.look(v);
    const s = c.ex.stats();
    expect(s.passes.shadow !== undefined && s.passes.shadow.instances === d.expect.casters, `passes.shadow is ${json(s.passes.shadow)}, not ${d.expect.casters} casters`);
    const size = v.frame.shadow?.mapSize ?? 0;
    expect(s.resourceBytes.shadowMapGpu === undefined || s.resourceBytes.shadowMapGpu >= size * size * 2, `resourceBytes.shadowMapGpu is ${s.resourceBytes.shadowMapGpu} for a ${size} x ${size} map`);
    const { shadow: _shadow, ...withoutShadow } = v.frame;
    await c.ex.capture({ ...withoutShadow, frame: v.frame.frame + d.views.length } as FrameRequest);
    expect(c.ex.stats().passes.shadow === undefined, `a frame without a shadow block reported a shadow pass: ${json(c.ex.stats().passes.shadow)}`);
  };
  /** A frame the look check refuses: not drawn, the reason naming the look and the hashes, and the valid frame after it drawn. */
  const refused = (step: (s: Boundary3Scene) => RefusalStep, names: (f: FrameRequest, own: string | undefined) => string[]) => async (): Promise<string> => {
    const d = step(c.scene());
    const info = await c.setUp(d);
    const rule = frameViolation(d.refused, { maxTextureSize: info.maxTextureSize });
    expect(rule !== undefined, 'the scene\'s frame is not one the frame rules refuse');
    // The hash this build has for the look, when it has the look: the last 0x... of the shared rule's message.
    const own = /this executor has (0x[0-9a-f]{8})/.exec(rule)?.[1];
    const wanted = names(d.refused, own);
    const naming = (message: string): boolean => wanted.every((w) => message.includes(w));
    expect(!c.ex.render(d.refused).drawn, 'render drew a frame whose look it was not built with');
    const e = c.ex.stats().lastRenderError;
    expect(e !== undefined && e.frame === d.refused.frame && naming(e.message), `render: lastRenderError is ${json(e)}, which does not name ${wanted.join(', ')}`);
    const why = await c.rejection(() => c.ex.capture(d.refused));
    expect(why !== undefined && naming(why), `capture ${why === undefined ? 'resolved' : `rejected with '${why}'`}, not naming ${wanted.join(', ')}`);
    // A valid frame afterwards draws, and a clean render clears the error.
    await c.look(d.valid, 'the valid frame after: ');
    const r = c.ex.render(d.valid.frame);
    expect(r.drawn || !c.hasCanvas(), 'render of the valid frame after answered drawn: false');
    if (r.drawn) expect(c.ex.stats().lastRenderError === undefined, `a clean render left lastRenderError ${json(c.ex.stats().lastRenderError)}`);
    return e.message;
  };

  const runs: Partial<Record<Boundary3StepName, () => Promise<string | void>>> = {};
  for (const name of BOUNDARY_3_STEPS) {
    const step = LIT[name];
    if (step && name !== 'shadow' && name !== 'shadow-part') runs[name] = lit(step);
  }
  return {
    ...(runs as Record<Boundary3StepName, () => Promise<string | void>>),
    shadow: shadowed((s) => s.shadow),
    'shadow-part': shadowed((s) => s.shadowPart),
    'set-attributes': async () => {
      const d = c.scene().setAttributes;
      await c.setUp(d);
      await c.look(d.before, 'before: ');
      const bad = c.ex.applyWorld(d.unknownHandle);
      expect(!bad.ok && bad.refusal.reason === 'stale-handle' && bad.refusal.index === 1, `setAttributes on a handle that is not live answered ${json(bad)}, not stale-handle at 1`);
      expect(c.ex.stats().appliedRevision === 1, `the refused batch moved the world to revision ${c.ex.stats().appliedRevision}`);
      await c.look(d.before, 'after the refused batch: ');
      const ok = c.ex.applyWorld(d.change);
      expect(ok.ok && ok.revision === 2, `the tint change answered ${json(ok)}`);
      await c.look(d.after, 'after: ');
    },
    'masked-coverage': async () => {
      const d = c.scene().maskedCoverage;
      await c.setUp(d);
      await c.look(d.views[0], 'the cut: ');
      await c.look(d.views[1], 'coverage that disagrees with its texture: ');
    },
    'unknown-look': refused((s) => s.unknownLook, (f) => [f.lighting!.look, hex(f.lighting!.lookHash)]),
    'wrong-look-hash': refused((s) => s.wrongLookHash, (f, own) => [f.lighting!.look, hex(f.lighting!.lookHash), ...(own ? [own] : []), `shading rules revision ${SHADING_RULES_REVISION - 1}`]),
  };
}
