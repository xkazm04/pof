/**
 * The WebGL2 backend's programs, linked per variant (`variants.ts`): the four unlit, opaque programs at init, every
 * other one (a look's, a sky, a shadow pass variant) the first time a frame draws with it. Linking reads the link
 * status and the uniform locations, which are round trips to the GPU process: they happen once per program in an
 * executor's life, never in a frame that has drawn its variants before. Every program linked is counted (`linked`,
 * the `pipelines` of `stats()`) and kept, so a part-way init and `destroy` delete them all.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { MeshLayout } from '@pof-std/engine-render3d';
import { shadowKey, skyKey, variantKey, INIT_VARIANTS, type DrawPass, type Variant } from '../lit/variants.ts';
import { FRAME_BLOCK_BINDING, FRAME_BLOCK_NAME, SKY_VERTEX_GLSL, litFragmentGlsl, litVertexGlsl, skyFragmentGlsl } from './litShaders.ts';
import { waterFragmentGlsl } from './waterShaders.ts';
import { SHADOW_UNIT, shadowFragmentGlsl, shadowVertexGlsl } from './shadowPass.ts';
import { PMS1_VERTEX_SHADER, ROLE_SAMPLERS, SKIN1_VERTEX_SHADER, TERRAIN_VERTEX_SHADER, unlitFragmentShader } from './shaders.ts';
import { PALETTE_UNIT } from './skin.ts';

/** A linked program and the uniforms a draw sets. A location is null where the variant has no such uniform. */
export interface GlProgram {
  program: WebGLProgram;
  /** Unlit programs only: the frame's matrices and its stored-role output. A lit program reads the frame block. */
  view: WebGLUniformLocation | null;
  projection: WebGLUniformLocation | null;
  role: WebGLUniformLocation | null;
  uvTransform: WebGLUniformLocation | null;
  flags: WebGLUniformLocation | null;
  alphaCutoff: WebGLUniformLocation | null;
  positionOffset: WebGLUniformLocation | null;
  positionScale: WebGLUniformLocation | null;
  uvDecode: WebGLUniformLocation | null;
  /** The draw (`render` or `capture`) this program's per-frame uniforms were last set in. */
  setIn: number;
}

export interface GlPrograms {
  /** Links the variants of `INIT_VARIANTS`. */
  warm(): void;
  /** The program of a variant, linked now when no frame has used it yet. */
  get(v: Variant): GlProgram;
  /** The sky of a look for a pass, linked now when no frame has used it yet. */
  sky(look: LookId, pass: DrawPass): GlProgram;
  /** The shadow pass's program of a layout and coverage, linked now when no frame has used it yet. */
  shadow(layout: MeshLayout, masked: boolean): GlProgram;
  /** Programs linked so far. */
  linked(): number;
  /** Deletes every program and forgets them. */
  release(): void;
}

function compile(g: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = g.createShader(type);
  if (!s) throw new Error('createShader returned null');
  g.shaderSource(s, src);
  g.compileShader(s);
  if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
    const log = g.getShaderInfoLog(s) ?? '';
    g.deleteShader(s);
    throw new Error(`shader compile failed: ${log}`);
  }
  return s;
}

/** Links one program; its shaders are deleted whatever happens, and a program that fails to link is deleted. */
function link(g: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const vs = compile(g, g.VERTEX_SHADER, vertex);
  let fs: WebGLShader | undefined;
  let p: WebGLProgram | null = null;
  try {
    fs = compile(g, g.FRAGMENT_SHADER, fragment);
    p = g.createProgram();
    if (!p) throw new Error('createProgram returned null');
    g.attachShader(p, vs);
    g.attachShader(p, fs);
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(`program link failed: ${g.getProgramInfoLog(p) ?? ''}`);
    return p;
  } catch (e) {
    if (p) g.deleteProgram(p);
    throw e;
  } finally {
    g.deleteShader(vs);
    if (fs) g.deleteShader(fs);
  }
}

/** The unlit vertex shader of each layout: `skin1` is `pms1`'s with skinning. */
const VERTEX_SHADERS: Record<MeshLayout, string> = { pms1: PMS1_VERTEX_SHADER, terrain: TERRAIN_VERTEX_SHADER, skin1: SKIN1_VERTEX_SHADER };

export function createGlPrograms(g: WebGL2RenderingContext, doubleSidedSkin = false): GlPrograms {
  const programs = new Map<string, GlProgram>();
  let count = 0;

  /**
   * Links a program, points its samplers at the role units and, for one that reads the frame block (lit or shadow), the
   * block at its binding and the shadow map at its unit; a skinned one's palette at `PALETTE_UNIT`.
   */
  function build(key: string, vertex: string, fragment: string, lit: boolean, skinned = false): GlProgram {
    let program: WebGLProgram;
    try {
      program = link(g, vertex, fragment);
    } catch (e) {
      throw new Error(`${key}: ${e instanceof Error ? e.message : String(e)}`);
    }
    count++;
    const at = (name: string): WebGLUniformLocation | null => g.getUniformLocation(program, name);
    const made: GlProgram = {
      program, view: at('u_view'), projection: at('u_projection'), role: at('u_role'), uvTransform: at('u_uvTransform'), flags: at('u_flags'),
      alphaCutoff: at('u_alphaCutoff'), positionOffset: at('u_positionOffset'), positionScale: at('u_positionScale'), uvDecode: at('u_uvDecode'), setIn: -1,
    };
    programs.set(key, made);
    g.useProgram(program);
    ROLE_SAMPLERS.forEach((name, unit) => g.uniform1i(at(name), unit));
    if (lit) {
      g.uniformBlockBinding(program, g.getUniformBlockIndex(program, FRAME_BLOCK_NAME), FRAME_BLOCK_BINDING);
      g.uniform1i(at('u_shadowMap'), SHADOW_UNIT);
    }
    if (skinned) g.uniform1i(at('u_palette'), PALETTE_UNIT);
    g.useProgram(null);
    return made;
  }

  function get(v: Variant): GlProgram {
    const key = variantKey(v);
    const held = programs.get(key);
    if (held) return held;
    const masked = v.coverage === 'masked';
    const skinned = v.layout === 'skin1';
    if (v.shading === 'unlit') return build(key, VERTEX_SHADERS[v.layout], unlitFragmentShader(v.pass, masked), false, skinned);
    if (v.water) return build(key, litVertexGlsl(v.layout), waterFragmentGlsl({ look: v.shading, pass: v.pass }), true, skinned);
    return build(key, litVertexGlsl(v.layout), litFragmentGlsl({ look: v.shading, layout: v.layout, masked, pass: v.pass, doubleSided: skinned && doubleSidedSkin }), true, skinned);
  }

  return {
    warm() {
      for (const v of INIT_VARIANTS) get(v);
    },
    get,
    sky(look, pass) {
      const key = skyKey(look, pass);
      return programs.get(key) ?? build(key, SKY_VERTEX_GLSL, skyFragmentGlsl(look, pass), true);
    },
    shadow(layout, masked) {
      const key = shadowKey(layout, masked ? 'masked' : 'opaque');
      return programs.get(key) ?? build(key, shadowVertexGlsl(layout), shadowFragmentGlsl(masked), true, layout === 'skin1');
    },
    linked: () => count,
    release() {
      for (const p of programs.values()) g.deleteProgram(p.program);
      programs.clear();
    },
  };
}
