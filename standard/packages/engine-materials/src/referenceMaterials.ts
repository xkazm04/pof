/**
 * The six reference materials the looks are tuned against: sun, sky, exposure and the display curve are chosen
 * together so that these land where a person expects them (white plaster bright and unclipped in sun, readable in
 * shade; grass well below plaster; metal with a highlight). They are flat colours: the coarse colour equals the
 * fine one and both normals point at the camera until a caller sets them.
 *
 * Base colours are linear; the comment gives the 8-bit sRGB value each came from.
 */
import type { SurfaceInputs } from './inputs.ts';
import type { Vec3 } from './vec.ts';
import type { MaterialFamily } from '@pof-std/contracts';

function material(id: string, family: MaterialFamily, baseColor: Vec3, roughness: number, metallic: number): { readonly id: string; readonly surface: SurfaceInputs } {
  const colour = Object.freeze(baseColor);
  const facing: Vec3 = Object.freeze([0, 0, 1] as const);
  const surface: SurfaceInputs = { baseColor: colour, baseColorCoarse: colour, normal: facing, geometricNormal: facing, roughness, metallic, occlusion: 1, emissive: Object.freeze([0, 0, 0] as const), family };
  return Object.freeze({ id, surface: Object.freeze(surface) });
}

export const REFERENCE_MATERIALS: readonly { readonly id: string; readonly surface: SurfaceInputs }[] = /* @__PURE__ */ Object.freeze([
  /* @__PURE__ */ material('plaster', 'plaster', [0.815, 0.768, 0.665], 0.9, 0), // white lime plaster, sRGB (233, 227, 213)
  /* @__PURE__ */ material('timber', 'timber', [0.262, 0.127, 0.048], 0.7, 0), // oak, sRGB (140, 100, 62)
  /* @__PURE__ */ material('grass', 'vegetation', [0.107, 0.195, 0.037], 0.85, 0), // summer grass, sRGB (92, 122, 54)
  /* @__PURE__ */ material('sandstone', 'stone', [0.552, 0.392, 0.202], 0.85, 0), // sRGB (196, 168, 124)
  /* @__PURE__ */ material('granite', 'stone', [0.223, 0.216, 0.212], 0.6, 0), // grey granite, sRGB (130, 128, 127)
  /* @__PURE__ */ material('metal', 'metal', [0.552, 0.571, 0.597], 0.35, 1), // worn steel, sRGB (196, 199, 203)
]);
