/**
 * The WebGL2 backend's skinning (Skinning in the executor contract): the GLSL every skinned vertex shader shares, and
 * the palette texture.
 *
 * The palettes (ruling R4). One `RGBA32F` texture, `PALETTE_WIDTH` texels a row, three texels a joint: the 12 floats of
 * a palette entry as PPP1 packs them, so texel 0 holds the rotation's first column and the second's x, texel 1 the
 * second's y and z and the third's x and y, texel 2 the third's z and the translation. A frame's palettes are packed
 * from the first texel on (`packPalettes` of `../skin.ts`) and uploaded as whole rows with one `texSubImage2D`. The
 * vertex stage reads them with `texelFetch`, so no filtering, wrap or sampler state reaches them; the texture's own
 * filters are NEAREST, because a float texture with a linear filter is incomplete without `OES_texture_float_linear`
 * and an incomplete texture reads as zero. It sits at texture unit `PALETTE_UNIT`, after the five material roles and the
 * shadow map, and no sampler object is ever bound to that unit. The texture is made by the first frame that draws a
 * skinned row and made again, larger, only when a frame needs more rows; a frame without a skinned row touches neither.
 *
 * The palette base. Each instance's first joint reaches the shader as an instance attribute (`a_palette`, a u32 at
 * `SKIN_LOC.palette`) read from a buffer of its own, one u32 per instance, indexed as the shared instance buffer is. A
 * separate buffer keeps the 88-byte instance layout and every unskinned program exactly as they were; and WebGL2 has
 * no base instance, so the attribute's pointer carries the group's first instance, as the instance attributes do.
 *
 * The arithmetic is the contract's delta form, `p + sum_i w_i (P_i p - p)` with the weights normalised by the vertex
 * fetch (unorm8, so w / 255): under the identity palette every term is exactly zero, so a `skin1` row draws byte for
 * byte as its `pms1` twin. A slot of weight 0 is summed too (its term is 0 x a finite number): its joint is inside the
 * palette, which the pose rules see to. The block is fenced by `// skin begin` and `// skin end`, so a test can take it
 * out and find the plain `pms1` shader.
 */

/** Attribute locations of a skinned vertex shader, after those of `shaders.ts` `LOC` and `litShaders.ts` `LIT_LOC`. */
export const SKIN_LOC = { palette: 13, joints: 14, weights: 15 } as const;
/** The texture unit the palette texture is bound to: units 0..4 are the material's roles, 5 the shadow map. */
export const PALETTE_UNIT = 6;
/** Texels in one row of the palette texture: 512 joints of three texels (WebGL2 guarantees textures 2048 wide). */
export const PALETTE_WIDTH = 1536;
/** Bytes of one texel: RGBA32F. */
export const PALETTE_TEXEL_BYTES = 16;

/** Declarations and functions of every skinned vertex shader; `main` calls `fetchJoints()` first, then `skinPoint` and `skinDirection`. */
export const SKIN_GLSL = `// skin begin
layout(location = ${SKIN_LOC.palette}) in uint a_palette;
layout(location = ${SKIN_LOC.joints}) in uvec4 a_joints;
layout(location = ${SKIN_LOC.weights}) in vec4 a_weights;
uniform highp sampler2D u_palette;
struct Joint { vec3 x; vec3 y; vec3 z; vec3 t; };
Joint g_joint[4];
// Joint j of the row's palette: three texels from texel (base + j) x 3, ${PALETTE_WIDTH} texels a row.
Joint paletteEntry(uint j) {
  int t = (int(a_palette) + int(j)) * 3;
  ivec2 at = ivec2(t % ${PALETTE_WIDTH}, t / ${PALETTE_WIDTH});
  vec4 a = texelFetch(u_palette, at, 0);
  vec4 b = texelFetch(u_palette, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(u_palette, at + ivec2(2, 0), 0);
  return Joint(a.xyz, vec3(a.w, b.xy), vec3(b.zw, c.x), c.yzw);
}
void fetchJoints() {
  for (int i = 0; i < 4; i++) g_joint[i] = paletteEntry(a_joints[i]);
}
// skinPositions: p + sum_i (w_i / 255) (P[j_i] p - p).
vec3 skinPoint(vec3 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    Joint m = g_joint[i];
    sum += a_weights[i] * (m.x * p.x + m.y * p.y + m.z * p.z + m.t - p);
  }
  return p + sum;
}
// skinDirections: the rotations alone, not normalised (the row's turn normalises).
vec3 skinDirection(vec3 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    Joint m = g_joint[i];
    sum += a_weights[i] * (m.x * p.x + m.y * p.y + m.z * p.z - p);
  }
  return p + sum;
}
// skin end
`;

/** The palette texture and the joints it holds. */
export interface GlPalette { texture: WebGLTexture; rows: number }

/** Joints the palette texture holds per row. */
const ROW_JOINTS = PALETTE_WIDTH / 3;

/**
 * Makes the palette texture of `rows` rows on the active texture unit, which the caller has set to `PALETTE_UNIT`, and
 * leaves it bound there: one level of `RGBA32F`, NEAREST, clamped.
 */
export function createPaletteTexture(g: WebGL2RenderingContext, rows: number): GlPalette {
  const texture = g.createTexture();
  if (!texture) throw new Error('createTexture returned null');
  g.bindTexture(g.TEXTURE_2D, texture);
  g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, PALETTE_WIDTH, rows);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  return { texture, rows };
}

/** Rows of the texture that hold `joints` joints. */
export const paletteRows = (joints: number): number => Math.ceil(joints / ROW_JOINTS);

/**
 * Uploads the rows of `palettes` that hold the frame's `joints` joints into the bound palette texture (`palettes` holds
 * whole rows: `PaletteStaging` grows by them).
 */
export function uploadPalettes(g: WebGL2RenderingContext, palettes: Float32Array, joints: number): void {
  const rows = paletteRows(joints);
  g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, PALETTE_WIDTH, rows, g.RGBA, g.FLOAT, palettes.subarray(0, rows * PALETTE_WIDTH * 4));
}
