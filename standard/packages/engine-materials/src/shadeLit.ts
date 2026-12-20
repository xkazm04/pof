/** `shadeLit`: one shaded point in the look the definition names. */
import type { LightInputs, ShadeResult, SurfaceInputs } from './inputs.ts';
import type { LookDefinition } from './looks.ts';
import { shadeRealistic } from './realistic.ts';
import { shadeStylised } from './stylised.ts';

/**
 * Shades one point: `shadeStylised` for `stylised-v1`, `shadeRealistic` for `realistic-v1`. The two are separate
 * paths that share the sun and sky terms, the fog and the display transform. The result carries the linear
 * radiance, the display values and the intermediate terms, so an executor's fixture can be checked term by term.
 */
export function shadeLit(look: LookDefinition, s: SurfaceInputs, l: LightInputs): ShadeResult {
  return look.id === 'stylised-v1' ? shadeStylised(look, s, l) : shadeRealistic(look, s, l);
}
