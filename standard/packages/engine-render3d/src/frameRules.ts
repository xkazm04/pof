/**
 * `frameViolation`: the rules a frame must meet before an executor draws it, the same in every executor (and in the
 * kernel, which mirrors them). One function, so no executor re-implements the viewport rule or the look check, and no
 * executor draws a frame it cannot honour with a default of its own.
 */
import { LOOKS, LOOK_IDS, lookHash, SHADING_RULES_REVISION } from '@pof-std/engine-materials';
import { FRAME_RULES, isFiniteF32, isU32, unitInterval } from './checks.ts';
import { DEBUG_KINDS } from './frame.ts';
import type { FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { TEXTURE_ROLES } from './resources.ts';

/** An executor's own limit for `frameViolation`: the largest viewport side, and shadow map side, its device takes. */
export interface FrameLimits { maxTextureSize: number }

/** How far a sun direction's length may be from 1. */
export const SUN_DIRECTION_TOLERANCE = 1e-3;
/** How far the bottom row of a shadow projection may be from 0, 0, 0, 1. */
export const AFFINE_TOLERANCE = 1e-6;
/** How far `texelWorld` may be from the projection's width over the map size, as a share of it. */
export const TEXEL_WORLD_TOLERANCE = 0.01;
/** How far a shadow projection's height may be from its width, as a share of the width: the map is square. */
export const SHADOW_SQUARE_TOLERANCE = 0.01;

const VEC3_FIELDS = ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground'] as const;
const SCALAR_FIELDS = ['fogDensity', 'fogHeightFalloff', 'exposure'] as const;
const SHADOW_FLOATS = ['texelWorld', 'depthBias', 'normalBias', 'fadeStart'] as const;
const hex = (n: number): string => `0x${(n >>> 0).toString(16).padStart(8, '0')}`;
const isObject = (v: unknown): boolean => typeof v === 'object' && v !== null;
const sized = (v: unknown, n: number): boolean => isObject(v) && (v as { length?: unknown }).length === n;
const allFinite = (v: ArrayLike<number>): boolean => {
  for (let i = 0; i < v.length; i++) if (!isFiniteF32(v[i])) return false;
  return true;
};
/** A number as the boundary carries it: every bound below is compared on this, so a kernel reading float32 answers the same. */
const f32 = Math.fround;

/**
 * The hash this build computes for each look it has. A frame must name one of these ids with exactly its hash.
 * Computed on the first frame and not when the module loads, so a bundle that never judges a frame keeps none of it.
 */
let ownHashes: ReadonlyMap<string, number> | undefined;
const hashOfOwn = (id: string): number | undefined => (ownHashes ??= new Map(LOOK_IDS.map((look) => [look, lookHash(LOOKS[look])]))).get(id);

/**
 * The earlier shading rules revision under which look `id`'s parameters hash to `hash`, if any: a frame built by a spine
 * whose arithmetic is older than this executor's is then refused with that revision named, not only a hash.
 */
function earlierRules(id: (typeof LOOK_IDS)[number], hash: number): number | undefined {
  for (let r = 1; r < SHADING_RULES_REVISION; r++) if (lookHash(LOOKS[id], r) === hash) return r;
  return undefined;
}

/** The world width a shadow projection spans: clip x runs -1..1 over `2 / |row 0|` metres. Infinity when the row has no length. */
export function shadowWidth(viewProjection: ArrayLike<number>): number {
  return 2 / Math.hypot(f32(viewProjection[0]), f32(viewProjection[4]), f32(viewProjection[8]));
}

/** The world height a shadow projection spans: clip y runs -1..1 over `2 / |row 1|` metres. Infinity when the row has no length. */
export function shadowHeight(viewProjection: ArrayLike<number>): number {
  return 2 / Math.hypot(f32(viewProjection[1]), f32(viewProjection[5]), f32(viewProjection[9]));
}

function lightingViolation(l: FrameLighting): string | undefined {
  const own = hashOfOwn(l.look);
  if (own === undefined) {
    return `look '${String(l.look)}' is not a look this executor was built with (it has ${LOOK_IDS.join(', ')}): the frame names hash ${hex(l.lookHash)} and this executor has none for that id`;
  }
  if (l.lookHash !== own) {
    const rules = earlierRules(l.look, l.lookHash);
    const why = rules === undefined ? '' : `, which is this look under shading rules revision ${rules}`;
    return `look '${l.look}' is not the definition this executor was built with: the frame names hash ${hex(l.lookHash)}${why}, this executor has ${hex(own)} under shading rules revision ${SHADING_RULES_REVISION}`;
  }
  for (const k of VEC3_FIELDS) if (!allFinite(l[k])) return `lighting.${k} must be three finite numbers`;
  for (const k of SCALAR_FIELDS) if (!isFiniteF32(l[k])) return `lighting.${k} must be finite`;
  const length = Math.hypot(f32(l.sunDirection[0]), f32(l.sunDirection[1]), f32(l.sunDirection[2]));
  if (!(Math.abs(length - 1) <= SUN_DIRECTION_TOLERANCE)) return `lighting.sunDirection must be a unit vector (its length within ${SUN_DIRECTION_TOLERANCE} of 1): its length is ${length}`;
  return undefined;
}

function shadowViolation(s: FrameShadow, limits: FrameLimits): string | undefined {
  const m = s.viewProjection;
  if (!allFinite(m)) return 'shadow.viewProjection must be 16 finite numbers';
  if (Math.abs(f32(m[3])) > AFFINE_TOLERANCE || Math.abs(f32(m[7])) > AFFINE_TOLERANCE || Math.abs(f32(m[11])) > AFFINE_TOLERANCE || Math.abs(f32(m[15]) - 1) > AFFINE_TOLERANCE) {
    return 'shadow.viewProjection must be affine: its bottom row must be 0, 0, 0, 1 within 0.000001';
  }
  if (!(Number.isInteger(s.mapSize) && s.mapSize >= 1 && s.mapSize <= limits.maxTextureSize)) return `shadow.mapSize must be an integer in 1..${limits.maxTextureSize}`;
  for (const k of SHADOW_FLOATS) if (!isFiniteF32(s[k])) return `shadow.${k} must be finite`;
  if (!(f32(s.texelWorld) > 0)) return 'shadow.texelWorld must be above 0';
  if (!(f32(s.depthBias) >= 0)) return 'shadow.depthBias must be at least 0';
  if (!(f32(s.normalBias) >= 0)) return 'shadow.normalBias must be at least 0';
  if (!(f32(s.fadeStart) >= 0 && f32(s.fadeStart) < 1)) return 'shadow.fadeStart must be at least 0 and below 1';
  // A row of zero spans an infinite width: any texel size would pass the 1 % rule below, and the map's texels would have no size.
  const width = shadowWidth(m);
  if (!isFiniteF32(width)) return 'shadow.viewProjection must span a finite width above 0: its x row has no length';
  const height = shadowHeight(m);
  if (!(Math.abs(height - width) <= SHADOW_SQUARE_TOLERANCE * width)) return `shadow.viewProjection must be square: its height is ${height}, not its width ${width} within 1 %`;
  const texel = width / s.mapSize;
  if (!(Math.abs(f32(s.texelWorld) - texel) <= TEXEL_WORLD_TOLERANCE * texel)) return `shadow.texelWorld must be the projection's width over mapSize within 1 %: that is ${texel}, not ${s.texelWorld}`;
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
  if (!isU32(f.frame)) return FRAME_RULES.frame;
  if (!isU32(f.tick)) return FRAME_RULES.tick;
  if (!unitInterval(f.alpha)) return FRAME_RULES.alpha;
  if (!allFinite(f.view)) return 'view must be 16 finite numbers';
  if (!allFinite(f.projection)) return 'projection must be 16 finite numbers';
  if (f.draw && f.draw.handles.length !== f.draw.lods.length) return 'draw list handles and lods disagree';
  const d = f.debugOutput;
  if (d !== undefined) {
    if (!DEBUG_KINDS.includes(d.kind)) return `debugOutput.kind must be one of ${DEBUG_KINDS.join(', ')}`;
    if (d.kind === 'role' && !TEXTURE_ROLES.includes(d.role)) return `debugOutput.role must be one of ${TEXTURE_ROLES.join(', ')}`;
    if (d.kind === 'radiance' && !(isFiniteF32(d.max) && f32(d.max) > 0)) return 'debugOutput.max must be a finite number above 0';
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
 * Why an executor must not draw `f`, or undefined when it may. Every number is judged as float32, the width the
 * boundary carries (`Math.fround`), so a decoder of the binary form answers the same at a bound. The rules, in the
 * order they are checked (the first broken one is the answer, so a mirror written from this list gives the same
 * message for a frame that breaks several):
 *  1. Viewport: each side an integer in 1..`limits.maxTextureSize` (`viewport <w>x<h> is outside 1..<max>`).
 *  2. `frame`, then `tick`: an integer in 0..4294967295. Then `alpha`: finite and in 0..1 inclusive.
 *  3. Every entry of `view`, then of `projection`: finite.
 *  4. The locked list: `handles` and `lods` of one length.
 *  5. The debug output: a known kind; a known role; a `radiance` range that is finite and above 0; then `lighting`
 *     present for every output but a stored role.
 *  6. A shadow block needs a lighting block.
 *  7. Lighting: `look` an id this build has; `lookHash` exactly the hash this build computes for it under its shading
 *     rules revision (the message names the id and both hashes: the frame's and this build's with this build's
 *     revision, and the earlier revision the frame's hash belongs to when it is this look's under one; or says this
 *     build has none for the id); then
 *     `sunDirection`, `sunRadiance`, `skyZenith`, `skyHorizon`, `ground` each three finite numbers, in that order; then
 *     `fogDensity`, `fogHeightFalloff`, `exposure` each finite, in that order; then `sunDirection` a unit vector, its
 *     length within 0.001 of 1.
 *  8. Shadow: the projection's 16 entries finite; the projection affine (its bottom row 0, 0, 0, 1 within 0.000001);
 *     `mapSize` an integer in 1..`limits.maxTextureSize`; `texelWorld`, `depthBias`, `normalBias`, `fadeStart` each
 *     finite, in that order, all four before any bound; then `texelWorld` above 0; `depthBias` at least 0; `normalBias`
 *     at least 0; `fadeStart` at least 0 and below 1; the projection's width (`shadowWidth`) finite as float32, which
 *     a projection whose x row has no length is not; its height (`shadowHeight`) equal to its width within 1 % (the
 *     map is square, so one texel size holds along both axes); `texelWorld` equal to the width over `mapSize` within
 *     1 %; the caster list's three arrays of one length.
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
