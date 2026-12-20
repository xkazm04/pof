/**
 * The swatch sheet: both looks drawn as small lit spheres, for a person to look at while the parameters are tuned.
 * Per look, five rows: four of twelve cells, and a row of three wide ones:
 *   1. the six reference materials in sun, then the same six in shade (sun visibility 0);
 *   2. a white sphere as the sun goes from below the horizon to overhead;
 *   3. a timber sphere from 0 to 1100 m away, to show the fog and the distance planes;
 *   4. water: a rippled surface seen toward the sun, the far water at the top of each patch, over deeper and deeper
 *      beds in sun and then in shade;
 *   5. architecture (`architecture.ts`): an L-shaped corner from its shaded side and from its sun side, and a small
 *      shopfront in shade, with cast shadows: what a town is made of, which spheres do not show.
 * Each sphere pixel is `shadeLit` at the sphere's normal with the view along the camera axis (an orthographic camera
 * on +z), over `skyColor`. The spheres carry a little grain in colour and normal, with the smooth values as the
 * coarse colour and the geometric normal, so the picture shows what each look does with surface detail.
 *
 * This file only computes the pixels. `swatches.test.ts` writes the PNG, and only when asked to.
 */
import { architecturePixel, ARCHITECTURE } from './architecture.ts';
import { REFERENCE_MATERIALS, referenceLight, shadeLit, skyColor, toByte, toDisplay, waterColor, LOOK_IDS, LOOKS, type LightInputs, type LookDefinition, type SurfaceInputs, type Vec3 } from '../src/index.ts';

export interface SwatchSheet {
  width: number;
  height: number;
  /** RGB bytes, row by row. */
  rgb: Uint8Array;
  /** What each cell shows, for the labels. */
  labels: { x: number; y: number; text: string }[];
}

const COLUMNS = 12;
const ROWS_PER_LOOK = 5;
/** The architecture row: each fixture is this many columns wide. */
const FIXTURE_COLUMNS = 4;
const SAMPLES = 2; // 2 x 2 samples a pixel, so the sphere edges are not stair-stepped

/** A repeatable value in -1..1 for a lattice point. */
function lattice(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix, 0x9e3779b1) ^ Math.imul(iy, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** Smooth noise in -1..1: lattice values blended with a smoothstep, one lattice cell per `1` of x and y. */
function noise(x: number, y: number, salt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = lattice(ix, iy, salt) * (1 - sx) + lattice(ix + 1, iy, salt) * sx;
  const bottom = lattice(ix, iy + 1, salt) * (1 - sx) + lattice(ix + 1, iy + 1, salt) * sx;
  return top * (1 - sy) + bottom * sy;
}

/** Grain in about -1..1: two layers of the smooth noise, the second finer and turned, so no lattice shows. */
function grainAt(x: number, y: number, salt: number): number {
  return 0.65 * noise(x, y, salt) + 0.35 * noise(1.9 * (0.8 * x + 0.6 * y) + 7, 1.9 * (0.8 * y - 0.6 * x) + 3, salt + 10);
}

const WHITE: SurfaceInputs = { baseColor: [0.8, 0.8, 0.8], baseColorCoarse: [0.8, 0.8, 0.8], normal: [0, 0, 1], geometricNormal: [0, 0, 1], roughness: 0.9, metallic: 0, occlusion: 1, emissive: [0, 0, 0] };

interface Cell {
  light: LightInputs;
  text: string;
  /** A sphere of this surface, or */
  surface?: SurfaceInputs;
  /** a water patch with this many metres of water over the bed. */
  waterDepth?: number;
}

/** The forty-eight cells of one look, row by row. */
function cellsOf(look: LookDefinition): Cell[] {
  const light = referenceLight(look);
  const cells: Cell[] = [];
  for (const sunVisibility of [1, 0]) {
    for (const m of REFERENCE_MATERIALS) cells.push({ surface: m.surface, light: { ...light, sunVisibility }, text: `${m.id} ${sunVisibility ? 'sun' : 'shade'}` });
  }
  // The sun keeps its compass direction and changes its elevation.
  const flat = Math.hypot(light.sunDirection[0], light.sunDirection[2]);
  for (const degrees of [-10, -2, 2, 5, 10, 17, 25, 35, 45, 60, 75, 90]) {
    const e = (degrees * Math.PI) / 180;
    const sunDirection: Vec3 = [(light.sunDirection[0] / flat) * Math.cos(e), Math.sin(e), (light.sunDirection[2] / flat) * Math.cos(e)];
    cells.push({ surface: WHITE, light: { ...light, sunDirection }, text: `white, sun ${degrees} deg` });
  }
  const timber = REFERENCE_MATERIALS[1].surface;
  for (let i = 0; i < COLUMNS; i++) {
    const distance = i * 100;
    cells.push({ surface: timber, light: { ...light, distance, height: 20, cameraHeight: 30 }, text: `timber ${distance} m` });
  }
  for (const waterDepth of [0, 0.05, 0.15, 0.3, 0.6, 1, 2, 4]) cells.push({ waterDepth, light, text: `water ${waterDepth} m sun` });
  for (const waterDepth of [0, 0.3, 1, 4]) cells.push({ waterDepth, light: { ...light, sunVisibility: 0 }, text: `water ${waterDepth} m shade` });
  return cells;
}

/** The sky behind a cell: from 35 degrees up at the top (`down` 0) to the horizon at the bottom (`down` 1). */
function skyPixel(look: LookDefinition, light: LightInputs, down: number): readonly number[] {
  const elevation = 0.7 * (1 - down);
  const length = Math.hypot(elevation, 1);
  return toDisplay(look, skyColor(look, light, [0, elevation / length, -1 / length]), light.exposure);
}

/** One sphere pixel at sphere coordinates x, y (inside the unit circle), with grain coordinates gx, gy. */
function spherePixel(look: LookDefinition, c: Cell, surface: SurfaceInputs, x: number, y: number, gx: number, gy: number): readonly number[] {
  const geometric: Vec3 = [x, y, Math.sqrt(1 - x * x - y * y)];
  const grain = grainAt(gx, gy, 1);
  const bump: Vec3 = [geometric[0] + 0.16 * grainAt(gx, gy, 2), geometric[1] + 0.16 * grainAt(gx, gy, 3), geometric[2]];
  const base = surface.baseColor;
  const fine: Vec3 = [base[0] * (1 + 0.2 * grain), base[1] * (1 + 0.2 * grain), base[2] * (1 + 0.2 * grain)];
  return shadeLit(look, { ...surface, baseColor: fine, baseColorCoarse: base, normal: bump, geometricNormal: geometric }, c.light).display;
}

/**
 * One pixel of a water patch, `down` of the way from its top (0) to its bottom (1). The camera looks toward the
 * sun's compass direction, from 15 degrees above the surface at the top of the patch to 75 degrees at the bottom,
 * so the sun's mirror direction falls inside the patch and the top shows the grazing reflection. The surface is
 * rippled by the same grain as the spheres.
 */
function waterPixel(look: LookDefinition, light: LightInputs, depth: number, down: number, gx: number, gy: number): readonly number[] {
  const elevation = ((15 + 60 * down) * Math.PI) / 180;
  const flat = Math.hypot(light.sunDirection[0], light.sunDirection[2]);
  const view: Vec3 = [(-light.sunDirection[0] / flat) * Math.cos(elevation), Math.sin(elevation), (-light.sunDirection[2] / flat) * Math.cos(elevation)];
  const normal: Vec3 = [0.07 * grainAt(gx, gy * 3, 4), 1, 0.07 * grainAt(gx, gy * 3, 5)];
  return toDisplay(look, waterColor(look, depth, normal, { ...light, view }), light.exposure);
}

/**
 * Renders the sheet. `sphere` is the sphere's diameter in pixels (96 for the sheet a person looks at; a test uses
 * a small one to keep the gate fast).
 */
export function renderSwatchSheet(sphere = 96): SwatchSheet {
  const pad = Math.max(2, Math.round(sphere / 12));
  const band = Math.max(4, Math.round(sphere / 5)); // room above each row for its labels
  const cell = sphere + 2 * pad;
  const width = COLUMNS * cell;
  const rowHeight = cell + band;
  // The architecture row is taller: its pictures are about 1.6 to 1 so the houses fill them.
  const archHeight = Math.round(FIXTURE_COLUMNS * cell * 0.62);
  const lookHeight = (ROWS_PER_LOOK - 1) * rowHeight + archHeight;
  const height = LOOK_IDS.length * lookHeight;
  const rgb = new Uint8Array(width * height * 3);
  const labels: SwatchSheet['labels'] = [];
  const grainScale = 96 / sphere / 9; // one lattice cell is 9 pixels of a 96 pixel sphere

  LOOK_IDS.forEach((id, lookIndex) => {
    const look = LOOKS[id];
    cellsOf(look).forEach((c, index) => {
      const column = index % COLUMNS;
      const x0 = column * cell;
      const y0 = lookIndex * lookHeight + Math.floor(index / COLUMNS) * rowHeight;
      labels.push({ x: x0 + pad, y: y0 + band - Math.round(band / 4), text: column === 0 ? `${id}: ${c.text}` : c.text });
      for (let py = 0; py < rowHeight; py++) {
        for (let px = 0; px < cell; px++) {
          const sum = [0, 0, 0];
          for (let sy = 0; sy < SAMPLES; sy++) {
            for (let sx = 0; sx < SAMPLES; sx++) {
              const fx = px + (sx + 0.5) / SAMPLES;
              const fy = py + (sy + 0.5) / SAMPLES;
              // Sphere coordinates: -1..1 across the sphere, y up.
              const x = (fx - cell / 2) / (sphere / 2);
              const y = -(fy - band - cell / 2) / (sphere / 2);
              const inPatch = Math.abs(x) < 1 && Math.abs(y) < 1;
              let display: readonly number[];
              if (c.waterDepth !== undefined && inPatch) display = waterPixel(look, c.light, c.waterDepth, (1 - y) / 2, fx * grainScale, fy * grainScale);
              else if (c.surface !== undefined && x * x + y * y < 1) display = spherePixel(look, c, c.surface, x, y, fx * grainScale, fy * grainScale);
              else display = skyPixel(look, c.light, py / rowHeight);
              sum[0] += display[0];
              sum[1] += display[1];
              sum[2] += display[2];
            }
          }
          const o = ((y0 + py) * width + x0 + px) * 3;
          rgb[o] = toByte(sum[0] / (SAMPLES * SAMPLES));
          rgb[o + 1] = toByte(sum[1] / (SAMPLES * SAMPLES));
          rgb[o + 2] = toByte(sum[2] / (SAMPLES * SAMPLES));
        }
      }
    });
    // The architecture row, under the look's reference light.
    const light = referenceLight(look);
    const fw = FIXTURE_COLUMNS * cell;
    const y0 = lookIndex * lookHeight + (ROWS_PER_LOOK - 1) * rowHeight;
    ARCHITECTURE.forEach((f, k) => {
      const x0 = k * fw;
      labels.push({ x: x0 + pad, y: y0 + band - Math.round(band / 4), text: k === 0 ? `${id}: ${f.text}` : f.text });
      for (let py = 0; py < archHeight; py++) {
        for (let px = 0; px < fw; px++) {
          const sum = [0, 0, 0];
          for (let sy = 0; sy < SAMPLES; sy++) {
            for (let sx = 0; sx < SAMPLES; sx++) {
              const u = ((px + (sx + 0.5) / SAMPLES) / fw) * 2 - 1;
              const v = 1 - ((py + (sy + 0.5) / SAMPLES) / archHeight) * 2;
              const display = architecturePixel(look, light, f, u, v, fw / archHeight);
              sum[0] += display[0];
              sum[1] += display[1];
              sum[2] += display[2];
            }
          }
          const o = ((y0 + py) * width + x0 + px) * 3;
          rgb[o] = toByte(sum[0] / (SAMPLES * SAMPLES));
          rgb[o + 1] = toByte(sum[1] / (SAMPLES * SAMPLES));
          rgb[o + 2] = toByte(sum[2] / (SAMPLES * SAMPLES));
        }
      }
    });
  });
  return { width, height, rgb, labels };
}
