/**
 * The look family of every material the cook places, by the material's own name: the slot name a kit adapter, the
 * interior or the synthetic stand-ins give it (the names are unique across them). A name either has a family or is
 * listed in `NO_FAMILY` with the reason; a name in neither is refused by the asset cook, so a new kit material is
 * decided here before it is cooked. A wrong family only changes look parameters; it never selects a pipeline.
 * Terrain materials are `ground` (`terrainMaterial` in `cookTerrain.ts`).
 */
import type { MaterialFamily } from '@pof-std/contracts';

export const KIT_MATERIAL_FAMILIES: Readonly<Record<string, MaterialFamily>> = {
  // hex-tbs's rocks (vale.ts): the granite body, and the heath (stonecrop) cushions grown on it.
  granite: 'stone',
  heath: 'vegetation',
  // crpg-fallout (fallout.ts): Soft* cloth, Road* road (the viaduct's sheet-metal deck, metalness 0.715), Mesa*
  // sandstone, anything else alloy (the plates atlas, metalness 0.63).
  cloth: 'fabric',
  road: 'metal',
  sandstone: 'stone',
  alloy: 'metal',
  // browser-strategy's town (strategyTown.ts): stock is the painted atlas every building shares (oak, plaster, clay and
  // flax quadrants with a baked detail multiplier, one material); Limewash the mill's coat; Sail_linen the sails.
  stock: 'painted',
  Limewash: 'plaster',
  Sail_linen: 'fabric',
  // The interior's room shell (interior.ts): a brown floor, pale walls and ceiling.
  floor: 'timber',
  wall: 'plaster',
  ceiling: 'plaster',
  // The mill worker's one painted costume texture (mannequin.ts): cloth, skin and leather in one material.
  costume: 'fabric',
};

export const NO_FAMILY: Readonly<Record<string, string>> = {
  body: 'the synthetic box stand-ins (syntheticAssets.ts) are one flat grey for tests without the kits; they stand for no surface',
};

/** `{ family }` for a name with one, `{}` for a name listed without one, undefined for a name in neither table. */
export function kitMaterialFamily(slot: string): { family?: MaterialFamily } | undefined {
  if (Object.hasOwn(KIT_MATERIAL_FAMILIES, slot)) return { family: KIT_MATERIAL_FAMILIES[slot] };
  if (Object.hasOwn(NO_FAMILY, slot)) return {};
  return undefined;
}
