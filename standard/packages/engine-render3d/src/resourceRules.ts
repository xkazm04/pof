/**
 * `commandViolation`: the rules every resource command must meet, the same in every executor and in the kernel. No
 * codec and no graphics API here; `ResourceLedger.check` applies them in command order.
 */
import { isByte, isFiniteF32, isU32 } from './checks.ts';
import { BLOCK_TARGETS, COVERAGES, MATERIAL_FAMILY_CODES, MATERIAL_KIND_CODES, LAYOUT_STRIDE, MESH_LAYOUTS, SKIN1_LAYOUT_OFFSETS, TEXTURE_TARGETS, layoutIsQuantised, levelBytes } from './resources.ts';
import type { MaterialCommand, MeshCommand, MeshDecode, ResourceCommand, TextureCommand, TextureTarget } from './resources.ts';

export const WRAPS = ['repeat', 'clamp'] as const;
export const VERTEX_COLORS = ['none', 'tint'] as const;
export const NORMAL_SPACES = ['tangent', 'world', 'none'] as const;
/** The release kinds, in the order of their codes in the PRS3 layout (code = index + 1). */
export const RELEASE_KINDS = ['mesh', 'material', 'texture'] as const;

const ID_RULE = 'id must be an integer in 1..4294967295';
const OPS: readonly string[] = ['createMesh', 'createTexture', 'createMaterial', 'release'];
const isId = (v: unknown): boolean => isU32(v) && (v as number) >= 1;
const decodeNumbers = (d: MeshDecode): number[] => [...d.positionOffset, ...d.positionScale, ...d.uvOffset, ...d.uvScale];
/** Levels in a full chain from `width` x `height` down to 1 x 1. */
const fullChain = (width: number, height: number): number => Math.floor(Math.log2(Math.max(width, height))) + 1;

/** The words of the refusal of a `skin1` mesh by an executor without the skinning capability. */
export const UNSUPPORTED_LAYOUT = 'unsupported-layout';

function meshViolation(c: MeshCommand, limits: CommandLimits | undefined): string | undefined {
  if (!MESH_LAYOUTS.includes(c.layout)) return 'layout must be pms1, terrain or skin1';
  if (c.layout === 'skin1' && limits && limits.skinning !== true) return `${UNSUPPORTED_LAYOUT}: this executor does not draw skin1 meshes (capabilities.skinning is false)`;
  const stride = LAYOUT_STRIDE[c.layout];
  if (c.vertices.length === 0 || c.vertices.length % stride !== 0) return `vertices must be a non-empty multiple of the ${c.layout} stride ${stride}`;
  if (layoutIsQuantised(c.layout)) {
    const d = decodeNumbers(c.decode);
    if (d.length !== 10 || !d.every(isFiniteF32)) return `decode must be ten finite numbers on ${c.layout}`;
  }
  if (c.layout === 'skin1') {
    // Each vertex's four weights are unorm8 that total 255 exactly, so they need no normalising and an identity palette
    // leaves the vertex where it is (`skinning.ts`).
    for (let v = 0, o = SKIN1_LAYOUT_OFFSETS.weights; o < c.vertices.length; v++, o += stride) {
      const sum = c.vertices[o] + c.vertices[o + 1] + c.vertices[o + 2] + c.vertices[o + 3];
      if (sum !== 255) return `vertex ${v} weights sum to ${sum}, not 255`;
    }
  }
  if (c.lods.length === 0) return 'a mesh needs at least one LOD';
  const vertexCount = c.vertices.length / stride;
  const parts0 = c.lods[0].parts.length / 2;
  for (let k = 0; k < c.lods.length; k++) {
    const { indices, parts } = c.lods[k];
    if (k > 0 && (indices instanceof Uint16Array) !== (c.lods[0].indices instanceof Uint16Array)) return 'every LOD must have the same index width';
    if (parts.length === 0) return `LOD ${k} needs at least one part`;
    if (parts.length % 2 !== 0) return `LOD ${k} parts must be first, count pairs`;
    if (k > 0 && parts.length / 2 !== parts0) return `LOD ${k} has ${parts.length / 2} parts, LOD 0 has ${parts0}`;
    for (let p = 0; p < parts.length / 2; p++) {
      const first = parts[p * 2];
      const count = parts[p * 2 + 1];
      if (first + count > indices.length) return `LOD ${k} part ${p} runs past its ${indices.length} indices`;
      if (count % 3 !== 0) return `LOD ${k} part ${p} count ${count} is not a multiple of 3`;
    }
    for (let j = 0; j < indices.length; j++) {
      if (indices[j] >= vertexCount) return `LOD ${k} index ${indices[j]} at ${j} is not below the vertex count ${vertexCount}`;
    }
  }
  return undefined;
}

function textureViolation(c: TextureCommand, limits: CommandLimits | undefined): string | undefined {
  if (!TEXTURE_TARGETS.includes(c.target)) return `target must be one of ${TEXTURE_TARGETS.join(', ')}`;
  if (limits?.textureTargets && !limits.textureTargets.includes(c.target)) return `texture target ${c.target} is not supported by this executor`;
  if (!Number.isInteger(c.width) || !Number.isInteger(c.height) || c.width < 1 || c.height < 1) return 'texture sides must be integers of at least 1';
  if (c.levels.length === 0) return 'a texture needs at least one level';
  const chain = fullChain(c.width, c.height);
  if (c.levels.length > chain) return `${c.levels.length} levels is more than the full chain of ${chain}`;
  if (BLOCK_TARGETS.has(c.target) && (c.width % 4 !== 0 || c.height % 4 !== 0)) return 'on a block target both sides must be multiples of 4';
  if (limits && (c.width > limits.maxTextureSize || c.height > limits.maxTextureSize)) return `texture sides must be at most maxTextureSize ${limits.maxTextureSize}`;
  for (let l = 0; l < c.levels.length; l++) {
    const want = levelBytes(c.target, c.width, c.height, l);
    if (c.levels[l].length !== want) return `level ${l} is ${c.levels[l].length} bytes, levelBytes says ${want}`;
  }
  return undefined;
}

/**
 * The words of the material rules both this file and the encoder give. Written out, not built from the tables when the
 * module loads: a bundle that judges no command (the decode worker) then keeps neither. A test holds them to the tables.
 */
export const MATERIAL_RULES = {
  kind: 'kind must be standard or water',
  family: 'family must be omitted or one of ground, stone, timber, plaster, fabric, metal, vegetation, painted',
  coverage: 'coverage must be opaque or masked',
  opaqueCutoff: 'an opaque material takes no alphaCutoff',
  waterOpaque: 'a water material must be opaque',
} as const;

function materialViolation(c: MaterialCommand): string | undefined {
  if (!(Array.isArray(c.baseColor) && c.baseColor.length === 4 && c.baseColor.every(isByte))) return 'baseColor must be four integers in 0..255';
  if (!(Array.isArray(c.textures) && c.textures.length === 5 && c.textures.every(isU32))) {
    return 'textures must be five texture ids (integers 0..4294967295, 0 for none)';
  }
  if (!(Array.isArray(c.uv) && c.uv.length === 4 && c.uv.every(isFiniteF32))) return 'uv must be four finite numbers';
  if (!WRAPS.includes(c.wrap)) return 'wrap must be repeat or clamp';
  if (!VERTEX_COLORS.includes(c.vertexColor)) return 'vertexColor must be none or tint';
  if (!NORMAL_SPACES.includes(c.normalSpace)) return 'normalSpace must be tangent, world or none';
  if (!MATERIAL_KIND_CODES.includes(c.kind)) return MATERIAL_RULES.kind;
  if (c.family !== undefined && !MATERIAL_FAMILY_CODES.includes(c.family)) return MATERIAL_RULES.family;
  if (!COVERAGES.includes(c.coverage)) return MATERIAL_RULES.coverage;
  // The water path has no coverage: it is opaque and writes its depth and id everywhere it is drawn.
  if (c.kind === 'water' && c.coverage !== 'opaque') return MATERIAL_RULES.waterOpaque;
  if (c.coverage === 'masked') {
    // Compared as float32, the width the boundary carries: a cutoff that rounds onto 0 or 1 there is refused here too.
    if (!(isFiniteF32(c.alphaCutoff) && Math.fround(c.alphaCutoff as number) > 0 && Math.fround(c.alphaCutoff as number) < 1)) return 'a masked material needs alphaCutoff above 0 and below 1';
    // Without a base-colour texture there is no alpha to cut. Which target the texture is in does not matter: every
    // target stores four channels, and a texture cooked from a picture without alpha holds 255 there.
    if (c.textures[0] === 0) return 'a masked material must name a base-colour texture';
  } else if (c.alphaCutoff !== undefined) {
    return MATERIAL_RULES.opaqueCutoff;
  }
  return undefined;
}

/**
 * An executor's own limits for `commandViolation`: its largest texture side and, when given, the texture targets it
 * takes (`ExecutorInfo.textureTargets`). A target outside that list breaks a rule like any other, so the first broken
 * rule in command order still wins when one of the commands names a target the device lacks.
 */
export interface CommandLimits {
  maxTextureSize: number;
  textureTargets?: readonly TextureTarget[];
  /**
   * true when the executor draws `skin1` meshes (`ExecutorInfo.capabilities.skinning`). Omitted or false, a `skin1` mesh
   * breaks the rule `unsupported-layout` (`UNSUPPORTED_LAYOUT`), so an executor that passes its limits and has not taken
   * up skinning refuses such a mesh by name without code of its own.
   */
  skinning?: boolean;
}

/**
 * The rules every resource command must meet, the same in every executor and in the kernel, checked in this order.
 * Every command: `id` an integer in 1..4294967295 (0 means "none" in a material's texture list, so it names nothing).
 * Mesh: a known layout; on `skin1`, when `limits` is given, an executor that draws it (`limits.skinning`, else
 * `unsupported-layout`); `vertices.length` a non-zero multiple of the layout's stride; on `pms1` and `skin1` the ten
 * decode numbers finite; on `skin1` every vertex's four weights summing to 255; at least one LOD and one part; every LOD the same index width and part count; every part inside its index
 * buffer with a count that is a multiple of 3; every index below the vertex count. "Finite" means finite as float32, the
 * width the boundary carries (`Math.fround`): 1e39 is refused like infinity. Texture: a known target; a target
 * in `limits.textureTargets` (checked only when that list is given); sides
 * integers of at least 1; at least one level and no more than a full chain; on a block target both sides multiples
 * of 4; sides at most `limits.maxTextureSize` (checked only when `limits` is given); every level exactly `levelBytes`
 * long. Material: factor bytes 0..255, five texture ids (integers 0..4294967295, 0 for none), finite uv numbers, known
 * `wrap`, `vertexColor` and `normalSpace`; then, new in version 3 and in this order: a known `kind`; `family` omitted
 * or known; a known `coverage`; a `water` material `opaque`; on a `masked` material an `alphaCutoff` above 0 and below 1 (finite as float32), then a
 * base-colour texture named (`textures[0]` not 0); on an `opaque` material no `alphaCutoff` at all. Coverage never
 * depends on what the texture holds: an `opaque` material ignores alpha whatever its texture stores, and a `masked` one
 * cuts by the alpha it samples (255 everywhere in a texture cooked without alpha, so nothing is cut). Answers the first
 * broken rule as `command <i>: <rule>`, or undefined when the command is valid. A release has the id rule and a known
 * kind here; whether its id is held is the ledger's `unknown-id`.
 *
 * A command that is not shaped as its type says (a JavaScript caller can pass anything: no object, an unknown `op`, a
 * mesh without `decode` or `lods`, a level that is not an array) breaks a rule too, and answers `command <i>:
 * malformed: <why>`: it never throws, so `applyResources` answers `failed` for it like for any other broken rule. The
 * binary form cannot carry such a command (its decoder refuses unknown codes), so this rule has no kernel twin.
 */
export function commandViolation(c: ResourceCommand, i: number, limits?: CommandLimits): string | undefined {
  let broken: string | undefined;
  try {
    if (typeof c !== 'object' || c === null) broken = 'malformed: not a command object';
    else if (!OPS.includes(c.op)) broken = `malformed: op must be one of ${OPS.join(', ')}`;
    else if (!isId(c.id)) broken = ID_RULE;
    else if (c.op === 'createMesh') broken = meshViolation(c, limits);
    else if (c.op === 'createTexture') broken = textureViolation(c, limits);
    else if (c.op === 'createMaterial') broken = materialViolation(c);
    else if (!(RELEASE_KINDS as readonly string[]).includes(c.kind)) broken = 'malformed: release kind must be mesh, texture or material';
  } catch (e) {
    // A field of the wrong shape (a missing `decode`, `lods` that is no array): the rules read it and it threw.
    broken = `malformed: ${e instanceof Error ? e.message : String(e)}`;
  }
  return broken === undefined ? undefined : `command ${i}: ${broken}`;
}
