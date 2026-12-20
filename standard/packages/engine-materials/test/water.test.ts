/** `waterColor` on the round fixtures, every number worked out by hand, then the properties the river needs. */
import { describe, expect, it } from 'vitest';
import { applyFog, fogColor, hemisphereAmbient, LOOK_IDS, LOOKS, lookFogAmount, referenceLight, waterBodyLight, waterColor, waterGlint, type Vec3 } from '../src/index.ts';
import { closeTo, lumaOf, PLAIN_LIGHT, PLAIN_REALISTIC, PLAIN_STYLISED } from './fixtures.ts';

const UP: Vec3 = [0, 1, 0];

describe('the water terms on the round fixtures', () => {
  it('the body light is the diffuse light of the look', () => {
    // Realistic: sun 2 x N.L 1 plus the ambient facing up (0.3, 0.3, 1).
    closeTo(waterBodyLight(PLAIN_REALISTIC, PLAIN_LIGHT, UP), [2.3, 2.3, 3], 12);
    closeTo(waterBodyLight(PLAIN_REALISTIC, { ...PLAIN_LIGHT, sunVisibility: 0 }, UP), [0.3, 0.3, 1], 12);
    // Stylised: sun 2 x the top band 1, plus the shade light facing up (0.237635, 0.32527, 0.85054) x the sky tone 1.
    closeTo(waterBodyLight(PLAIN_STYLISED, PLAIN_LIGHT, UP), [2.237635, 2.32527, 2.85054], 9);
    closeTo(waterBodyLight(PLAIN_STYLISED, { ...PLAIN_LIGHT, sunVisibility: 0 }, UP), [0.237635, 0.32527, 0.85054], 9);
    // A wave tilted to N.L = 0.25. Realistic: sun 0.5 plus the hemisphere at y = 0.25 (0.35625, 0.31875, 0.625).
    const tilted: Vec3 = [Math.sqrt(1 - 0.0625), 0.25, 0];
    closeTo(waterBodyLight(PLAIN_REALISTIC, PLAIN_LIGHT, tilted), [0.85625, 0.81875, 1.125], 12);
    // Stylised: the mid band 0.5 gives sun 1. That hemisphere has luma 0.34883375; halfway to luma x (0.5, 1, 2) is
    // (0.2653334375, 0.333791875, 0.66133375); y = 0.25 is above the plain step, so the sky tone 1.
    closeTo(waterBodyLight(PLAIN_STYLISED, PLAIN_LIGHT, tilted), [1.2653334375, 1.333791875, 1.66133375], 9);
  });

  it('the glint is the sun lobe by Fresnel in the realistic look and a drawn disc in the stylised one', () => {
    // Realistic, everything aligned, water roughness 0.5: Fresnel 0.02 x lobe 4 x N.L 1 x sun 2.
    closeTo(waterGlint(PLAIN_REALISTIC, PLAIN_LIGHT, UP, UP), [0.16, 0.16, 0.16], 12);
    // Sun and camera 36.87 degrees either side of the normal: N.L = N.V = V.H = 0.8, N.H = 1. D = 16;
    // visibility 0.5 / mix(1.28, 1.6, 0.25) = 0.5 / 1.36; lobe x N.L = 16 x 0.5 / 1.36 x 0.8 = 4.7058824;
    // Fresnel 0.02 + 0.98 x 0.2^5 = 0.0203136; sun 2: 0.1911868.
    const slanted = { ...PLAIN_LIGHT, sunDirection: [0.6, 0.8, 0] as const };
    closeTo(waterGlint(PLAIN_REALISTIC, slanted, UP, [-0.6, 0.8, 0]), [0.1911868, 0.1911868, 0.1911868], 7);
    // Stylised: strength 1 x the disc (N.H = 1 is inside the edge 0.9) x sun 2; off the disc, nothing.
    closeTo(waterGlint(PLAIN_STYLISED, PLAIN_LIGHT, UP, UP), [2, 2, 2], 12);
    closeTo(waterGlint(PLAIN_STYLISED, slanted, UP, [-0.6, 0.8, 0]), [2, 2, 2], 12);
    closeTo(waterGlint(PLAIN_STYLISED, slanted, UP, [0.6, 0.8, 0]), [0, 0, 0], 12); // H is the sun direction: N.H = 0.8
    // Both are gone without sun visibility.
    for (const look of [PLAIN_REALISTIC, PLAIN_STYLISED]) closeTo(waterGlint(look, { ...PLAIN_LIGHT, sunVisibility: 0 }, UP, UP), [0, 0, 0], 12);
  });
});

describe('waterColor on the round fixtures', () => {
  it('at depth 0 is the shallow colour lit like a diffuse surface of the look, with no reflection and no glint', () => {
    // Realistic: shallow (0.4, 0.5, 0.6) under sun 2 and the ambient facing up (0.3, 0.3, 1): x (2.3, 2.3, 3).
    closeTo(waterColor(PLAIN_REALISTIC, 0, UP, PLAIN_LIGHT), [0.92, 1.15, 1.8], 12);
    // Stylised: the top band is 1, so the sun is 2; the shade light facing up is (0.237635, 0.32527, 0.85054)
    // (see the shade tests): x (2.237635, 2.32527, 2.85054).
    closeTo(waterColor(PLAIN_STYLISED, 0, UP, PLAIN_LIGHT), [0.895054, 1.162635, 1.710324], 9);
  });

  it('blends shallow to deep by exp(-extinction x depth) and fades the reflection in from the shore', () => {
    // Depth ln 2 at extinction 1: halfway, body colour (0.25, 0.35, 0.45). In shade the light is the ambient facing
    // up (0.3, 0.3, 1): body (0.075, 0.105, 0.45). Shore factor 1 - exp(-2 ln 2) = 0.75; Fresnel looking straight
    // down 0.02; the mirror direction is up, the sky there (0, 0, 1): mix(body, sky, 0.015).
    const shade = { ...PLAIN_LIGHT, sunVisibility: 0 };
    closeTo(waterColor(PLAIN_REALISTIC, Math.LN2, UP, shade), [0.073875, 0.103425, 0.45825], 12);
    // Stylised: the light in shade is (0.237635, 0.32527, 0.85054): body (0.05940875, 0.1138445, 0.382743);
    // x 0.985, plus 0.015 of the sky's blue.
    closeTo(waterColor(PLAIN_STYLISED, Math.LN2, UP, shade), [0.058517619, 0.112136833, 0.392001855], 9);
  });

  it('deep water in sun: the deep colour, the sky by Fresnel, and the sun glint of the look', () => {
    // Deep (0.1, 0.2, 0.3) x light (2.3, 2.3, 3) = (0.23, 0.46, 0.9); mix toward the sky (0, 0, 1) by 0.02:
    // (0.2254, 0.4508, 0.902). Realistic glint: Fresnel 0.02 x lobe 4 (roughness 0.5, aligned) x sun 2 = 0.16.
    closeTo(waterColor(PLAIN_REALISTIC, 1000, UP, PLAIN_LIGHT), [0.3854, 0.6108, 1.062], 9);
    // Stylised: deep x light (2.237635, 2.32527, 2.85054) = (0.2237635, 0.465054, 0.855162); x 0.98, plus 0.02 of the
    // sky: (0.21928823, 0.45575292, 0.85805876). Glint: accent strength 1 x the disc (N.H = 1 is inside the water
    // edge 0.9) x sun 2.
    closeTo(waterColor(PLAIN_STYLISED, 1000, UP, PLAIN_LIGHT), [2.21928823, 2.45575292, 2.85805876], 8);
  });

  it('a grazing view reflects the sky fully: Fresnel reaches 1, and on the horizon the reflection is the horizon colour, not the ground', () => {
    // View along the surface: N.V = 0, the mirror direction is the view reversed, on the horizon: the horizon (1, 1, 1).
    const grazing = { ...PLAIN_LIGHT, view: [1, 0, 0] as const, sunVisibility: 0 };
    closeTo(waterColor(PLAIN_REALISTIC, 1000, UP, grazing), [1, 1, 1], 9);
  });

  it('reflects the sky only: a wave that tilts the mirror direction below the horizon reflects the horizon colour', () => {
    // A view 10 degrees above the water and a wave tilted 8 degrees away from the camera: the mirror direction points
    // 6 degrees below the horizon, where the gradient is all ground. Fresnel at N.V = sin(2 degrees); the reflection is
    // the horizon (1, 1, 1), so the ground's brown (0.2, 0.1, 0) never shows on water.
    const e = (10 * Math.PI) / 180;
    const w = (8 * Math.PI) / 180;
    const view: Vec3 = [Math.cos(e), Math.sin(e), 0];
    const normal: Vec3 = [-Math.sin(w), Math.cos(w), 0];
    const light = { ...PLAIN_LIGHT, view, sunVisibility: 0 };
    const nDotV = Math.sin(e - w);
    const fresnel = 0.02 + 0.98 * (1 - nDotV) ** 5;
    const body = [0.1, 0.2, 0.3].map((c, i) => c * hemisphereAmbient(PLAIN_LIGHT, normal)[i]);
    closeTo(waterColor(PLAIN_REALISTIC, 1000, normal, light), body.map((b) => b * (1 - fresnel) + fresnel), 9);
  });

  it('is fogged like any surface', () => {
    const light = { ...PLAIN_LIGHT, fogDensity: 0.01, distance: 100, sunVisibility: 0 };
    for (const look of [PLAIN_REALISTIC, PLAIN_STYLISED]) {
      const clear = waterColor(look, Math.LN2, UP, { ...light, distance: 0 });
      closeTo(waterColor(look, Math.LN2, UP, light), applyFog(clear, fogColor(look, light), lookFogAmount(look, light)), 12);
    }
  });
});

describe.each(LOOK_IDS)('water in %s', (id) => {
  const look = LOOKS[id];
  const light = { ...referenceLight(look), view: [0, 0.5, Math.sqrt(0.75)] as const };

  it('gets darker from the shore to the deep, without a step', () => {
    let previous = lumaOf(waterColor(look, 0, UP, { ...light, sunVisibility: 0 }));
    for (let i = 1; i <= 400; i++) {
      const now = lumaOf(waterColor(look, i * 0.01, UP, { ...light, sunVisibility: 0 }));
      expect(Math.abs(now - previous)).toBeLessThan(previous * 0.05);
      previous = now;
    }
    const shore = lumaOf(waterColor(look, 0, UP, { ...light, sunVisibility: 0 }));
    expect(previous).toBeLessThan(shore * 0.9);
  });

  it('carries a sun glint where the mirror direction meets the sun, gone in shadow', () => {
    const sun = light.sunDirection;
    const mirrored = { ...light, view: [-sun[0], sun[1], -sun[2]] as const };
    const lit = lumaOf(waterColor(look, 3, UP, mirrored));
    const shadowed = lumaOf(waterColor(look, 3, UP, { ...mirrored, sunVisibility: 0 }));
    const offAxis = lumaOf(waterColor(look, 3, UP, light));
    expect(lit).toBeGreaterThan(offAxis * 2);
    expect(lit).toBeGreaterThan(shadowed * 3);
  });
});
