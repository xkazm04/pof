/** `waterColor` on the round fixtures, every number worked out by hand, then the properties the river needs. */
import { describe, expect, it } from 'vitest';
import { applyFog, fogColor, LOOK_IDS, LOOKS, lookFogAmount, referenceLight, waterColor, type Vec3 } from '../src/index.ts';
import { closeTo, lumaOf, PLAIN_LIGHT, PLAIN_REALISTIC, PLAIN_STYLISED } from './fixtures.ts';

const UP: Vec3 = [0, 1, 0];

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

  it('a grazing view reflects the sky fully: Fresnel reaches 1', () => {
    // View along the surface: N.V = 0, the mirror direction is the view reversed, on the horizon: half ground, half horizon.
    const grazing = { ...PLAIN_LIGHT, view: [1, 0, 0] as const, sunVisibility: 0 };
    closeTo(waterColor(PLAIN_REALISTIC, 1000, UP, grazing), [0.6, 0.55, 0.5], 9);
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
