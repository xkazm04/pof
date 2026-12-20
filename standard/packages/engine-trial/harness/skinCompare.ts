/**
 * `mode=skin-compare` (character motion Task 10): every frame of the six skinning drawing steps (`buildSkinScene` of
 * `@pof-std/engine-render3d`) drawn on the executor and on the CPU reference, each step from a fresh init of both with
 * the same resources, world and poses in the same order, and the two captures compared over the whole frame, not only
 * at the steps' samples:
 *
 *  - entity ids: every pixel the same;
 *  - depth: every pixel within `CONFORMANCE_DEPTH_TOLERANCE`;
 *  - colour: every pixel the reference colours within `CONFORMANCE_COLOR_TOLERANCE` per channel. The reference marks
 *    what it cannot shade (`CPU_UNSHADED`, a lit row under a shadow block among them, since it has no shadow map), and
 *    such a pixel is not compared; the shadow itself is the `skin-shadow` conformance step's, against `shadowMapOf`.
 *
 * Each frame also reports how many pixels each executor drew, so a raised limb kept or dropped shows in the counts
 * (the bounds step's figure sits wholly below the frustum in its rest pose, so only its raised arm can be drawn). And
 * the bend's blended quad reports its depth at the step's three samples against the depth worked out by hand, with the
 * tolerance, so the margin by which a divide-by-256 skinner would fail is measured on this executor, not assumed.
 *
 * Pure apart from the executors it is given; the world frame runs it.
 */
import { CONFORMANCE_COLOR_TOLERANCE, CONFORMANCE_DEPTH_TOLERANCE, buildSkinScene } from '@pof-std/engine-render3d';
import type { Capture, DrawnStep, Executor, ExecutorInfo, ExecutorInit, FrameRequest, PoseBatch, WorldChangeBatch } from '@pof-std/engine-render3d';

/** The reference's mark for a pixel it cannot shade: `CPU_UNSHADED` of `@pof-std/engine-exec-cpu`. */
const UNSHADED = [255, 0, 255] as const;

export interface SkinCompareFrame {
  step: string;
  label: string;
  frame: number;
  /** Pixels whose entity id differs. */
  idDiff: number;
  /** Pixels whose depth differs by more than the tolerance, and the largest difference anywhere. */
  depthOver: number;
  maxDepth: number;
  /** Pixels the reference colours whose colour differs by more than the tolerance, and the largest difference over them. */
  colourOver: number;
  maxColour: number;
  /** Pixels the reference colours (not `CPU_UNSHADED`): the ones the colour was compared at. */
  colourCompared: number;
  /** Pixels with a non-zero id on the executor and on the reference. */
  drawn: number;
  referenceDrawn: number;
  /** The first few differing pixels, for a reader. */
  examples: string[];
}

export interface BlendMargin { sample: string; depth: number; expected: number; error: number; tolerance: number }

export interface SkinCompareResult {
  frames: SkinCompareFrame[];
  /** The bend's blended quad at the step's samples, posed. */
  blend: BlendMargin[];
}

const json = (v: unknown): string => JSON.stringify(v);

function compare(step: string, label: string, f: FrameRequest, a: Capture, ref: Capture): SkinCompareFrame {
  const out: SkinCompareFrame = { step, label, frame: f.frame, idDiff: 0, depthOver: 0, maxDepth: 0, colourOver: 0, maxColour: 0, colourCompared: 0, drawn: 0, referenceDrawn: 0, examples: [] };
  const note = (s: string): void => {
    if (out.examples.length < 6) out.examples.push(s);
  };
  if (a.width !== ref.width || a.height !== ref.height) {
    out.idDiff = a.width * a.height;
    note(`sizes ${a.width}x${a.height} and ${ref.width}x${ref.height}`);
    return out;
  }
  for (let i = 0; i < a.entityIds.length; i++) {
    const x = i % a.width;
    const y = Math.floor(i / a.width);
    if (a.entityIds[i] !== 0) out.drawn++;
    if (ref.entityIds[i] !== 0) out.referenceDrawn++;
    if (a.entityIds[i] !== ref.entityIds[i]) {
      out.idDiff++;
      note(`(${x}, ${y}) id ${a.entityIds[i]}, reference ${ref.entityIds[i]}`);
    }
    const dz = Math.abs(a.depth[i] - ref.depth[i]);
    out.maxDepth = Math.max(out.maxDepth, dz);
    if (!(dz <= CONFORMANCE_DEPTH_TOLERANCE)) {
      out.depthOver++;
      note(`(${x}, ${y}) depth ${a.depth[i]}, reference ${ref.depth[i]}`);
    }
    const c = [ref.color[i * 4], ref.color[i * 4 + 1], ref.color[i * 4 + 2]];
    if (c[0] === UNSHADED[0] && c[1] === UNSHADED[1] && c[2] === UNSHADED[2]) continue;
    out.colourCompared++;
    const d = Math.max(...c.map((v, k) => Math.abs(a.color[i * 4 + k] - v)));
    out.maxColour = Math.max(out.maxColour, d);
    if (d > CONFORMANCE_COLOR_TOLERANCE) {
      out.colourOver++;
      note(`(${x}, ${y}) colour ${a.color[i * 4]},${a.color[i * 4 + 1]},${a.color[i * 4 + 2]}, reference ${c.join(',')}`);
    }
  }
  return out;
}

/** One executor's life for a step: a fresh init, the step's resources and world. */
async function setUp(ex: Executor, init: ExecutorInit, d: DrawnStep): Promise<ExecutorInfo> {
  ex.destroy();
  const r = await ex.init(init);
  if (!r.ok) throw new Error(`init answered ${json(r)}`);
  const res = await ex.applyResources(d.resources);
  if (!res.ok) throw new Error(`the step's resources answered ${json(res)}`);
  const w = ex.applyWorld(d.world);
  if (!w.ok) throw new Error(`the step's world answered ${json(w)}`);
  return r.info;
}

function pose(ex: Executor, b: PoseBatch, what: string): void {
  if (typeof ex.applyPoses !== 'function') throw new Error('the executor has no applyPoses');
  const r = ex.applyPoses(b);
  if (!r.ok) throw new Error(`${what} answered ${json(r)}`);
}

function world(ex: Executor, b: WorldChangeBatch, what: string): void {
  const r = ex.applyWorld(b);
  if (!r.ok) throw new Error(`${what} answered ${json(r)}`);
}

/** A step: what to set up, then its actions in order, each a capture of a frame or a change applied to both. */
type Action = { capture: FrameRequest; label: string } | { pose: PoseBatch; label: string } | { world: WorldChangeBatch; label: string };
interface Step { name: string; setUp: DrawnStep; actions: Action[] }

function steps(): Step[] {
  const s = buildSkinScene();
  const shot = (capture: FrameRequest, label: string): Action => ({ capture, label });
  return [
    {
      name: 'skin-identity', setUp: s.identity,
      actions: [
        ...s.identity.pairs.flatMap(([plain, skinned], k) => [shot(plain, `pair ${k}, the pms1 row, bind pose`), shot(skinned, `pair ${k}, the skin1 row, bind pose`)]),
        { pose: s.identity.pose, label: 'the identity palette' },
        ...s.identity.pairs.flatMap(([plain, skinned], k) => [shot(plain, `pair ${k}, the pms1 row`), shot(skinned, `pair ${k}, the skin1 row, identity palette`)]),
      ],
    },
    { name: 'skin-bend', setUp: s.bend, actions: [shot(s.bend.bind.frame, 'the bind pose'), { pose: s.bend.pose, label: 'the bend' }, shot(s.bend.bent.frame, 'bent')] },
    {
      name: 'skin-shared-mesh', setUp: s.sharedMesh,
      actions: [
        shot(s.sharedMesh.before.frame, 'both in the bind pose'), { pose: s.sharedMesh.pose, label: 'the left row\'s tilt' }, shot(s.sharedMesh.tilted.frame, 'the left row tilted'),
        { pose: s.sharedMesh.second, label: 'the right row\'s tilt' }, shot(s.sharedMesh.after.frame, 'both tilted'),
      ],
    },
    { name: 'skin-bounds', setUp: s.bounds, actions: [shot(s.bounds.rest.frame, 'the rest pose'), { pose: s.bounds.pose, label: 'the raised arm' }, shot(s.bounds.raised.frame, 'the raised arm')] },
    { name: 'skin-shadow', setUp: s.shadow, actions: [shot(s.shadow.bind.frame, 'the bind pose\'s shadow'), { pose: s.shadow.pose, label: 'the bend' }, shot(s.shadow.posed.frame, 'the posed shadow')] },
    {
      name: 'skin-pose-refusals', setUp: s.poseRefusals,
      actions: [
        { pose: s.poseRefusals.pose, label: 'the bend and the second bar' }, shot(s.poseRefusals.view.frame, 'bent'), { world: s.poseRefusals.destroy, label: 'the second bar destroyed' },
        { pose: s.poseRefusals.next, label: 'straightened' }, shot(s.poseRefusals.straight.frame, 'straightened'),
      ],
    },
  ];
}

/** Runs every step on `make()`'s executor and on the CPU reference (`reference()`), both destroyed at the end. */
export async function runSkinCompare(
  make: () => Promise<Executor>, init: () => ExecutorInit, reference: () => Promise<Executor>, referenceInit: () => ExecutorInit,
): Promise<{ result: SkinCompareResult; info?: ExecutorInfo }> {
  const ex = await make();
  const ref = await reference();
  const frames: SkinCompareFrame[] = [];
  let info: ExecutorInfo | undefined;
  try {
    for (const step of steps()) {
      info = await setUp(ex, init(), step.setUp);
      await setUp(ref, referenceInit(), step.setUp);
      for (const a of step.actions) {
        if ('pose' in a) {
          pose(ex, a.pose, a.label);
          pose(ref, a.pose, a.label);
        } else if ('world' in a) {
          world(ex, a.world, a.label);
          world(ref, a.world, a.label);
        } else {
          frames.push(compare(step.name, a.label, a.capture, await ex.capture(a.capture), await ref.capture(a.capture)));
        }
      }
    }
    // The bend's blended quad, posed, at the step's own samples: the depth this executor drew against the hand-worked one.
    const s = buildSkinScene().bend;
    await setUp(ex, init(), s);
    pose(ex, s.pose, 'the bend');
    const c = await ex.capture(s.bent.frame);
    const blend = s.bent.samples.filter((p) => p.name.startsWith('the blended quad') && p.depth !== undefined).map((p): BlendMargin => {
      const depth = c.depth[p.y * c.width + p.x];
      return { sample: p.name, depth, expected: p.depth!, error: Math.abs(depth - p.depth!), tolerance: CONFORMANCE_DEPTH_TOLERANCE };
    });
    return { result: { frames, blend }, ...(info ? { info } : {}) };
  } finally {
    ex.destroy();
    ref.destroy();
  }
}

/** Why the comparison fails, or an empty list: every frame's ids the same, its depth and colour within the tolerances. */
export function skinCompareProblems(r: SkinCompareResult): string[] {
  return r.frames
    .filter((f) => f.idDiff > 0 || f.depthOver > 0 || f.colourOver > 0)
    .map((f) => `${f.step} ${f.label} (frame ${f.frame}): ${f.idDiff} ids, ${f.depthOver} depths, ${f.colourOver} colours differ; ${f.examples.join('; ')}`);
}
