/**
 * The WGSL vertex shaders return their own output struct with an `@invariant` position (D6). PlayCanvas gives the
 * fragment a FragmentInput whose locations are the vertex `varying` lines' indices in declaration order, so the struct
 * must declare exactly those names at exactly those locations, and the entry must return it.
 */
import { describe, expect, it } from 'vitest';
import { glslOf, wgslOf } from '../src/shaders.ts';

describe('the shader sources', () => {
  it('GLSL reads every texture at high precision: PlayCanvas asks for it for every sampler type but this one', () => {
    expect(glslOf('pms1', false).fragment).toMatch(/precision highp sampler2D;[\s\S]*uniform sampler2D poof_t0;/);
  });

  for (const layout of ['pms1', 'terrain'] as const) {
    for (const ids of [false, true]) {
      it(`${layout} ${ids ? 'ids' : 'colour'}: WGSL returns PoofVertexOut, invariant, at the varyings' locations; GLSL declares invariant gl_Position`, () => {
        const v = wgslOf(layout, ids).vertex;
        const varyings = [...v.matchAll(/^varying\s+(?:@interpolate\([^)]*\)\s*)?(\w+)\s*:/gm)].map((m) => m[1]);
        expect(varyings.length).toBeGreaterThan(0);
        const struct = /struct PoofVertexOut \{([\s\S]*?)\};/.exec(v)?.[1] ?? '';
        const fields = [...struct.matchAll(/@location\((\d+)\)\s*(?:@interpolate\([^)]*\)\s*)?(\w+)\s*:/g)].map((m) => [Number(m[1]), m[2]]);
        expect(fields).toEqual(varyings.map((name, i) => [i, name]));
        expect(struct).toMatch(/@invariant @builtin\(position\) position: vec4f/);
        expect(v).toMatch(/fn vertexMain\(input: VertexInput\) -> PoofVertexOut/);
        expect(glslOf(layout, ids).vertex).toMatch(/^\s*invariant gl_Position;/m);
      });
    }
  }
});
