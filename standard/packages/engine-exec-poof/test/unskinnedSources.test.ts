/**
 * Source identity of everything that does not skin, pinned with no GPU: every shader source the executor builds for the
 * `pms1` and `terrain` layouts, the unlit, lit, water, sky and shadow variants of both APIs in both looks, coverages and
 * passes, hashed (sha256) and held to `fixtures/unskinned-sources.json`. Those hashes were computed from the sources of
 * commit d3f0e0f1b, before skinning (character motion Task 10), so a skinned variant added beside these cannot have moved
 * a byte of them. A deliberate change to an unskinned shader changes a hash here: write the new hashes into the fixture
 * in the same commit and say why. Changed so far: the four unlit fragment shaders and the masked shadow one read their
 * textures at high precision (2026-12-23).
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LOOK_IDS } from '@pof-std/engine-materials';
import { SKY_VERTEX_GLSL, litFragmentGlsl, litVertexGlsl, skyFragmentGlsl } from '../src/gl/litShaders.ts';
import { PMS1_VERTEX_SHADER, TERRAIN_VERTEX_SHADER, unlitFragmentShader } from '../src/gl/shaders.ts';
import { shadowFragmentGlsl, shadowVertexGlsl } from '../src/gl/shadowPass.ts';
import { waterFragmentGlsl } from '../src/gl/waterShaders.ts';
import { litModuleWgsl, skyModuleWgsl } from '../src/gpu/litShaders.ts';
import { WGSL } from '../src/gpu/shaders.ts';
import { shadowModuleWgsl } from '../src/gpu/shadowPass.ts';
import { waterModuleWgsl } from '../src/gpu/waterShaders.ts';

const PINNED = JSON.parse(readFileSync(new URL('./fixtures/unskinned-sources.json', import.meta.url), 'utf8')) as { commit: string; hashes: Record<string, string> };

/** Every unskinned source, by name. */
function sources(): Record<string, string> {
  const out: Record<string, string> = {};
  const passes = ['capture', 'present'] as const;
  for (const l of ['pms1', 'terrain'] as const) {
    out[`gl unlit vs ${l}`] = l === 'pms1' ? PMS1_VERTEX_SHADER : TERRAIN_VERTEX_SHADER;
    out[`gl lit vs ${l}`] = litVertexGlsl(l);
    out[`gl shadow vs ${l}`] = shadowVertexGlsl(l);
    for (const masked of [false, true]) {
      out[`gpu shadow ${l} ${masked}`] = shadowModuleWgsl(l, masked);
      for (const p of passes) {
        for (const look of LOOK_IDS) {
          out[`gl lit fs ${look} ${l} ${masked} ${p}`] = litFragmentGlsl({ look, layout: l, masked, pass: p });
          out[`gpu lit ${look} ${l} ${masked} ${p}`] = litModuleWgsl({ look, layout: l, masked, pass: p });
        }
      }
    }
  }
  for (const masked of [false, true]) {
    out[`gl shadow fs ${masked}`] = shadowFragmentGlsl(masked);
    for (const p of passes) out[`gl unlit fs ${p} ${masked}`] = unlitFragmentShader(p, masked);
  }
  for (const p of passes) {
    for (const look of LOOK_IDS) {
      out[`gl water ${look} ${p}`] = waterFragmentGlsl({ look, pass: p });
      out[`gpu water ${look} ${p}`] = waterModuleWgsl({ look, pass: p });
      out[`gl sky ${look} ${p}`] = skyFragmentGlsl(look, p);
      out[`gpu sky ${look} ${p}`] = skyModuleWgsl(look, p);
    }
  }
  out['gl sky vs'] = SKY_VERTEX_GLSL;
  out['gpu unlit'] = WGSL;
  return out;
}

describe('the unskinned shader sources', () => {
  it('read every texture at high precision: WebGL2 lets a phone decode an sRGB texel to 8 linear bits otherwise', () => {
    const low = Object.entries(sources()).filter(([name, s]) => name.startsWith('gl ') && /uniform sampler2D/.test(s) && !/^precision highp sampler2D;$/m.test(s));
    expect(low.map(([name]) => name)).toEqual([]);
  });

  it(`hash as they did at ${PINNED.commit}, before skinning`, () => {
    const got = Object.fromEntries(Object.entries(sources()).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex')]));
    expect(Object.keys(got).length).toBe(66);
    expect(got).toEqual(PINNED.hashes);
  });
});
