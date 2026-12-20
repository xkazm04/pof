/**
 * The lit shader sources of both backends, read as text: what no frame can show. The stylised look's two mip biases
 * are both 2, so no capture tells them apart; the sources must still sample the normal texture with `normalMipBias`
 * and the coarse base colour with `colourMipBias`, each a constant taken from the look by name. And the two ports must
 * define the same terms, so a term added to one language is not missing from the other, and every term must be named
 * after the function it ports: an export of `@pof-std/engine-materials` or of `litRules.ts`, or one of a short list of
 * helpers that port no function of their own (`HELPERS`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as materials from '@pof-std/engine-materials';
import { LOOKS, type StylisedLook } from '@pof-std/engine-materials';
import { litFragmentGlsl, skyFragmentGlsl } from '../src/gl/litShaders.ts';
import { waterFragmentGlsl } from '../src/gl/waterShaders.ts';
import { litModuleWgsl, skyModuleWgsl } from '../src/gpu/litShaders.ts';
import { waterModuleWgsl } from '../src/gpu/waterShaders.ts';
import { accounted, lookConstants } from '../src/lit/lookConstants.ts';

/**
 * The functions a shader defines that port no function of `engine-materials` or `litRules.ts`, each with why it exists:
 * the two sRGB conversions of `shading.ts` (the boundary's own, which `litRules` calls), the flag reads of a material
 * (`FLAG` in `drawGroups.ts`), the decode of a sampled role, the interpolated vertex normal, and the read of one shadow
 * map texel (the `stored` callback `shadowReceive` takes).
 */
const HELPERS: Record<string, string> = {
  srgbToLinear: 'shading.ts of engine-render3d',
  linearToSrgb: 'shading.ts of engine-render3d',
  has: 'the material names a texture in a role (FLAG.present)',
  isSrgb: 'the held texture of a role is sRGB (FLAG.srgb)',
  colourOf: 'a colour role sampled as linear RGB',
  storedOf: 'a data role sampled as its stored bytes over 255',
  vertexNormal: 'the interpolated vertex normal of FragmentInputs',
  storedShadowDepth: 'the stored(tx, ty) callback of shadowReceive',
  main: 'the GLSL entry point',
};

/** The functions `litRules.ts` of `@pof-std/engine-render3d` exports, read from its source (the package's entry exports more). */
const LIT_RULES = new Set([...readFileSync(new URL('../../engine-render3d/src/litRules.ts', import.meta.url), 'utf8').matchAll(/^export function (\w+)\(/gm)].map((m) => m[1]));

/** The stylised look with its two mip biases made different, so a swap would show. */
const SPLIT: StylisedLook = { id: 'stylised-v1', params: { ...LOOKS['stylised-v1'].params, normalMipBias: 1, colourMipBias: 3 } };

/** The names of the functions a source defines (GLSL `type name(` at line start, WGSL `fn name(`). */
const glslFunctions = (s: string): Set<string> => new Set([...s.matchAll(/^(?:vec[234]|float|bool|int|uint|Shaded|void) (\w+)\(/gm)].map((m) => m[1]));
const wgslFunctions = (s: string): Set<string> => new Set([...s.matchAll(/^fn (\w+)\(/gm)].map((m) => m[1]));

describe('lit shader sources', () => {
  it('sample the normal texture with normalMipBias and the coarse base colour with colourMipBias, each its own constant', () => {
    const glsl = litFragmentGlsl({ look: 'stylised-v1', layout: 'pms1', masked: false, pass: 'capture' }, SPLIT);
    expect(glsl).toContain('const float normalMipBias = 1.0;');
    expect(glsl).toContain('const float colourMipBias = 3.0;');
    expect(glsl).toContain('texture(u_t1, v_uv, normalMipBias)');
    expect(glsl).toContain('texture(u_t0, v_uv, colourMipBias)');
    const wgsl = litModuleWgsl({ look: 'stylised-v1', layout: 'pms1', masked: false, pass: 'capture' }, SPLIT);
    expect(wgsl).toContain('const normalMipBias: f32 = 1.0;');
    expect(wgsl).toContain('const colourMipBias: f32 = 3.0;');
    expect(wgsl).toContain('textureSampleBias(t1, samp, v.uv, normalMipBias)');
    expect(wgsl).toContain('textureSampleBias(t0, samp, v.uv, colourMipBias)');
    // The realistic look carries no normalMipBias: it adds 0, and it reads no coarse colour at all.
    const realistic = litFragmentGlsl({ look: 'realistic-v1', layout: 'pms1', masked: false, pass: 'capture' });
    expect(realistic).toContain('const float normalMipBias = 0.0;');
    expect(realistic).not.toContain('coarseTexel');
  });

  it('the water path samples both wave places with normalMipBias, never colourMipBias, on both APIs', () => {
    const glsl = waterFragmentGlsl({ look: 'stylised-v1', pass: 'capture' }, SPLIT);
    expect(glsl).toContain('const float normalMipBias = 1.0;');
    expect(glsl).toContain('texture(u_t1, uvs.xy, normalMipBias)');
    expect(glsl).toContain('texture(u_t1, uvs.zw, normalMipBias)');
    expect(glsl).not.toMatch(/texture\([^)]*colourMipBias\)/);
    const wgsl = waterModuleWgsl({ look: 'stylised-v1', pass: 'capture' }, SPLIT);
    expect(wgsl).toContain('const normalMipBias: f32 = 1.0;');
    expect(wgsl).toContain('textureSampleBias(t1, samp, uvs.xy, normalMipBias)');
    expect(wgsl).toContain('textureSampleBias(t1, samp, uvs.zw, normalMipBias)');
    expect(wgsl).not.toMatch(/textureSample\w*\([^)]*colourMipBias\)/);
  });

  it('the GLSL and WGSL ports define the same functions, in both looks, layouts and passes, and so does the sky', () => {
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      for (const layout of ['pms1', 'terrain'] as const) {
        for (const pass of ['capture', 'present'] as const) {
          const gl = glslFunctions(litFragmentGlsl({ look, layout, masked: true, pass }));
          const gpu = wgslFunctions(litModuleWgsl({ look, layout, masked: true, pass }));
          // WGSL has a built-in saturate; the entry points are named by each language's convention; the WGSL module also
          // holds the vertex stage (`vs` and its helpers), which WebGL2 keeps in a source of its own.
          gl.delete('saturate');
          gl.delete('main');
          for (const name of ['fs', 'vs', 'place', 'turned']) gpu.delete(name);
          expect([look, layout, pass, [...gl].sort()]).toEqual([look, layout, pass, [...gpu].sort()]);
        }
      }
      // The water path: the same terms in both languages.
      const glWater = glslFunctions(waterFragmentGlsl({ look, pass: 'capture' }));
      const gpuWater = wgslFunctions(waterModuleWgsl({ look, pass: 'capture' }));
      glWater.delete('saturate');
      glWater.delete('main');
      for (const name of ['fs', 'vs', 'place', 'turned']) gpuWater.delete(name);
      expect([look, 'water', [...glWater].sort()]).toEqual([look, 'water', [...gpuWater].sort()]);
      for (const name of ['waterUv', 'waterNormal', 'waterColor', 'waterBodyLight', 'waterGlint', 'lookFogAmount', 'schlick']) expect([look, name, glWater.has(name)]).toEqual([look, name, true]);
      const glSky = glslFunctions(skyFragmentGlsl(look, 'capture'));
      const gpuSky = wgslFunctions(skyModuleWgsl(look, 'capture'));
      glSky.delete('saturate');
      glSky.delete('main');
      gpuSky.delete('fs');
      gpuSky.delete('vs');
      expect([...glSky].sort()).toEqual([...gpuSky].sort());
    }
  });

  it('every function either port defines is named after the function it ports, or is one of the named helpers', () => {
    expect(LIT_RULES.has('shadowReceive') && LIT_RULES.has('sunVisibilityOf')).toBe(true);
    const named = new Set([...Object.keys(materials), ...LIT_RULES, ...Object.keys(HELPERS)]);
    const sources: string[] = [];
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      for (const layout of ['pms1', 'terrain'] as const) sources.push(litFragmentGlsl({ look, layout, masked: true, pass: 'capture' }));
      sources.push(skyFragmentGlsl(look, 'capture'), waterFragmentGlsl({ look, pass: 'capture' }));
    }
    const gl = new Set(sources.flatMap((s) => [...glslFunctions(s)]));
    expect([...gl].filter((name) => !named.has(name))).toEqual([]);
    const gpuSources: string[] = [];
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      for (const layout of ['pms1', 'terrain'] as const) gpuSources.push(litModuleWgsl({ look, layout, masked: true, pass: 'capture' }));
      gpuSources.push(skyModuleWgsl(look, 'capture'), waterModuleWgsl({ look, pass: 'capture' }));
    }
    const gpu = new Set(gpuSources.flatMap((s) => [...wgslFunctions(s)]));
    // The WGSL module also holds its entry points and the vertex stage, which the GLSL port keeps in a source of its own.
    for (const name of ['fs', 'vs', 'place', 'turned']) gpu.delete(name);
    expect([...gpu].filter((name) => !named.has(name))).toEqual([]);
    // The list holds no name that is a port after all, and none that no shader defines.
    expect(Object.keys(HELPERS).filter((name) => name in materials || LIT_RULES.has(name))).toEqual([]);
    expect(Object.keys(HELPERS).filter((name) => !gl.has(name) && !gpu.has(name))).toEqual([]);
  });

  it('every parameter of both looks is read by a shader, carried by the frame, or set on the sampler', () => {
    for (const look of [LOOKS['realistic-v1'], LOOKS['stylised-v1']]) {
      const where = accounted(look);
      expect(Object.entries(where).filter(([, w]) => w === 'unread')).toEqual([]);
      // The look's own sun, sky, fog and exposure are never constants of a shader: the frame carries what is drawn.
      for (const name of ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground', 'exposure', 'fogDensity', 'fogHeightFalloff']) expect(where[name]).toBe('frame');
      expect(lookConstants(look).map((c) => c.name)).not.toContain('exposure');
    }
  });
});
