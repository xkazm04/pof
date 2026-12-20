/**
 * `frameViolation`: the rules a frame must meet before an executor draws it, the same in every executor (and in the
 * kernel, which mirrors them). One function, so no executor re-implements the viewport rule or the look check, and no
 * executor draws a frame it cannot honour with a default of its own.
 */
import { LOOKS, LOOK_IDS, lookHash } from '@pof-std/engine-materials';
import { isFiniteF32 } from './checks.ts';
import { DEBUG_KINDS } from './frame.ts';
import type { FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { TEXTURE_ROLES } from './resources.ts';

/** An executor's own limit for `frameViolation`: the largest viewport side, and shadow map side, its device takes. */
export interface FrameLimits { maxTextureSize: number }

/** How far a sun direction's length may be from 1. */
export const SUN_DIRECTION_TOLERANCE = 1e-3;

const VEC3_FIELDS = ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground'] as const;
const SCALAR_FIELDS = ['fogDensity', 'fogHeightFalloff', 'exposure'] as const;
const hex = (n: number): string => `0x${(n >>> 0).toString(16).padStart(8, '0')}`;
const isObject = (v: unknown): boolean => typeof v === 'object' && v !== null;
const sized = (v: unknown, n: number): boolean => isObject(v) && (v as { length?: unknown }).length === n;
const allFinite = (v: ArrayLike<number>): boolean => {
  for (let i = 0; i < v.length; i++) if (!isFiniteF32(v[i])) return false;
  return true;
};

/**
 * The hash this build computes for each look it has. A frame must name one of these ids with exactly its hash.
 * Computed on the first frame and not when the module loads, so a bundle that never judges a frame keeps none of it.
 */
let ownHashes: ReadonlyMap<string, number> | undefined;
const hashOfOwn = (id: string): number | undefined => (ownHashes ??= new Map(LOOK_IDS.map((look) => [look, lookHash(LOOKS[look])]))).get(id);

function lightingViolation(l: FrameLighting): string | undefined {
  const own = hashOfOwn(l.look);
  if (own === undefined) {
    return `look '${String(l.look)}' is not a look this executor was built with (it has ${LOOK_IDS.join(', ')}): the frame names hash ${hex(l.lookHash)} and this executor has none for that id`;
  }
  if (l.lookHash !== own) return `look '${l.look}' is not the definition this executor was built with: the frame names hash ${hex(l.lookHash)}, this executor has ${hex(own)}`;
  for (const k of VEC3_FIELDS) if (!allFinite(l[k])) return `lighting.${k} must be three finite numbers`;
  for (const k of SCALAR_FIELDS) if (!isFiniteF32(l[k])) return `lighting.${k} must be finite`;
  const length = Math.hypot(l.sunDirection[0], l.sunDirection[1], l.sunDirection[2]);
  if (!(Math.abs(length - 1) <= SUN_DIRECTION_TOLERANCE)) return `lighting.sunDirection must be a unit vector (its length within ${SUN_DIRECTION_TOLERANCE} of 1): its length is ${length}`;
  return undefined;
}

function shadowViolation(s: FrameShadow, limits: FrameLimits): string | undefined {
  if (!allFinite(s.viewProjection)) return 'shadow.viewProjection must be 16 finite numbers';
  if (!(Number.isInteger(s.mapSize) && s.mapSize >= 1 && s.mapSize <= limits.maxTextureSize)) return `shadow.mapSize must be an integer in 1..${limits.maxTextureSize}`;
  for (const k of ['texelWorld', 'depthBias', 'normalBias', 'fadeStart'] as const) if (!isFiniteF32(s[k])) return `shadow.${k} must be finite`;
  if (!(s.texelWorld > 0)) return 'shadow.texelWorld must be above 0';
  if (!(s.depthBias >= 0)) return 'shadow.depthBias must be at least 0';
  if (!(s.normalBias >= 0)) return 'shadow.normalBias must be at least 0';
  if (!(s.fadeStart >= 0 && s.fadeStart < 1)) return 'shadow.fadeStart must be at least 0 and below 1';
  if (s.draw.handles.length !== s.draw.lods.length || s.draw.handles.length !== s.draw.parts.length) return 'shadow caster list handles, lods and parts disagree';
  return undefined;
}

/** The shape a frame must have before its values can be judged; the reason it is malformed, or undefined. */
function malformed(f: FrameRequest): string | undefined {
  if (!isObject(f)) return 'not a frame object';
  if (!isObject(f.viewport)) return 'viewport must be an object with width and height';
  if (!sized(f.view, 16) || !sized(f.projection, 16)) return 'view and projection must have 16 entries';
  if (f.draw !== undefined && !(isObject(f.draw) && isObject(f.draw.handles) && isObject(f.draw.lods))) return 'draw must have handles and lods';
  if (f.debugOutput !== undefined && !isObject(f.debugOutput)) return 'debugOutput must be an object';
  const l = f.lighting;
  if (l !== undefined) {
    if (!isObject(l)) return 'lighting must be an object';
    for (const k of VEC3_FIELDS) if (!sized(l[k], 3)) return `lighting.${k} must be three numbers`;
  }
  const s = f.shadow;
  if (s !== undefined) {
    if (!isObject(s)) return 'shadow must be an object';
    if (!sized(s.viewProjection, 16)) return 'shadow.viewProjection must have 16 entries';
    if (!(isObject(s.draw) && isObject(s.draw.handles) && isObject(s.draw.lods) && isObject(s.draw.parts))) return 'shadow.draw must have handles, lods and parts';
  }
  return undefined;
}

function violation(f: FrameRequest, limits: FrameLimits): string | undefined {
  const shape = malformed(f);
  if (shape !== undefined) return `malformed: ${shape}`;
  const { width, height } = f.viewport;
  const side = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= limits.maxTextureSize;
  if (!side(width) || !side(height)) return `viewport ${width}x${height} is outside 1..${limits.maxTextureSize}`;
  if (!isFiniteF32(f.alpha)) return 'alpha must be finite';
  if (!allFinite(f.view)) return 'view must be 16 finite numbers';
  if (!allFinite(f.projection)) return 'projection must be 16 finite numbers';
  if (f.draw && f.draw.handles.length !== f.draw.lods.length) return 'draw list handles and lods disagree';
  const d = f.debugOutput;
  if (d !== undefined) {
    if (!DEBUG_KINDS.includes(d.kind)) return `debugOutput.kind must be one of ${DEBUG_KINDS.join(', ')}`;
    if (d.kind === 'role' && !TEXTURE_ROLES.includes(d.role)) return `debugOutput.role must be one of ${TEXTURE_ROLES.join(', ')}`;
    if (d.kind === 'radiance' && !(isFiniteF32(d.max) && d.max > 0)) return 'debugOutput.max must be a finite number above 0';
    if (d.kind !== 'role' && f.lighting === undefined) return `debugOutput '${d.kind}' needs lighting: it is an output of the lit path`;
  }
  if (f.shadow !== undefined && f.lighting === undefined) return 'shadow needs lighting: the frame has a shadow block and no lighting block';
  if (f.lighting !== undefined) {
    const broken = lightingViolation(f.lighting);
    if (broken !== undefined) return broken;
  }
  return f.shadow === undefined ? undefined : shadowViolation(f.shadow, limits);
}

/**
 * Why an executor must not draw `f`, or undefined when it may. The rules, in the order they are checked (the first
 * broken one is the answer):
 *  1. Viewport: each side an integer in 1..`limits.maxTextureSize` (`viewport <w>x<h> is outside 1..<max>`).
 *  2. Numbers: `alpha`, every entry of `view` and of `projection` finite as float32.
 *  3. The locked list: `handles` and `lods` of one length.
 *  4. The debug output: a known kind; a known role; a `radiance` range that is finite and above 0; and `lighting` for
 *     every output but a stored role.
 *  5. A shadow block needs a lighting block.
 *  6. Lighting: `look` an id this build has, and `lookHash` exactly the hash this build computes for it (the message
 *     names the id and both hashes: the frame's and this build's, or says this build has none for the id); every number
 *     finite as float32; `sunDirection` a unit vector, its length within 0.001 of 1.
 *  7. Shadow: the projection finite; `mapSize` an integer in 1..`limits.maxTextureSize`; `texelWorld` above 0;
 *     `depthBias` and `normalBias` at least 0; `fadeStart` at least 0 and below 1; the caster list's three arrays of
 *     one length.
 * A frame that is not shaped as its type says (a JavaScript caller can pass anything) answers `malformed: <why>`; this
 * function never throws.
 *
 * What an executor does with the answer: `render` answers `{ drawn: false }` with it as `lastRenderError`, `capture`
 * rejects with a message that contains it, and nothing is drawn, clamped or replaced by a default.
 */
export function frameViolation(f: FrameRequest, limits: FrameLimits): string | undefined {
  try {
    return violation(f, limits);
  } catch (e) {
    // A field of the wrong shape that the shape check did not foresee: the rules read it and it threw.
    return `malformed: ${e instanceof Error ? e.message : String(e)}`;
  }
}
