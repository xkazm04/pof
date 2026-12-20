/**
 * The parameters of a look that the lit shaders read, as data both backends turn into constants of their own shading
 * language. A shader is compiled per look, so a look's numbers are constants in it, taken from the same `LOOKS` entry
 * whose hash the frame must name (`frameViolation`): a frame never meets a shader built from other numbers.
 *
 * What is NOT here, on purpose: the sun's direction and radiance, the sky, the ground, fog density and falloff and the
 * exposure. A look carries defaults for them, and the frame's lighting block carries what is drawn: the shaders read
 * the frame and have no default. `anisotropy` is the sampler's (`lookAnisotropy`), and the water parameters wait for the
 * water path. `accounted` lists every parameter name with where it went, so a test fails when a look gains one that
 * nothing reads.
 */
import type { LookDefinition } from '@pof-std/engine-materials';

/** How a constant is declared: one float, a vector, a list of floats, or a list of vec3 (three numbers an entry). */
export type ConstantShape = 'float' | 'vec2' | 'vec3' | 'floats' | 'vec3s';

export interface LookConstant {
  /** The parameter's name in `LookDefinition.params`, and the constant's name in the shader. */
  name: string;
  shape: ConstantShape;
  values: readonly number[];
}

type Declared = readonly (readonly [string, ConstantShape])[];

/** Read by both looks' shaders. */
const SHARED: Declared = [
  ['sunFade', 'vec2'], ['displayCurve', 'floats'], ['fogTint', 'vec3'], ['skyExponent', 'float'], ['horizonSoftness', 'float'], ['sunGlowStrength', 'float'],
  ['sunGlowExponent', 'float'], ['colourMipBias', 'float'],
];
const REALISTIC: Declared = [['roughnessFloor', 'float'], ['dielectricF0', 'float'], ['specularOcclusion', 'float']];
const STYLISED: Declared = [
  ['normalDetail', 'float'], ['normalMipBias', 'float'], ['colourSuppression', 'floats'], ['paletteSaturation', 'floats'], ['paletteTint', 'vec3s'],
  ['bandThresholds', 'vec2'], ['bandLevels', 'vec2'], ['bandSoftness', 'float'], ['shadowEdge', 'float'], ['shadowSoftness', 'float'], ['shadeTint', 'vec3'],
  ['shadeTintAmount', 'float'], ['occlusionStrength', 'float'], ['shadeFormThreshold', 'float'], ['shadeFormSoftness', 'float'], ['shadeFormLevels', 'vec2'],
  ['shadeFormGroundTint', 'vec3'], ['shadeFormSkyTint', 'vec3'], ['metalBody', 'float'], ['accentStrength', 'floats'], ['accentEdge', 'vec2'],
  ['accentSoftness', 'float'], ['fogPlanes', 'float'], ['fogPlaneSoftness', 'float'],
];

/** Parameters the frame's lighting block carries: a look holds only their defaults, and no shader reads them from the look. */
export const FRAME_CARRIED = ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground', 'exposure', 'fogDensity', 'fogHeightFalloff'] as const;
/** Parameters of the water path, which part 10b draws. */
export const WATER_PARAMS = ['waterShallow', 'waterDeep', 'waterExtinction', 'waterShoreFade', 'waterF0', 'waterRoughness', 'waterAccent', 'waterAccentEdge', 'waterAccentSoftness'] as const;
/** Parameters of the sampler, not of a shader. */
export const SAMPLER_PARAMS = ['anisotropy'] as const;

const SIZE: Record<Exclude<ConstantShape, 'floats' | 'vec3s'>, number> = { float: 1, vec2: 2, vec3: 3 };

/**
 * The constants of `look`'s shaders, in declaration order. `normalMipBias` is 0 in a look that does not carry it (the
 * contract's rule: a look without it adds nothing to the normal texture's level). Any other parameter a shader reads
 * must be in the look with the shape stated here: a missing or misshapen one throws, it is never replaced.
 */
export function lookConstants(look: LookDefinition): LookConstant[] {
  const params = look.params as Readonly<Record<string, number | readonly number[]>>;
  const declared = [...SHARED, ...(look.id === 'stylised-v1' ? STYLISED : [...REALISTIC, ['normalMipBias', 'float'] as const])];
  return declared.map(([name, shape]): LookConstant => {
    const raw = params[name];
    if (raw === undefined && name === 'normalMipBias') return { name, shape, values: [0] };
    if (raw === undefined) throw new RangeError(`look '${look.id}' has no parameter '${name}', which its shaders read`);
    const values = typeof raw === 'number' ? [raw] : [...raw];
    const fits = shape === 'floats' ? values.length > 0 : shape === 'vec3s' ? values.length > 0 && values.length % 3 === 0 : values.length === SIZE[shape];
    if (!fits || !values.every(Number.isFinite)) throw new RangeError(`look '${look.id}': parameter '${name}' is not a ${shape}: ${JSON.stringify(raw)}`);
    return { name, shape, values };
  });
}

/** Every parameter name of `look`, with what reads it: a shader constant, the frame, the sampler, or the water path. */
export function accounted(look: LookDefinition): Record<string, 'shader' | 'frame' | 'sampler' | 'water' | 'unread'> {
  const shader = new Set(lookConstants(look).map((c) => c.name));
  const out: Record<string, 'shader' | 'frame' | 'sampler' | 'water' | 'unread'> = {};
  for (const name of Object.keys(look.params)) {
    out[name] = shader.has(name) ? 'shader'
      : (FRAME_CARRIED as readonly string[]).includes(name) ? 'frame'
        : (SAMPLER_PARAMS as readonly string[]).includes(name) ? 'sampler'
          : (WATER_PARAMS as readonly string[]).includes(name) ? 'water' : 'unread';
  }
  return out;
}

/** The anisotropy a lit frame of `look` is sampled with on a device that applies at most `maxAnisotropy`: the smaller of the two, at least 1. */
export function lookAnisotropy(look: LookDefinition, maxAnisotropy: number): number {
  return Math.max(1, Math.min(look.params.anisotropy, maxAnisotropy));
}

/**
 * A number as a float literal both GLSL ES 3.00 and WGSL read as the same float32: always with a decimal point or an
 * exponent (`4` is `4.0`, `1e-7` stays), so neither language takes it for an integer.
 */
export function floatLiteral(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError(`not a finite number: ${String(n)}`);
  const s = String(n).replace('e+', 'e');
  return /[.e]/.test(s) ? s : `${s}.0`;
}
