/**
 * The lit shader sources of both backends, read as text: what no frame can show. The stylised look's two mip biases
 * are both 2, so no capture tells them apart; the sources must still sample the normal texture with `normalMipBias`
 * and the coarse base colour with `colourMipBias`, each a constant taken from the look by name. And the two ports must
 * define the same terms, so a term added to one language is not missing from the other.
 */
import { describe, expect, it } from 'vitest';
import { LOOKS, type StylisedLook } from '@pof-std/engine-materials';
import { litFragmentGlsl, skyFragmentGlsl } from '../src/gl/litShaders.ts';
import { litModuleWgsl, skyModuleWgsl } from '../src/gpu/litShaders.ts';
import { accounted, lookConstants } from '../src/lit/lookConstants.ts';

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
      const glSky = glslFunctions(skyFragmentGlsl(look, 'capture'));
      const gpuSky = wgslFunctions(skyModuleWgsl(look, 'capture'));
      glSky.delete('saturate');
      glSky.delete('main');
      gpuSky.delete('fs');
      gpuSky.delete('vs');
      expect([...glSky].sort()).toEqual([...gpuSky].sort());
    }
  });

  it('every parameter of both looks is read by a shader, carried by the frame, set on the sampler or left to the water path', () => {
    for (const look of [LOOKS['realistic-v1'], LOOKS['stylised-v1']]) {
      const where = accounted(look);
      expect(Object.entries(where).filter(([, w]) => w === 'unread')).toEqual([]);
      // The look's own sun, sky, fog and exposure are never constants of a shader: the frame carries what is drawn.
      for (const name of ['sunDirection', 'sunRadiance', 'skyZenith', 'skyHorizon', 'ground', 'exposure', 'fogDensity', 'fogHeightFalloff']) expect(where[name]).toBe('frame');
      expect(lookConstants(look).map((c) => c.name)).not.toContain('exposure');
    }
  });
});
