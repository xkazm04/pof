/**
 * The skinning steps of the conformance sequence: what each one does with the scene's data (`buildSkinScene` of
 * `@pof-std/engine-render3d`), and for which executors it is recorded as not run. Pure, like `conformance.ts`, which
 * runs them after the boundary version 3 steps: every step starts from a fresh init and shares no state with another.
 *
 * Skinning is a capability (`info.capabilities.skinning`), not a rule every executor obeys, so a step is not run,
 * which is neither a pass nor a failure, when the executor states it lacks what the step checks: every drawing step on an
 * executor without the capability, and `skin-shadow` on the CPU reference, which has no shadow map. The one step an
 * executor without the capability runs is `skin-unsupported`: it must refuse a `skin1` mesh by name. An executor that
 * claims the capability runs every drawing step, and one other than the CPU reference that reports `no-shadow-map` FAILS
 * `skin-shadow` (`skinLacking`), as the boundary 3 steps do.
 */
import { NO_SHADOW_MAP, UNSUPPORTED_LAYOUT, emptyBatch } from '@pof-std/engine-render3d';
import type { Capture, ConformanceView, DrawnStep, Executor, ExecutorInfo, PoseBatch, PosedStep, ResourceBytes, SkinScene } from '@pof-std/engine-render3d';

export const SKIN_STEPS = ['skin-identity', 'skin-bend', 'skin-shared-mesh', 'skin-bounds', 'skin-shadow', 'skin-pose-refusals', 'skin-unsupported'] as const;
export type SkinStepName = (typeof SKIN_STEPS)[number];

/** The detail of a drawing step not run on an executor without the capability. */
export const NOT_RUN_NO_SKINNING = 'not run: the executor reports capabilities.skinning false';
/** The detail of `skin-unsupported` on an executor that draws `skin1`: there is nothing for it to refuse. */
export const NOT_RUN_SKINNING = 'not run: the executor draws skin1 (capabilities.skinning true)';

type Reported = Pick<ExecutorInfo, 'executor' | 'features'> & { capabilities?: ExecutorInfo['capabilities'] };

/** true when the executor states the capability; an info without the field (a stale build) has none. */
export const skins = (info: Reported): boolean => info.capabilities?.skinning === true;

/** Why `name` is not run on this executor, or undefined when it runs. */
export function skinNotRun(name: SkinStepName, info: Reported): string | undefined {
  if (name === 'skin-unsupported') return skins(info) ? NOT_RUN_SKINNING : undefined;
  if (!skins(info)) return NOT_RUN_NO_SKINNING;
  if (name === 'skin-shadow' && info.executor === 'cpu' && info.features.includes(NO_SHADOW_MAP)) return `not run: the executor reports ${NO_SHADOW_MAP}`;
  return undefined;
}

/** Why `name` fails before it is run: an executor other than the CPU reference claims skinning and reports no shadow map. */
export function skinLacking(name: SkinStepName, info: Reported): string | undefined {
  if (name !== 'skin-shadow' || !skins(info) || info.executor === 'cpu' || !info.features.includes(NO_SHADOW_MAP)) return undefined;
  return `the ${info.executor} executor reports ${NO_SHADOW_MAP}: only the cpu reference may lack what a step needs`;
}

/** What `conformance.ts` gives the steps. */
export interface SkinContext {
  ex: Executor;
  scene(): SkinScene;
  /** A fresh init, then the step's resources and world. */
  setUp(d: DrawnStep): Promise<ExecutorInfo>;
  /** Captures the view and throws what differs from it. */
  look(v: ConformanceView, label?: string): Promise<Capture>;
}

const json = (v: unknown): string => JSON.stringify(v);
/** Every byte entry but wasmMemory, which a refused batch may grow by decoding it and which is not executor state (as `conformance.ts`). */
function owned(b: ResourceBytes): string {
  const { wasmMemory: _wasmMemory, ...rest } = b;
  return json(rest);
}
function expect(ok: boolean, want: string): asserts ok {
  if (!ok) throw new Error(want);
}

/** true when two captures are byte for byte the same in colour, ids and depth. */
function same(a: Capture, b: Capture): boolean {
  const bytes = (x: ArrayBufferView): Uint8Array => new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  const equal = (x: Uint8Array, y: Uint8Array): boolean => x.length === y.length && x.every((v, i) => v === y[i]);
  return a.width === b.width && a.height === b.height && equal(bytes(a.color), bytes(b.color)) && equal(bytes(a.entityIds), bytes(b.entityIds)) && equal(bytes(a.depth), bytes(b.depth));
}

/** The run of every skinning step. */
export function skinRuns(c: SkinContext): Record<SkinStepName, () => Promise<string | void>> {
  const applyPoses = (b: PoseBatch, what: string): void => {
    expect(typeof c.ex.applyPoses === 'function', 'the executor claims skinning and has no applyPoses');
    const r = c.ex.applyPoses(b);
    expect(r.ok, `${what} answered ${json(r)}`);
    expect(c.ex.stats().appliedPoseSeq === b.seq, `after ${what} stats().appliedPoseSeq is ${c.ex.stats().appliedPoseSeq}, not ${b.seq}`);
  };
  /** A fresh life with the step's resources and world, then its first pose. */
  const posed = async (d: PosedStep): Promise<void> => {
    await c.setUp(d);
    applyPoses(d.pose, 'the step\'s pose');
  };
  return {
    'skin-identity': async () => {
      const d = c.scene().identity;
      await c.setUp(d);
      const compare = async (when: string): Promise<void> => {
        for (const [plain, skinned] of d.pairs) {
          const a = await c.ex.capture(plain);
          const b = await c.ex.capture(skinned);
          expect(same(a, b), `${when}: frame ${plain.frame}${plain.lighting ? ' (lit)' : ''}: the skin1 row does not draw byte for byte as its pms1 twin`);
        }
      };
      await compare('in the bind pose (no pose yet)');
      await c.look(d.view, 'the skin1 row: ');
      applyPoses(d.pose, 'the identity palette');
      await compare('under the identity palette');
    },
    'skin-bend': async () => {
      const d = c.scene().bend;
      await c.setUp(d);
      await c.look(d.bind, 'the bind pose: ');
      applyPoses(d.pose, 'the bend');
      await c.look(d.bent, 'bent: ');
    },
    'skin-shared-mesh': async () => {
      const d = c.scene().sharedMesh;
      await c.setUp(d);
      await c.look(d.before, 'both in the bind pose: ');
      applyPoses(d.pose, 'the left row\'s tilt');
      await c.look(d.tilted, 'the left row tilted, the right in its bind pose: ');
      applyPoses(d.second, 'the right row\'s tilt');
      await c.look(d.after, 'both tilted, each its own way: ');
    },
    'skin-bounds': async () => {
      const d = c.scene().bounds;
      await c.setUp(d);
      await c.look(d.rest, 'the rest pose: ');
      applyPoses(d.pose, 'the raised arm');
      await c.look(d.raised, 'the raised arm: ');
    },
    'skin-shadow': async () => {
      const d = c.scene().shadow;
      await c.setUp(d);
      await c.look(d.bind, 'the bind pose\'s shadow: ');
      applyPoses(d.pose, 'the bend');
      await c.look(d.posed, 'the posed shadow: ');
      const s = c.ex.stats();
      expect(s.passes.shadow !== undefined && s.passes.shadow.instances === d.expect.casters, `passes.shadow is ${json(s.passes.shadow)}, not ${d.expect.casters} caster`);
    },
    'skin-pose-refusals': async () => {
      const d = c.scene().poseRefusals;
      await posed(d);
      const before = await c.look(d.view, 'posed: ');
      const w = c.ex.applyWorld(d.destroy);
      expect(w.ok && w.revision === 2, `destroying the second skinned row answered ${json(w)}`);
      const named: string[] = [];
      for (const r of d.refused) {
        const got = c.ex.applyPoses!(r.batch);
        expect(!got.ok && got.refusal.reason === r.reason && got.refusal.index === r.index, `${r.name} answered ${json(got)}, not ${r.reason} at ${r.index}`);
        expect(c.ex.stats().appliedPoseSeq === 1, `${r.name}: the refused batch moved appliedPoseSeq to ${c.ex.stats().appliedPoseSeq}`);
        expect(same(await c.ex.capture(d.view.frame), before), `${r.name}: the refused batch changed what is drawn`);
        named.push(r.reason);
      }
      applyPoses(d.next, 'the straightening pose after the refusals');
      await c.look(d.straight, 'straightened: ');
      return `refused: ${named.join(', ')}`;
    },
    'skin-unsupported': async () => {
      const d = c.scene().unsupported;
      // A fresh life with nothing in it: the skin1 batch is its second.
      await c.setUp({ resources: { seq: 1, commands: [] }, world: emptyBatch(1) });
      const seq = c.ex.stats().appliedResourceSeq;
      const bytes = owned(c.ex.stats().resourceBytes);
      const r = await c.ex.applyResources({ ...d.skinned, seq: seq + 1 });
      expect(!r.ok && r.reason === 'failed' && r.detail.startsWith(`command ${d.index}: ${UNSUPPORTED_LAYOUT}`), `a skin1 mesh answered ${json(r)}, not failed naming ${UNSUPPORTED_LAYOUT} at command ${d.index}`);
      expect(c.ex.stats().appliedResourceSeq === seq, `the refused batch moved the seq to ${c.ex.stats().appliedResourceSeq}`);
      const after = owned(c.ex.stats().resourceBytes);
      expect(after === bytes, `the refused batch changed resourceBytes: ${bytes} -> ${after}`);
      const ok = await c.ex.applyResources({ ...d.plain, seq: seq + 1 });
      expect(ok.ok && ok.seq === seq + 1, `the same batch with a pms1 mesh answered ${json(ok)}`);
      return r.ok ? '' : r.detail;
    },
  };
}

