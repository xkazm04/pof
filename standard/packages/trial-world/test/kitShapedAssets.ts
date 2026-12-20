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

/**
 * hex-tbs's vale rocks as box stand-ins (ids, footprints and heights measured from the loaded kit on 2026-12-20), with
 * the family their vertex colour gives them: granite0..5 warm, granite6..8 and the carved waystone grey.
 */
const VALE_ROCKS: [string, number, number, number, 'warm' | 'grey'][] = [
  ['granite0', 1.76, 1.97, 1.88, 'warm'], ['granite1', 1.75, 2.11, 1.96, 'warm'], ['granite2', 1.78, 1.9, 1.81, 'warm'],
  ['granite3', 1.9, 1.96, 1.85, 'warm'], ['granite4', 1.9, 1.81, 1.83, 'warm'], ['granite5', 1.8, 1.72, 1.75, 'warm'],
  ['granite6', 2.26, 2.07, 1.98, 'grey'], ['granite7', 2.14, 1.92, 1.96, 'grey'], ['granite8', 2.15, 1.98, 1.86, 'grey'],
  ['waystone', 2.06, 3.58, 1.0, 'grey'],
];

/** `kitShapedAssets` with the vale's rocks (shape and family) in place of the synthetic ones. */
export function kitShapedWithRocks(): KitAsset[] {
  const rocks = VALE_ROCKS.map(([id, w, h, d, family]) => {
    const a = boxAsset(id, 'rock', w, h, d, {}, 'hex-tbs');
    const rgb = family === 'warm' ? [0.6, 0.54, 0.48] : [0.56, 0.57, 0.61];
    a.mesh.primitives = a.mesh.primitives.map((p) => ({ ...p, colors: new Float32Array((p.positions.length / 3) * 4).map((_, i) => (i % 4 === 3 ? 1 : rgb[i % 4])) }));
    return a;
  });
  return [...kitShapedAssets().filter((a) => a.kind !== 'rock'), ...rocks];
}
