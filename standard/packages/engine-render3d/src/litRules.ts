/**
 * How a fragment's colour comes from the boundary's data in version 3, as plain functions. `@pof-std/engine-materials`
 * is the arithmetic of the two looks; this file states what goes into it: which texel, factor, vertex and row value
 * becomes which shading input, where sun visibility comes from, what coverage cuts, and how each debug output is
 * encoded. Every executor's shaders implement these rules, the conformance scene computes every expected colour with
 * them, and the CPU reference calls them for its fixtures. No graphics API and no sampling here: the caller says what
 * each texture sampled as.
 */
import { LOOKS, shadeLit, skyColor, toByte, toDisplay, waterBodyLight, waterColor } from '@pof-std/engine-materials';
import type { LightInputs, LookDefinition, ShadeResult, SurfaceInputs, Vec3 } from '@pof-std/engine-materials';
import { materialTime } from './frame.ts';
import type { FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { invert, multiply64 } from './mat4.ts';
import type { MaterialCommand } from './resources.ts';
import { linearToSrgb, srgbToLinear } from './shading.ts';

/** World up: the normal of a fragment that has neither a vertex normal nor a normal texture. */
const UP: Vec3 = [0, 1, 0];
const BLACK: Vec3 = [0, 0, 0];
const unit = (v: Vec3, fallback: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : fallback;
};
const saturate = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * What each texture role sampled as at the fragment: the stored bytes (r, g, b, a), with the material's wrap and uv,
 * trilinear. Omitted where the material names no texture in the role. The two `Coarse` entries are the same textures
 * sampled with a bias added to the level of detail: `baseColorCoarse` the look's `colourMipBias`, `normalCoarse` its
 * `normalMipBias` (a look without that parameter adds 0); omitted, they equal the fine sample, which is true of any
 * texture whose levels hold one colour.
 */
export interface FragmentTexels {
  baseColor?: readonly number[];
  baseColorCoarse?: readonly number[];
  normal?: readonly number[];
  normalCoarse?: readonly number[];
  orm?: readonly number[];
  emissive?: readonly number[];
  light?: readonly number[];
}

/** The part of a material the colour rules read. */
export type FragmentMaterial = Pick<MaterialCommand, 'baseColor' | 'vertexColor' | 'normalSpace' | 'coverage' | 'alphaCutoff' | 'family'>;

/** Everything a fragment's colour depends on, beside the frame. */
export interface FragmentInputs {
  material: FragmentMaterial;
  texels: FragmentTexels;
  /** The interpolated color0 as linear multipliers 0..1 (r, g, b); read only when the material's `vertexColor` is `tint`. Omitted: white. */
  color0?: readonly number[];
  /** The row's tint bytes (r, g, b, a). */
  tint: readonly number[];
  /** The row's light sample bytes (sun, sky). */
  light: readonly number[];
  /** The fragment's world position. */
  position: Vec3;
  /**
   * The interpolated vertex normal in world space, a unit vector: `normalize(mat3(model) x n)` of the stored normal,
   * the row's rotation applied. Omitted on a layout that has none (`terrain`).
   */
  vertexNormal?: Vec3;
  /** The interpolated vertex tangent in world space (a unit vector, turned like the normal) and the bitangent's sign; needed by a tangent-space normal texture. */
  tangent?: { direction: Vec3; sign: number };
  /**
   * With a shadow block: the map's stored depth at texel (tx, ty), column 0 at the projection's left and row 0 at its
   * top, each in 0..mapSize-1; 1 where nothing was drawn. `shadowReceive` reads it.
   */
  shadowMap?: (tx: number, ty: number) => number;
}

/** A fragment's alpha: `texel.a x factor.a x tint.a`, each a byte over 255; no texture counts as 255. */
export function fragmentAlpha(texelAlpha: number | undefined, m: FragmentMaterial, tint: readonly number[]): number {
  return ((texelAlpha ?? 255) / 255) * (m.baseColor[3] / 255) * (tint[3] / 255);
}

/**
 * The base colour and the alpha of a fragment. Colour, linear RGB:
 * `texel x factor x color0 x tint`, with the base-colour texel, the material's `baseColor` factor and the row's tint each
 * decoded from sRGB bytes, and color0 a linear multiplier used only when `vertexColor` is `tint`. No texture counts as
 * white. Alpha: `fragmentAlpha` (the vertex colour's alpha is not an alpha: water carries its depth there).
 */
export function baseColorOf(texel: readonly number[] | undefined, m: FragmentMaterial, color0: readonly number[] | undefined, tint: readonly number[]): { rgb: Vec3; alpha: number } {
  const channel = (i: number): number =>
    (texel === undefined ? 1 : srgbToLinear(texel[i])) * srgbToLinear(m.baseColor[i]) * (m.vertexColor === 'tint' && color0 !== undefined ? color0[i] : 1) * srgbToLinear(tint[i]);
  return { rgb: [channel(0), channel(1), channel(2)], alpha: fragmentAlpha(texel?.[3], m, tint) };
}

/**
 * Coverage: an `opaque` material covers every fragment, whatever its alpha is. A `masked` one covers a fragment whose
 * alpha is at least `alphaCutoff` and cuts the rest, in the colour pass, the id and depth targets and the shadow pass
 * alike, so the passes agree on what is there.
 */
export function covered(m: FragmentMaterial, alpha: number): boolean {
  return m.coverage !== 'masked' || alpha >= (m.alphaCutoff as number);
}

/**
 * Occlusion, roughness and metallic from the ORM texel (linear: r occlusion, g roughness, b metallic, each a byte over
 * 255); without an ORM texture occlusion 1, roughness 1, metallic 0. The occlusion is then multiplied by the row's sky
 * sample over 255: how open the sky is at the row.
 */
export function ormOf(texel: readonly number[] | undefined, sky: number): { occlusion: number; roughness: number; metallic: number } {
  const open = sky / 255;
  return texel === undefined ? { occlusion: open, roughness: 1, metallic: 0 } : { occlusion: (texel[0] / 255) * open, roughness: texel[1] / 255, metallic: texel[2] / 255 };
}

/** The emitted radiance: the emissive texel decoded from sRGB bytes, as it is (no intensity); black without the texture. */
export function emissiveOf(texel: readonly number[] | undefined): Vec3 {
  return texel === undefined ? BLACK : [srgbToLinear(texel[0]), srgbToLinear(texel[1]), srgbToLinear(texel[2])];
}

/**
 * The shading normal in world space, a unit vector. A normal texel is `v = bytes / 255 * 2 - 1`.
 *  - No normal texture, or `normalSpace: 'none'`: the vertex normal, or world up on a layout without one.
 *  - `world`: `normalize(v)`, as it is (the row's rotation does not apply).
 *  - `tangent`: `normalize(T v.x + B v.y + N v.z)` with N the vertex normal, T the vertex tangent and
 *    `B = cross(N, T) x sign`; without a tangent, N.
 * A texel with no length gives the vertex normal (or up).
 */
export function shadingNormal(m: FragmentMaterial, texel: readonly number[] | undefined, vertexNormal: Vec3 | undefined, tangent: FragmentInputs['tangent']): Vec3 {
  const n = vertexNormal ?? UP;
  if (texel === undefined || m.normalSpace === 'none') return n;
  const v: Vec3 = [(texel[0] / 255) * 2 - 1, (texel[1] / 255) * 2 - 1, (texel[2] / 255) * 2 - 1];
  if (m.normalSpace === 'world') return unit(v, n);
  if (tangent === undefined) return n;
  const t = tangent.direction;
  const b: Vec3 = [(n[1] * t[2] - n[2] * t[1]) * tangent.sign, (n[2] * t[0] - n[0] * t[2]) * tangent.sign, (n[0] * t[1] - n[1] * t[0]) * tangent.sign];
  return unit([t[0] * v[0] + b[0] * v[1] + n[0] * v[2], t[1] * v[0] + b[1] * v[1] + n[1] * v[2], t[2] * v[0] + b[2] * v[1] + n[2] * v[2]], n);
}

/** How far the baked value has replaced the shadow map: `clamp((edge - fadeStart) / (1 - fadeStart), 0, 1)`, `edge` being `max(|x|, |y|)` of the shadow clip position. */
export function shadowFade(edge: number, fadeStart: number): number {
  return saturate((edge - fadeStart) / (1 - fadeStart));
}

/**
 * Direct sun visibility at a fragment, 0 to 1.
 *  - The baked values. A material with a light texture (terrain) has two: r, visibility from the terrain alone, and g,
 *    from the terrain and the static occluders that stay drawn at distance. A material without one has the row's sun
 *    sample for both.
 *  - Without a shadow block: the far baked value (g, or the row's sample).
 *  - With one: near the camera the map decides, `min(r, map)` under a light texture (the bake keeps the terrain's own
 *    long shadows, the map adds the objects') and the map alone without one; `mix(that, far baked value,
 *    shadowFade(edge, fadeStart))`, so beyond the map's edge it is the far baked value.
 */
export function sunVisibilityOf(lightTexel: readonly number[] | undefined, sun: number, shadow?: { visibility: number; edge: number; fadeStart: number }): number {
  const far = (lightTexel === undefined ? sun : lightTexel[1]) / 255;
  if (shadow === undefined) return far;
  const near = lightTexel === undefined ? shadow.visibility : Math.min(lightTexel[0] / 255, shadow.visibility);
  const fade = shadowFade(shadow.edge, shadow.fadeStart);
  return near * (1 - fade) + far * fade;
}

/** Depth units of a shadow projection per metre along the light: the length of its depth row. An affine projection has one such scale. */
export function shadowDepthScale(viewProjection: ArrayLike<number>): number {
  return Math.hypot(viewProjection[2], viewProjection[6], viewProjection[10]);
}

/**
 * The map's answer at one texel, before the filter: lit unless the receiver's shadow depth, less the bias in depth
 * units, is GREATER than the stored depth. At equality it is lit.
 */
export function shadowTexelLit(receiverDepth: number, biasDepth: number, storedDepth: number): boolean {
  return !(receiverDepth - biasDepth > storedDepth);
}

/**
 * The shadow filter's weights along one axis, for the receiver's place in its texel `f = fract(texel coordinate) - 0.5`
 * (-0.5 at the texel's low edge, 0 at its centre): the quadratic B-spline
 *   left = 0.5 (0.5 - f)^2,   centre = 0.75 - f^2,   right = 0.5 (0.5 + f)^2,
 * for the texel below, the receiver's own and the one above. They sum to 1, and they meet continuously at a texel
 * border (the end of one texel weighs its centre and the next as the start of the next weighs them), so a shadow's edge
 * moves smoothly as a receiver crosses texels instead of stepping (ledger R48; the whole-texel average it replaces made
 * near-camera shadow edges three grey stair steps).
 */
export function shadowFilterWeights(f: number): [number, number, number] {
  return [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)];
}

/**
 * What the shadow map answers at a receiver: the answer of the receiver's own texel before the filter (`texel`: 0
 * shadowed, 1 lit, kept for diagnostics), its visibility after the 3 by 3 filter (0 shadowed .. 1 lit) and where the receiver sits in the map
 * (`edge`, the fade weight's input: `shadowFade(edge, fadeStart)`). `stored(tx, ty)` reads the map's depth at a texel, column 0 at the projection's left (clip
 * x = -1) and row 0 at its top (clip y = +1); the map is cleared to 1 and holds the nearest caster's depth.
 *
 *   own    = viewProjection x position                      (the projection is affine: no divide)
 *   edge   = max(|own.x|, |own.y|)                          (the receiver's own position, before any offset)
 *   moved  = position + geometricNormal x normalBias        (metres)
 *   c      = viewProjection x moved;  depth = c.z
 *   depth outside 0..1: texel 1, visibility 1               (beyond the light's planes nothing is shadowed by nothing)
 *   u      = (c.x x 0.5 + 0.5) x mapSize,  v = (0.5 - c.y x 0.5) x mapSize      (continuous texel coordinates)
 *   tx     = floor(u),  ty = floor(v);   fx = u - tx - 0.5,  fy = v - ty - 0.5
 *   bias   = depthBias x shadowDepthScale(viewProjection)   (metres to depth units)
 *   lit(x, y) = `shadowTexelLit(depth, bias, stored(x, y))` as 1 or 0; a texel outside the map counts as cleared, so 1
 *   texel  = lit(tx, ty)
 *   visibility = sum over i, j in -1..1 of  shadowFilterWeights(fx)[i + 1] x shadowFilterWeights(fy)[j + 1] x lit(tx + i, ty + j)
 *
 * `texelWorld` is the size of one of those texels in metres (the frame rules hold it to the projection's width over
 * `mapSize`), so the filter spans three texels of that size and `normalBias` is chosen against it. The nine comparisons
 * are explicit (a hardware comparison sampler filters as the implementation likes; WebGPU leaves it open).
 */
export function shadowReceive(
  s: FrameShadow, position: Vec3, geometricNormal: Vec3, stored: (tx: number, ty: number) => number,
): { texel: number; visibility: number; edge: number } {
  const m = s.viewProjection;
  const clip = (p: Vec3): [number, number, number] => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
  const own = clip(position);
  const edge = Math.max(Math.abs(own[0]), Math.abs(own[1]));
  const c = clip([position[0] + geometricNormal[0] * s.normalBias, position[1] + geometricNormal[1] * s.normalBias, position[2] + geometricNormal[2] * s.normalBias]);
  const depth = c[2];
  if (!(depth >= 0 && depth <= 1)) return { texel: 1, visibility: 1, edge };
  const u = (c[0] * 0.5 + 0.5) * s.mapSize;
  const v = (0.5 - c[1] * 0.5) * s.mapSize;
  const tx = Math.floor(u);
  const ty = Math.floor(v);
  const wx = shadowFilterWeights(u - tx - 0.5);
  const wy = shadowFilterWeights(v - ty - 0.5);
  const bias = s.depthBias * shadowDepthScale(m);
  const litAt = (x: number, y: number): boolean => !(x >= 0 && y >= 0 && x < s.mapSize && y < s.mapSize) || shadowTexelLit(depth, bias, stored(x, y));
  let visibility = 0;
  let texel = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!litAt(tx + dx, ty + dy)) continue;
      visibility += wx[dx + 1] * wy[dy + 1];
      if (dx === 0 && dy === 0) texel = 1;
    }
  }
  return { texel, visibility, edge };
}

/* ------------------------------------------------------------------------------------------------ the water path */

/**
 * The water's depth range: a vertex colour alpha of 1 (255) is this many metres of water over the bed. It restates
 * `WATER_DEPTH_RANGE_METRES` of `@pof-std/contracts`, which this package imports as types only (the decode worker and
 * every executor load the boundary); a test holds the two equal.
 */
export const WATER_DEPTH_RANGE = 4;
/** Sample A's scroll: whole tiles per material-time period (60 s), along u and v. */
export const WATER_SCROLL_A: readonly [number, number] = [1, 1];
/** Sample B's scroll: whole tiles per material-time period (60 s), along u and v. */
export const WATER_SCROLL_B: readonly [number, number] = [-1, 2];
/**
 * Sample B's uv transform, row by row: `b = (T[0] u + T[1] v, T[2] u + T[3] v)`, here `(1.75u - 0.75v, 0.75u + 1.75v)`:
 * a turn of about 23 degrees and a scale of about 1.9, so the two samples' tiles never line up and the 8 m tile does
 * not show as a grid across the river (ledger R48). Each entry is a multiple of 1/4, which `waterTransformKeepsCellBorders`
 * holds it to: each cell's water mesh has uvs of its own (the world position's phase on the tile), so at a cell border
 * uv jumps by `WATER_CELL_TILES` whole tiles, and B must jump by whole tiles too, or the waves show a seam there.
 */
export const WATER_TRANSFORM_B: readonly [number, number, number, number] = [1.75, -0.75, 0.75, 1.75];
/** Water tiles across a streaming cell: a 32 m cell over the cooked water's 8 m tile. A uv jump at a cell border is a multiple of this. */
export const WATER_CELL_TILES = 4;

/**
 * Whether the uv transform `t` (as `WATER_TRANSFORM_B`) maps a jump of `cellTiles` whole tiles along u, and one along v,
 * to whole tiles: `t[0] k, t[1] k, t[2] k, t[3] k` all integers for `k = cellTiles` (within 1e-9). Any jump at a cell border is
 * a sum of those two, so when this holds the waves meet across every border.
 */
export function waterTransformKeepsCellBorders(t: readonly number[], cellTiles: number): boolean {
  return t.every((x) => Math.abs(x * cellTiles - Math.round(x * cellTiles)) < 1e-9);
}
/** Seconds of material time per period (`MATERIAL_TIME_PERIOD_TICKS` over `MATERIAL_TICKS_PER_SECOND`). */
const PERIOD_SECONDS = 60;

/**
 * Where a water fragment samples its normal texture twice, at material time `t` (`materialTime(tick, alpha)`, seconds)
 * and the material's uv `uv` (mesh uv x scale + offset, as every texture is sampled):
 *   a = uv + t x WATER_SCROLL_A / 60
 *   b = (T[0] u + T[1] v, T[2] u + T[3] v) + t x WATER_SCROLL_B / 60,  T = WATER_TRANSFORM_B
 * Each scroll moves a whole number of tiles in 60 s, so the pattern repeats with material time and the wrap is unseen.
 */
export function waterUv(uv: readonly number[], t: number): { a: [number, number]; b: [number, number] } {
  return {
    a: [uv[0] + (t * WATER_SCROLL_A[0]) / PERIOD_SECONDS, uv[1] + (t * WATER_SCROLL_A[1]) / PERIOD_SECONDS],
    b: [
      WATER_TRANSFORM_B[0] * uv[0] + WATER_TRANSFORM_B[1] * uv[1] + (t * WATER_SCROLL_B[0]) / PERIOD_SECONDS,
      WATER_TRANSFORM_B[2] * uv[0] + WATER_TRANSFORM_B[3] * uv[1] + (t * WATER_SCROLL_B[1]) / PERIOD_SECONDS,
    ],
  };
}

/**
 * The water's wave normal in world space, a unit vector, from the normal texture's two samples (`waterUv`), each the
 * stored bytes as sampled. Each texel decodes as any tangent-space normal texel, `v = bytes / 255 x 2 - 1`, giving a and
 * b; they combine in tangent space by the whiteout blend, `n = normalize(a.x + b.x, a.y + b.y, a.z x b.z)` (a blend with
 * no length gives (0, 0, 1)); n goes to world space with the row's tangent frame exactly as `shadingNormal` takes a
 * tangent-space texel (`normalize(T n.x + B n.y + N n.z)`, `B = cross(N, T) x sign`). Without a normal texture, or a
 * tangent, the vertex normal.
 */
export function waterNormal(texelA: readonly number[] | undefined, texelB: readonly number[] | undefined, vertexNormal: Vec3, tangent: FragmentInputs['tangent']): Vec3 {
  if (texelA === undefined || texelB === undefined || tangent === undefined) return vertexNormal;
  const dec = (t: readonly number[]): Vec3 => [(t[0] / 255) * 2 - 1, (t[1] / 255) * 2 - 1, (t[2] / 255) * 2 - 1];
  const a = dec(texelA);
  const b = dec(texelB);
  const n = unit([a[0] + b[0], a[1] + b[1], a[2] * b[2]], [0, 0, 1]);
  const N = vertexNormal;
  const t = tangent.direction;
  const B: Vec3 = [(N[1] * t[2] - N[2] * t[1]) * tangent.sign, (N[2] * t[0] - N[0] * t[2]) * tangent.sign, (N[0] * t[1] - N[1] * t[0]) * tangent.sign];
  return unit([t[0] * n[0] + B[0] * n[1] + N[0] * n[2], t[1] * n[0] + B[1] * n[1] + N[1] * n[2], t[2] * n[0] + B[2] * n[1] + N[2] * n[2]], N);
}

/** What a water fragment depends on, beside the frame. */
export interface WaterInputs {
  /** The normal texture sampled at `waterUv`'s a and b (stored bytes, with the look's `normalMipBias`); omitted without a normal texture. */
  texels: { normalA?: readonly number[]; normalB?: readonly number[] };
  /** The interpolated vertex colour's alpha, 0..1 (a byte over 255): the depth over `WATER_DEPTH_RANGE`. */
  depthAlpha: number;
  /** The row's light sample bytes (sun, sky): the sun sample is the far baked visibility. */
  light: readonly number[];
  position: Vec3;
  /** The interpolated vertex normal in world space, a unit vector. */
  vertexNormal: Vec3;
  tangent?: { direction: Vec3; sign: number };
  /** With a shadow block: the map's stored depth at a texel, as `FragmentInputs.shadowMap`. */
  shadowMap?: (tx: number, ty: number) => number;
}

/** A water fragment: the bytes written, and what they were computed from. */
export interface WaterFragment {
  color: [number, number, number];
  normal: Vec3;
  visibility: number;
  depth: number;
  light: LightInputs;
  /** `waterColor`'s linear radiance, after fog. */
  linear: Vec3;
}

/**
 * The colour of a fragment of a material of kind `water` in a lit frame, `toByte(toDisplay(look, waterColor(look,
 * depth, normal, light), lighting.exposure))` per channel:
 *  - depth: `depthAlpha x WATER_DEPTH_RANGE` metres;
 *  - normal: `waterNormal` of the normal texture sampled at `waterUv(uv, materialTime(tick, alpha))`;
 *  - light: `lightAt` with the sun visibility of any placed row (`sunVisibilityOf` without a light texture: the map
 *    inside it, received at the vertex normal, faded to the row's sun sample).
 * The debug outputs: `normal` the wave normal as `n x 0.5 + 0.5`; `visibility` that sun visibility, grey; `roughness`
 * the look's `waterRoughness`, grey (1 in a look without one, as any surface without roughness data reads, `ormOf`
 * without an ORM texture: the stylised look's water has an accent, not a lobe);
 * `ambient` `waterBodyLight` with sun visibility 0 (the water body's light without the sun); `radiance` the linear
 * result over `max`; each through `toByte`. A stored `role` is the texel as sampled, as for every material. Water is
 * opaque and writes its entity id and depth like any opaque row.
 */
export function waterFragment(f: FrameRequest, i: WaterInputs): WaterFragment {
  const l = f.lighting as FrameLighting;
  const look: LookDefinition = LOOKS[l.look];
  const normal = waterNormal(i.texels.normalA, i.texels.normalB, i.vertexNormal, i.tangent);
  const received = f.shadow && i.shadowMap ? shadowReceive(f.shadow, i.position, i.vertexNormal, i.shadowMap) : undefined;
  const visibility = sunVisibilityOf(undefined, i.light[0], f.shadow && received ? { ...received, fadeStart: f.shadow.fadeStart } : undefined);
  const light = lightAt(l, eyeOf(f.view), i.position, visibility);
  const depth = i.depthAlpha * WATER_DEPTH_RANGE;
  const linear = waterColor(look, depth, normal, light);
  const d = f.debugOutput;
  const grey = (v: number): [number, number, number] => bytes([v, v, v]);
  let color: [number, number, number];
  if (d === undefined || d.kind === 'role') color = bytes(toDisplay(look, linear, l.exposure));
  else if (d.kind === 'radiance') color = bytes([linear[0] / d.max, linear[1] / d.max, linear[2] / d.max]);
  else if (d.kind === 'normal') color = bytes([normal[0] * 0.5 + 0.5, normal[1] * 0.5 + 0.5, normal[2] * 0.5 + 0.5]);
  else if (d.kind === 'visibility') color = grey(visibility);
  else if (d.kind === 'ambient') color = bytes(waterBodyLight(look, { ...light, sunVisibility: 0 }, normal));
  else color = grey('waterRoughness' in look.params ? look.params.waterRoughness : 1);
  return { color, normal, visibility, depth, light, linear };
}

/** `materialTime` of a frame: the one clock of the water's scroll. */
export const frameMaterialTime = (f: FrameRequest): number => materialTime(f.tick, f.alpha);

/** The camera's world position from a view matrix that is a rotation and a translation: `-transpose(R) t`. */
export function eyeOf(view: ArrayLike<number>): Vec3 {
  const axis = (i: number): number => 0 - (view[i * 4] * view[12] + view[i * 4 + 1] * view[13] + view[i * 4 + 2] * view[14]);
  return [axis(0), axis(1), axis(2)];
}

/**
 * The light at a fragment: the frame's lighting block as it is, plus the four per-pixel members. `view` is the unit
 * vector from the fragment to the camera, `distance` the length of that segment, `height` the fragment's world y and
 * `cameraHeight` the camera's, with the camera at `eyeOf(frame.view)`, whatever the projection is.
 */
export function lightAt(l: FrameLighting, eye: Vec3, position: Vec3, sunVisibility: number): LightInputs {
  const toEye: Vec3 = [eye[0] - position[0], eye[1] - position[1], eye[2] - position[2]];
  return {
    sunDirection: l.sunDirection, sunRadiance: l.sunRadiance, skyZenith: l.skyZenith, skyHorizon: l.skyHorizon, ground: l.ground, sunVisibility,
    view: toEye, distance: Math.hypot(toEye[0], toEye[1], toEye[2]), height: position[1], cameraHeight: eye[1],
    fogDensity: l.fogDensity, fogHeightFalloff: l.fogHeightFalloff, exposure: l.exposure,
  };
}

/**
 * The surface at a fragment. `baseColor` and `baseColorCoarse` are `baseColorOf` of the fine and the coarse base-colour
 * sample; `normal` is `shadingNormal` of the normal sample the look takes (the coarse one, which is the fine one in a
 * look without `normalMipBias`); `geometricNormal` is the vertex normal, or that shading normal on a layout without a
 * vertex normal; occlusion, roughness and metallic are `ormOf`; `emissive` is `emissiveOf`; `family` is the material's.
 */
export function surfaceOf(i: FragmentInputs): SurfaceInputs {
  const t = i.texels;
  const normal = shadingNormal(i.material, t.normalCoarse ?? t.normal, i.vertexNormal, i.tangent);
  const surface: SurfaceInputs = {
    baseColor: baseColorOf(t.baseColor, i.material, i.color0, i.tint).rgb,
    baseColorCoarse: baseColorOf(t.baseColorCoarse ?? t.baseColor, i.material, i.color0, i.tint).rgb,
    normal, geometricNormal: i.vertexNormal ?? normal,
    ...ormOf(t.orm, i.light[1]), emissive: emissiveOf(t.emissive),
  };
  if (i.material.family !== undefined) surface.family = i.material.family;
  return surface;
}

/** Each channel as an 8-bit target stores it: clamped to 0..1, times 255, rounded to nearest. */
const bytes = (v: readonly number[]): [number, number, number] => [toByte(v[0]), toByte(v[1]), toByte(v[2])];

/** A lit fragment: whether it is covered, the bytes written when it is, and what they were computed from. */
export interface LitFragment {
  covered: boolean;
  /** The output bytes: the look's display colour, or the frame's debug output. */
  color: [number, number, number];
  surface: SurfaceInputs;
  light: LightInputs;
  result: ShadeResult;
}

/**
 * The colour of a fragment of a lit frame (`f.lighting` present; `frameViolation` has accepted the frame):
 * `shadeLit(LOOKS[look], surfaceOf, lightAt)` with sun visibility from `sunVisibilityOf` (over `shadowReceive` when the
 * frame has a shadow block), written as
 * `toByte(display)` per channel. With `f.debugOutput` the bytes are that output instead: `normal` the surface's shading
 * normal as `n * 0.5 + 0.5`; `visibility` the sun visibility, grey; `ambient` the result's ambient term; `roughness` the
 * surface's roughness, grey; `radiance` the result's linear radiance over `max`; each through `toByte`. A stored `role`
 * is not computed here: it is the texel as sampled. This is the path of a `standard` material; a `water` material takes
 * `waterFragment`.
 */
export function litFragment(f: FrameRequest, i: FragmentInputs): LitFragment {
  const l = f.lighting as FrameLighting;
  const look: LookDefinition = LOOKS[l.look];
  const surface = surfaceOf(i);
  // The shadow is received at the geometric normal: the vertex normal, or the shading normal on a layout without one.
  const received = f.shadow && i.shadowMap ? shadowReceive(f.shadow, i.position, surface.geometricNormal, i.shadowMap) : undefined;
  const visibility = sunVisibilityOf(i.texels.light, i.light[0], f.shadow && received ? { ...received, fadeStart: f.shadow.fadeStart } : undefined);
  const light = lightAt(l, eyeOf(f.view), i.position, visibility);
  const result = shadeLit(look, surface, light);
  const d = f.debugOutput;
  const grey = (v: number): [number, number, number] => bytes([v, v, v]);
  let color: [number, number, number];
  if (d === undefined || d.kind === 'role') color = bytes(result.display);
  else if (d.kind === 'radiance') color = bytes([result.linear[0] / d.max, result.linear[1] / d.max, result.linear[2] / d.max]);
  else if (d.kind === 'normal') color = bytes([surface.normal[0] * 0.5 + 0.5, surface.normal[1] * 0.5 + 0.5, surface.normal[2] * 0.5 + 0.5]);
  else if (d.kind === 'visibility') color = grey(visibility);
  else if (d.kind === 'ambient') color = bytes(result.terms.ambient);
  else color = grey(surface.roughness);
  return { covered: covered(i.material, baseColorOf(i.texels.baseColor, i.material, i.color0, i.tint).alpha), color, surface, light, result };
}

/**
 * The colour of a fragment of an unlit frame (no `f.lighting`): the base colour alone, encoded back to sRGB bytes. It is
 * version 2's `shade()` times the row's tint, so a white tint draws exactly what version 2 drew; coverage applies as
 * in a lit frame.
 */
export function unlitFragment(i: Pick<FragmentInputs, 'material' | 'texels' | 'color0' | 'tint'>): { covered: boolean; color: [number, number, number] } {
  const base = baseColorOf(i.texels.baseColor, i.material, i.color0, i.tint);
  return { covered: covered(i.material, base.alpha), color: [linearToSrgb(base.rgb[0]), linearToSrgb(base.rgb[1]), linearToSrgb(base.rgb[2])] };
}

/**
 * The world direction of the view ray through the centre of pixel (x, y) of the frame's viewport (x right, y down), a
 * unit vector: from the point that pixel sees on the near plane to the one on the far plane. Under a perspective
 * projection each pixel has its own; under an orthographic one every ray is the camera's forward axis. World up when
 * projection x view has no inverse (nothing can be drawn through such a frame).
 */
export function viewRay(f: FrameRequest, x: number, y: number): Vec3 {
  const inverse = invert(multiply64(f.projection, f.view));
  if (!inverse) return UP;
  const nx = ((x + 0.5) / f.viewport.width) * 2 - 1;
  const ny = 1 - ((y + 0.5) / f.viewport.height) * 2;
  const at = (z: number): Vec3 => {
    const w = inverse[3] * nx + inverse[7] * ny + inverse[11] * z + inverse[15];
    return [
      (inverse[0] * nx + inverse[4] * ny + inverse[8] * z + inverse[12]) / w, (inverse[1] * nx + inverse[5] * ny + inverse[9] * z + inverse[13]) / w,
      (inverse[2] * nx + inverse[6] * ny + inverse[10] * z + inverse[14]) / w,
    ];
  };
  const near = at(0);
  const far = at(1);
  return unit([far[0] - near[0], far[1] - near[1], far[2] - near[2]], UP);
}

/**
 * What a pixel no fragment covers shows. In an unlit frame, and under every debug output: black. In a lit frame: the
 * sky, `skyColor(look, light, viewRay)` written through the frame's `lighting.exposure` and the look's display curve like
 * any colour (`toByte(toDisplay(look, sky, lighting.exposure))`: the look's own `exposure` parameter is only the default a
 * caller may fill the frame with); no fog is applied to it and sun visibility does not enter it. Its entity id is 0 and its
 * depth 1 in every case.
 */
export function background(f: FrameRequest, x: number, y: number): [number, number, number] {
  const l = f.lighting;
  if (l === undefined || f.debugOutput !== undefined) return [0, 0, 0];
  const look: LookDefinition = LOOKS[l.look];
  const eye = eyeOf(f.view);
  return bytes(toDisplay(look, skyColor(look, lightAt(l, eye, eye, 1), viewRay(f, x, y)), l.exposure));
}
