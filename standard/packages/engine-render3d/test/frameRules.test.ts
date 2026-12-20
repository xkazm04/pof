/**
 * `frameViolation`: the frame rules every executor applies before it draws (the plan's Review Focus 2 among them).
 * Each rule has a frame that breaks it alone, so removing the rule from `frameRules.ts` fails its case here.
 */
import { describe, expect, it } from 'vitest';
import { LOOKS, LOOK_IDS, lookHash, SHADING_RULES_REVISION } from '@pof-std/engine-materials';
import {
  ROW_PART, frameViolation, identity, ortho, type DebugOutput, type FrameLighting, type FrameRequest, type FrameShadow,
} from '../src/index.ts';

const LIMITS = { maxTextureSize: 4096 };

const lighting = (look: FrameLighting['look'] = 'realistic-v1'): FrameLighting => ({
  look, lookHash: lookHash(LOOKS[look]),
  sunDirection: [0, 0.6, 0.8], sunRadiance: [3, 2.5, 2], skyZenith: [0.25, 0.5, 1], skyHorizon: [0.75, 1, 1.25], ground: [0.5, 0.25, 0.125],
  fogDensity: 0.001, fogHeightFalloff: 0.004, exposure: 0.25,
});
const shadow = (): FrameShadow => ({
  viewProjection: ortho(-32, 32, -32, 32, 1, 200), mapSize: 1024, texelWorld: 0.0625, depthBias: 0.05, normalBias: 0.03, fadeStart: 0.75,
  draw: { handles: Uint32Array.of(9, 8), lods: Uint8Array.of(0, 1), parts: Uint16Array.of(ROW_PART, 1) },
});
const base = (): FrameRequest => ({
  frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false,
});
const lit = (): FrameRequest => ({ ...base(), lighting: lighting(), shadow: shadow() });
const hex = (n: number): string => `0x${n.toString(16).padStart(8, '0')}`;

describe('frameViolation', () => {
  it('accepts an unlit frame, a lit one in each look, a lit one with a shadow, and every debug output', () => {
    expect(frameViolation(base(), LIMITS)).toBeUndefined();
    for (const look of LOOK_IDS) expect(frameViolation({ ...base(), lighting: lighting(look) }, LIMITS)).toBeUndefined();
    expect(frameViolation(lit(), LIMITS)).toBeUndefined();
    expect(frameViolation({ ...base(), draw: { handles: Uint32Array.of(1, 1), lods: Uint8Array.of(0, 9) } }, LIMITS)).toBeUndefined();
    const outputs: DebugOutput[] = [{ kind: 'role', role: 'orm' }, { kind: 'normal' }, { kind: 'visibility' }, { kind: 'ambient' }, { kind: 'roughness' }, { kind: 'radiance', max: 4 }];
    for (const debugOutput of outputs) expect(frameViolation({ ...lit(), debugOutput }, LIMITS), debugOutput.kind).toBeUndefined();
    // A stored texture role needs no lighting: it is version 2's output.
    expect(frameViolation({ ...base(), debugOutput: { kind: 'role', role: 'light' } }, LIMITS)).toBeUndefined();
  });

  it('refuses a viewport side that is not an integer in 1..maxTextureSize, in the words every executor used before', () => {
    for (const [width, height] of [[0, 64], [64, 0], [64.5, 64], [4097, 64], [64, 4097], [-1, 64], [Number.NaN, 64], [64, Infinity]]) {
      expect(frameViolation({ ...base(), viewport: { width, height } }, LIMITS)).toBe(`viewport ${width}x${height} is outside 1..4096`);
    }
    expect(frameViolation({ ...base(), viewport: { width: 4096, height: 1 } }, LIMITS)).toBeUndefined();
  });

  it('refuses a look id it was not built with, naming the id, the looks it has and the frame\'s hash', () => {
    const f: FrameRequest = { ...base(), lighting: { ...lighting(), look: 'realistic-v9' as FrameLighting['look'], lookHash: 0x1234abcd } };
    expect(frameViolation(f, LIMITS)).toBe(
      'look \'realistic-v9\' is not a look this executor was built with (it has realistic-v1, stylised-v1): the frame names hash 0x1234abcd and this executor has none for that id',
    );
  });

  it('refuses a look whose hash differs from the one this build computes, naming the id and both hashes', () => {
    for (const look of LOOK_IDS) {
      const own = lookHash(LOOKS[look]);
      const other = (own ^ 1) >>> 0;
      const f: FrameRequest = { ...base(), lighting: { ...lighting(look), lookHash: other } };
      expect(frameViolation(f, LIMITS)).toBe(`look '${look}' is not the definition this executor was built with: the frame names hash ${hex(other)}, this executor has ${hex(own)} under shading rules revision ${SHADING_RULES_REVISION}`);
    }
    // The other look's hash is a wrong hash too: an id never vouches for another definition.
    const crossed: FrameRequest = { ...base(), lighting: { ...lighting('realistic-v1'), lookHash: lookHash(LOOKS['stylised-v1']) } };
    expect(frameViolation(crossed, LIMITS)).toMatch(/^look 'realistic-v1' is not the definition/);
  });

  it('refuses a frame built under other shading rules, naming the revision the frame\'s hash belongs to and this build\'s', () => {
    expect(SHADING_RULES_REVISION).toBeGreaterThan(1);
    for (const look of LOOK_IDS) {
      const earlier = lookHash(LOOKS[look], 1);
      const f: FrameRequest = { ...base(), lighting: { ...lighting(look), lookHash: earlier } };
      expect(frameViolation(f, LIMITS)).toBe(
        `look '${look}' is not the definition this executor was built with: the frame names hash ${hex(earlier)}, which is this look under shading rules revision 1, this executor has ${hex(lookHash(LOOKS[look]))} under shading rules revision ${SHADING_RULES_REVISION}`,
      );
    }
  });

  it('refuses a shadow block without a lighting block', () => {
    expect(frameViolation({ ...base(), shadow: shadow() }, LIMITS)).toBe('shadow needs lighting: the frame has a shadow block and no lighting block');
  });

  it('refuses a sun direction that is not a unit vector within 0.001', () => {
    for (const sunDirection of [[0, 0, 0], [0, 0.6, 0.81], [0, 2, 0], [0, 0.599, 0.799]] as const) {
      expect(frameViolation({ ...base(), lighting: { ...lighting(), sunDirection } }, LIMITS)).toMatch(/^lighting\.sunDirection must be a unit vector \(its length within 0\.001 of 1\): its length is /);
    }
    for (const sunDirection of [[0, 0.6, 0.8005], [0, 0, 1], [0, -1, 0]] as const) {
      expect(frameViolation({ ...base(), lighting: { ...lighting(), sunDirection } }, LIMITS)).toBeUndefined();
    }
  });

  it('holds frame and tick to integers a u32 holds, and alpha to a finite number in 0..1', () => {
    for (const bad of [-1, 1.5, 2 ** 32, Number.NaN, Infinity]) {
      expect(frameViolation({ ...base(), frame: bad }, LIMITS), String(bad)).toBe('frame must be an integer in 0..4294967295');
      expect(frameViolation({ ...base(), tick: bad }, LIMITS), String(bad)).toBe('tick must be an integer in 0..4294967295');
    }
    for (const bad of [-0.01, 1.01, Number.NaN, -Infinity, 1e39]) expect(frameViolation({ ...base(), alpha: bad }, LIMITS), String(bad)).toBe('alpha must be a finite number in 0..1');
    for (const fine of [0, 0.5, 1]) expect(frameViolation({ ...base(), alpha: fine, frame: 2 ** 32 - 1, tick: 0 }, LIMITS)).toBeUndefined();
  });

  it('compares every bound as float32, the width the boundary carries: a value that rounds onto a bound there is refused here too', () => {
    // 1 - 1e-9 is below 1 as a double and exactly 1 as a float32.
    expect(Math.fround(1 - 1e-9)).toBe(1);
    expect(frameViolation({ ...lit(), shadow: { ...shadow(), fadeStart: 1 - 1e-9 } }, LIMITS)).toBe('shadow.fadeStart must be at least 0 and below 1');
    // 1e-50 is above 0 as a double and exactly 0 as a float32.
    expect(frameViolation({ ...lit(), debugOutput: { kind: 'radiance', max: 1e-50 } }, LIMITS)).toBe('debugOutput.max must be a finite number above 0');
    expect(frameViolation({ ...lit(), shadow: { ...shadow(), texelWorld: 1e-50 } }, LIMITS)).toBe('shadow.texelWorld must be above 0');
    // 1 + 1e-9 is 1 as a float32: an alpha a kernel would read as 1 is accepted.
    expect(frameViolation({ ...base(), alpha: 1 + 1e-9 }, LIMITS)).toBeUndefined();
  });

  it('refuses a shadow projection that is not affine, and a texel size that is not the projection\'s width over the map size within 1 %', () => {
    const perspectiveLike = shadow();
    perspectiveLike.viewProjection[11] = -1;
    expect(frameViolation({ ...lit(), shadow: perspectiveLike }, LIMITS)).toBe('shadow.viewProjection must be affine: its bottom row must be 0, 0, 0, 1 within 0.000001');
    const scaled = shadow();
    scaled.viewProjection[15] = 2;
    expect(frameViolation({ ...lit(), shadow: scaled }, LIMITS)).toMatch(/^shadow\.viewProjection must be affine/);
    // Each entry of the bottom row is held on its own, to within 0.000001.
    for (const [entry, rest] of [[3, 0], [7, 0], [11, 0], [15, 1]] as const) {
      const off = shadow();
      off.viewProjection[entry] = rest + 2e-6;
      expect(frameViolation({ ...lit(), shadow: off }, LIMITS), `entry ${entry}`).toMatch(/^shadow\.viewProjection must be affine/);
      const within = shadow();
      within.viewProjection[entry] = rest + (entry === 15 ? 0 : 5e-7);
      expect(frameViolation({ ...lit(), shadow: within }, LIMITS), `entry ${entry}`).toBeUndefined();
    }
    // ortho(-32, 32, ...) is 64 m wide: 1024 texels of 0.0625 m.
    for (const texelWorld of [0.0625 * 1.02, 0.0625 * 0.98, 0.125]) {
      expect(frameViolation({ ...lit(), shadow: { ...shadow(), texelWorld } }, LIMITS)).toBe(`shadow.texelWorld must be the projection's width over mapSize within 1 %: that is 0.0625, not ${texelWorld}`);
    }
    for (const texelWorld of [0.0625 * 1.009, 0.0625 * 0.991]) expect(frameViolation({ ...lit(), shadow: { ...shadow(), texelWorld } }, LIMITS)).toBeUndefined();
    expect(frameViolation({ ...lit(), shadow: { ...shadow(), mapSize: 512, texelWorld: 0.125 } }, LIMITS)).toBeUndefined();
  });

  it('refuses a shadow projection with no width, and one whose height is not its width within 1 %: the map is square', () => {
    // An x row of zero spans an infinite width, which no texel size could be held against.
    const flat = shadow();
    flat.viewProjection[0] = 0;
    for (const texelWorld of [0.0625, 1, 1e6]) {
      expect(frameViolation({ ...lit(), shadow: { ...flat, texelWorld } }, LIMITS), String(texelWorld)).toBe('shadow.viewProjection must span a finite width above 0: its x row has no length');
    }
    // An x row so short that the width overflows float32 is refused like the infinite one.
    const vast = shadow();
    vast.viewProjection[0] = 1e-45;
    expect(frameViolation({ ...lit(), shadow: { ...vast, texelWorld: 1e30 } }, LIMITS)).toBe('shadow.viewProjection must span a finite width above 0: its x row has no length');
    // 64 m wide and 32 m high: the texel size agrees with the width, and the map is still not square.
    const wide = { ...shadow(), viewProjection: ortho(-32, 32, -16, 16, 1, 200) };
    expect(frameViolation({ ...lit(), shadow: wide }, LIMITS)).toBe('shadow.viewProjection must be square: its height is 32, not its width 64 within 1 %');
    const noHeight = shadow();
    noHeight.viewProjection[5] = 0;
    expect(frameViolation({ ...lit(), shadow: noHeight }, LIMITS)).toBe('shadow.viewProjection must be square: its height is Infinity, not its width 64 within 1 %');
    for (const height of [64 * 1.02, 64 * 0.98]) {
      const off = { ...shadow(), viewProjection: ortho(-32, 32, -height / 2, height / 2, 1, 200) };
      expect(frameViolation({ ...lit(), shadow: off }, LIMITS), String(height)).toMatch(/^shadow\.viewProjection must be square: its height is /);
    }
    for (const height of [64 * 1.009, 64 * 0.991]) {
      const within = { ...shadow(), viewProjection: ortho(-32, 32, -height / 2, height / 2, 1, 200) };
      expect(frameViolation({ ...lit(), shadow: within }, LIMITS), String(height)).toBeUndefined();
    }
    // Both extents are measured along the row, whichever way the light is turned: a quarter turn about the light's axis keeps a square map square.
    const turned = shadow();
    [turned.viewProjection[0], turned.viewProjection[4], turned.viewProjection[1], turned.viewProjection[5]] = [0, 2 / 64, -2 / 64, 0];
    expect(frameViolation({ ...lit(), shadow: turned }, LIMITS)).toBeUndefined();
    // The width comes before the square rule, and the square rule before the texel size.
    expect(frameViolation({ ...lit(), shadow: { ...wide, texelWorld: 5 } }, LIMITS)).toMatch(/^shadow\.viewProjection must be square/);
    expect(frameViolation({ ...lit(), shadow: { ...flat, viewProjection: Float32Array.from(flat.viewProjection, (v, i) => (i === 5 ? 0 : v)) } }, LIMITS)).toMatch(/must span a finite width/);
  });

  it('checks every lighting number finite before the sun\'s length, and every shadow float finite before any bound, in the order the contract states', () => {
    const l = (over: object): FrameRequest => ({ ...base(), lighting: { ...lighting(), ...over } });
    // A sun that is not unit AND a later field that is not finite: the finite rule answers.
    expect(frameViolation(l({ sunDirection: [0, 2, 0], exposure: Number.NaN }), LIMITS)).toBe('lighting.exposure must be finite');
    expect(frameViolation(l({ sunDirection: [0, 2, 0], ground: [0, Infinity, 0] }), LIMITS)).toBe('lighting.ground must be three finite numbers');
    expect(frameViolation(l({ skyZenith: [Number.NaN, 0, 0], sunRadiance: [Number.NaN, 0, 0] }), LIMITS)).toBe('lighting.sunRadiance must be three finite numbers');
    const s = (over: Partial<FrameShadow>): FrameRequest => ({ ...lit(), shadow: { ...shadow(), ...over } });
    // A map size out of range AND a float that is not finite: the map size is checked first; a bound AND a later non-finite float: the finite rule.
    expect(frameViolation(s({ mapSize: 0, fadeStart: Number.NaN }), LIMITS)).toBe('shadow.mapSize must be an integer in 1..4096');
    expect(frameViolation(s({ texelWorld: -1, fadeStart: Number.NaN }), LIMITS)).toBe('shadow.fadeStart must be finite');
    expect(frameViolation(s({ depthBias: -1, fadeStart: 2 }), LIMITS)).toBe('shadow.depthBias must be at least 0');
    expect(frameViolation(s({ fadeStart: 2, texelWorld: 5 }), LIMITS)).toBe('shadow.fadeStart must be at least 0 and below 1');
  });

  it('refuses a number that is not finite as float32, anywhere in the frame', () => {
    const broken: [string, (f: FrameRequest) => void][] = [
      ['alpha', (f) => { f.alpha = Number.NaN; }],
      ['view', (f) => { f.view = identity(); f.view[5] = Infinity; }],
      ['projection', (f) => { f.projection[10] = Number.NaN; }],
      ['lighting.sunDirection', (f) => { f.lighting!.sunDirection = [0, Number.NaN, 1]; }],
      ['lighting.sunRadiance', (f) => { f.lighting!.sunRadiance = [1, 1e39, 1]; }],
      ['lighting.skyZenith', (f) => { f.lighting!.skyZenith = [Infinity, 0, 0]; }],
      ['lighting.skyHorizon', (f) => { f.lighting!.skyHorizon = [0, 0, -Infinity]; }],
      ['lighting.ground', (f) => { f.lighting!.ground = [0, Number.NaN, 0]; }],
      ['lighting.fogDensity', (f) => { f.lighting!.fogDensity = Infinity; }],
      ['lighting.fogHeightFalloff', (f) => { f.lighting!.fogHeightFalloff = Number.NaN; }],
      ['lighting.exposure', (f) => { f.lighting!.exposure = 1e39; }],
      ['shadow.viewProjection', (f) => { f.shadow!.viewProjection[3] = Number.NaN; }],
      ['shadow.texelWorld', (f) => { f.shadow!.texelWorld = Infinity; }],
      ['shadow.depthBias', (f) => { f.shadow!.depthBias = Number.NaN; }],
      ['shadow.normalBias', (f) => { f.shadow!.normalBias = Infinity; }],
      ['shadow.fadeStart', (f) => { f.shadow!.fadeStart = Number.NaN; }],
    ];
    for (const [field, edit] of broken) {
      const f = lit();
      edit(f);
      const why = frameViolation(f, LIMITS);
      expect(why, field).toBeDefined();
      expect(why!.startsWith(field), `${field}: ${why}`).toBe(true);
    }
  });

  it('refuses a list whose arrays differ in length: the locked draw list and the caster list', () => {
    expect(frameViolation({ ...base(), draw: { handles: new Uint32Array(2), lods: new Uint8Array(3) } }, LIMITS)).toBe('draw list handles and lods disagree');
    const s = shadow();
    for (const draw of [{ ...s.draw, lods: new Uint8Array(1) }, { ...s.draw, parts: new Uint16Array(3) }, { ...s.draw, handles: new Uint32Array(0) }]) {
      expect(frameViolation({ ...lit(), shadow: { ...s, draw } }, LIMITS)).toBe('shadow caster list handles, lods and parts disagree');
    }
  });

  it('holds each shadow field to its bounds', () => {
    const cases: [Partial<FrameShadow>, string | undefined][] = [
      [{ mapSize: 0 }, 'shadow.mapSize must be an integer in 1..4096'],
      [{ mapSize: 4097 }, 'shadow.mapSize must be an integer in 1..4096'],
      [{ mapSize: 512.5 }, 'shadow.mapSize must be an integer in 1..4096'],
      [{ mapSize: 4096, texelWorld: 64 / 4096 }, undefined],
      [{ mapSize: 1, texelWorld: 64 }, undefined],
      [{ texelWorld: 0 }, 'shadow.texelWorld must be above 0'],
      [{ texelWorld: -0.1 }, 'shadow.texelWorld must be above 0'],
      [{ depthBias: -0.01 }, 'shadow.depthBias must be at least 0'],
      [{ depthBias: 0 }, undefined],
      [{ normalBias: -1 }, 'shadow.normalBias must be at least 0'],
      [{ normalBias: 0 }, undefined],
      [{ fadeStart: -0.1 }, 'shadow.fadeStart must be at least 0 and below 1'],
      [{ fadeStart: 1 }, 'shadow.fadeStart must be at least 0 and below 1'],
      [{ fadeStart: 0 }, undefined],
      [{ fadeStart: 0.999 }, undefined],
    ];
    for (const [over, want] of cases) expect(frameViolation({ ...lit(), shadow: { ...shadow(), ...over } }, LIMITS), JSON.stringify(over)).toBe(want);
  });

  it('holds the debug output to its rules: a known kind and role, a radiance range above 0, and lighting for every output but a role', () => {
    expect(frameViolation({ ...lit(), debugOutput: { kind: 'depth' } as unknown as DebugOutput }, LIMITS)).toBe('debugOutput.kind must be one of role, normal, visibility, ambient, roughness, radiance');
    expect(frameViolation({ ...lit(), debugOutput: { kind: 'role', role: 'albedo' } as unknown as DebugOutput }, LIMITS)).toBe('debugOutput.role must be one of baseColor, normal, orm, emissive, light');
    for (const max of [0, -1, Number.NaN, Infinity]) {
      expect(frameViolation({ ...lit(), debugOutput: { kind: 'radiance', max } }, LIMITS)).toBe('debugOutput.max must be a finite number above 0');
    }
    for (const kind of ['normal', 'visibility', 'ambient', 'roughness'] as const) {
      expect(frameViolation({ ...base(), debugOutput: { kind } }, LIMITS)).toBe(`debugOutput '${kind}' needs lighting: it is an output of the lit path`);
    }
    expect(frameViolation({ ...base(), debugOutput: { kind: 'radiance', max: 1 } }, LIMITS)).toBe('debugOutput \'radiance\' needs lighting: it is an output of the lit path');
  });

  it('answers the first broken rule in its stated order: viewport, then numbers, then lists, then the debug output, then the look, then the shadow', () => {
    const all = lit();
    all.viewport = { width: 0, height: 64 };
    all.alpha = Number.NaN;
    all.draw = { handles: new Uint32Array(1), lods: new Uint8Array(2) };
    all.debugOutput = { kind: 'radiance', max: 0 };
    all.lighting = { ...all.lighting!, lookHash: 1 };
    all.shadow = { ...all.shadow!, fadeStart: 2 };
    const steps = [/^viewport /, /^alpha /, /^draw list /, /^debugOutput\.max /, /^look '/, /^shadow\.fadeStart /];
    const fixes: ((f: FrameRequest) => void)[] = [
      (f) => { f.viewport = { width: 64, height: 64 }; },
      (f) => { f.alpha = 0; },
      (f) => { delete f.draw; },
      (f) => { delete f.debugOutput; },
      (f) => { f.lighting = lighting(); },
      (f) => { f.shadow = shadow(); },
    ];
    steps.forEach((want, i) => {
      expect(frameViolation(all, LIMITS)).toMatch(want);
      fixes[i](all);
    });
    expect(frameViolation(all, LIMITS)).toBeUndefined();
  });

  it('answers malformed for a frame that is not shaped as its type says, and never throws', () => {
    const cases: unknown[] = [
      null, 7, {}, { ...base(), viewport: undefined }, { ...base(), view: [1, 2, 3] }, { ...lit(), lighting: 5 }, { ...lit(), shadow: { mapSize: 4 } },
      { ...lit(), lighting: { ...lighting(), sunRadiance: 'bright' } }, { ...base(), draw: {} },
    ];
    for (const c of cases) {
      let why: string | undefined;
      expect(() => { why = frameViolation(c as FrameRequest, LIMITS); }).not.toThrow();
      expect(why, JSON.stringify(c)).toMatch(/^malformed: /);
    }
  });
});
