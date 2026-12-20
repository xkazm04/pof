/** The last steps of a shaded point, the same in both looks: add the terms and the emissive, fog, display. */
import { toDisplay } from './display.ts';
import { applyFog, fogColor } from './fog.ts';
import type { LightInputs, ShadeResult, ShadeTerms } from './inputs.ts';
import type { LookDefinition } from './looks.ts';
import { add, type Vec3 } from './vec.ts';

/**
 * The emissive term: `reflected + emissive`. The surface's own radiance is added as it is: no light, occlusion or
 * sun visibility scales it, only the fog in front of it.
 */
export function addEmissive(reflected: Vec3, emissive: Vec3): Vec3 {
  return add(reflected, emissive);
}

/**
 * `lit = addEmissive(direct + ambient + specular, emissive)`, `linear = mix(lit, fogColor, terms.fog)`,
 * `display = toDisplay(linear, exposure)`.
 */
export function composeLit(look: LookDefinition, l: LightInputs, terms: ShadeTerms, emissive: Vec3): ShadeResult {
  const lit = addEmissive(add(add(terms.direct, terms.ambient), terms.specular), emissive);
  const linear = applyFog(lit, fogColor(look, l), terms.fog);
  return { linear, display: toDisplay(look, linear, l.exposure), terms };
}
