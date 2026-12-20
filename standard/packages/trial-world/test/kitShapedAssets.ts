/**
 * Box stand-ins with the ids, footprints and heights of the showcase kits' buildings and yard props (measured
 * from the loaded kits on 2026-12-20), so the street town's tests run on the real proportions without the kits.
 * The rocks, bridge pieces and furniture are the synthetic set's.
 */
import type { KitAsset } from '../src/kits/kitTypes.ts';
import { boxAsset, syntheticAssets } from '../src/syntheticAssets.ts';

const BUILDINGS: [string, number, number, number][] = [
  ['Tea_Inn', 11.23, 8.34, 8.3],
  ['Fruit_Market', 8.14, 5.93, 7.6],
  ['Bakery', 5.73, 5.77, 7.36],
  ['Warehouse', 7.92, 5.8, 7.66],
  ['Cottage', 6.37, 4.8, 5.47],
  ['Country_House', 6.98, 5.3, 6.08],
  ['Storehouse', 6.39, 5.97, 6.94],
  ['Net_house', 5.46, 5.82, 6.68],
  ['Boatwright', 6.5, 6.5, 7.26],
  ['Stone_mill', 8.7, 10.34, 5.09],
];

export function kitShapedAssets(): KitAsset[] {
  const rest = syntheticAssets().filter((a) => a.kind !== 'building' && a.provenance.kit !== 'browser-strategy');
  return [
    ...BUILDINGS.map(([id, w, h, d]) => boxAsset(id, 'building', w, h, d, {}, 'browser-strategy')),
    boxAsset('Bales', 'furniture', 2.52, 1.4, 1.18, {}, 'browser-strategy'),
    boxAsset('Bundled_cane', 'furniture', 3.61, 1.06, 1.38, {}, 'browser-strategy'),
    ...rest,
  ];
}
