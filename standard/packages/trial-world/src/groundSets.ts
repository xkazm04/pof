/**
 * The twelve tiling ground sets the terrain bake blends: one per `GROUND_MATERIALS` name, bound to
 * textures of the showcase kits (read only, never written), each converted to three plain images of
 * one power-of-two side: sRGB base colour, a tangent-space normal and roughness in `r`.
 *
 * Normal convention of every set: `rgb = n * 0.5 + 0.5`, +X towards image column +1 and +Y (green)
 * towards image row 0 ("OpenGL", +Y up in the tile). How each kit's green channel was brought to it:
 * all four kits already store it, so green is copied unchanged. Established by the curl test of
 * `test/groundSets.test.ts` (d red / d row against d green / d col; it is negative for +Y-up and
 * positive for +Y-down) on the source files: hex-tbs earth -0.76, rut -0.74, granite -0.73, stone -0.76;
 * crpg-fallout arroyo -0.71, blacktop -0.72, sandstone -0.68; mech-shooter strata -0.62, wash -0.78;
 * browser-strategy bankSurface quadrants -0.82 to -0.83. Every one is +Y up; no green was flipped.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { GateLog, RawImage } from '@pof-std/engine-cook';
import sharp from 'sharp';
import { GROUND_MATERIALS } from './worldFn.ts';

export interface GroundSet {
  name: string;
  /** Metres one copy of the tile covers on the ground (for a mirrored set: one unmirrored copy). */
  metresPerTile: number;
  /** `repeat`: the tile tiles on its own; `mirror`: every other copy is mirrored, so no seam shows. */
  wrap: 'repeat' | 'mirror';
  /** sRGB, alpha 255. */
  baseColor: RawImage;
  /** Tangent space, `rgb = n * 0.5 + 0.5`, +Y (green) up in the tile, alpha 255. */
  normal: RawImage;
  /** Linear roughness in `r`; `g`, `b` 0, alpha 255. */
  roughness: RawImage;
  /** `files` are relative to the kits root; empty for a stand-in or a synthetic set. */
  source: { kit: string; files: string[]; licence: string };
}

export const DEFAULT_KITS_ROOT = 'C:/Users/kazda/kiro/poof-showcase/games';

/** The largest side a set is kept at; the bake never samples finer than about 4 mm per texel. */
const MAX_SIDE = 1024;
/** At least this many sets must bind to real kit files. */
const MIN_REAL = 8;

/**
 * Where a channel group comes from: a file (relative to the kits root), optionally a sub-rectangle
 * as fractions of the image, and the channels to take.
 */
interface Plane {
  file: string;
  rect?: { x0: number; y0: number; x1: number; y1: number };
}
interface Binding {
  kit: string;
  base: Plane;
  normal: Plane;
  /** Where the normal's z is: `file` (the blue channel) or `rebuilt` (blue holds something else). */
  normalZ: 'file' | 'rebuilt';
  rough: Plane & { channel: 0 | 1 | 2 | 3 };
  metresPerTile: number;
  wrap: 'repeat' | 'mirror';
  licence: string;
}

const HEX_LICENCE = 'self-made for hex-tbs (its ASSETS.md: built-in image_gen sources, maps derived with art/maps.mjs)';
const CRPG_LICENCE = 'self-made for crpg-fallout (its ASSETS.md: original built-in image_gen art, maps derived with tools/maps.mjs)';
const MECH_LICENCE = 'self-made for mech-shooter (its ASSETS.md: original built-in image_gen tiles derived by art/maps.mjs)';
const BANK_LICENCE = 'self-made for browser-strategy (its ASSETS.md: original grass, road, flagstone and soil atlas, built-in image_gen; normal and roughness from tools/materials.mjs --bank)';

/**
 * hex-tbs `public/maps/<n>.webp`, `<n>-normal.webp`, `<n>-rough.webp`. `src/models.js` `maps()` loads
 * them as three.js map / normalMap / roughnessMap (RepeatWrapping); `src/soil.js` reads the roughness
 * from `.g` (the files are grey, r = g = b). Tile sizes: `soil.js` sets uv = xz / 4 for earth (4 m) and
 * samples rut at uv * 1.252 (3.2 m); `ridge.js` samples granite at xz * (0.217, 0.441), about 4.6 m
 * along its long axis; stone is only mapped through Blender UVs on models, so its 5 m is a judgement
 * (a lichen-crusted rock surface; at 3 m its mirrored copies read as a pattern in a 32 m cell). Stone does not tile on its own (its wrap seam differs as much
 * as two unrelated columns), so it is mirrored.
 */
function hex(name: string, metresPerTile: number, wrap: 'repeat' | 'mirror'): Binding {
  const dir = 'hex-tbs/public/maps/';
  return {
    kit: 'hex-tbs',
    base: { file: `${dir}${name}.webp` },
    normal: { file: `${dir}${name}-normal.webp` },
    normalZ: 'file',
    rough: { file: `${dir}${name}-rough.webp`, channel: 1 },
    metresPerTile,
    wrap,
    licence: HEX_LICENCE,
  };
}

/**
 * crpg-fallout `public/maps/<n>.webp`, `<n>-n.webp`, `<n>-orm.webp`. `src/assets.js` `maps()` binds the
 * orm file as three.js aoMap (r), roughnessMap (g) and metalnessMap (b); `src/road.js` reads roughness
 * with `.g`. Tile sizes: `road.js` samples blacktop at q * 0.147 (6.8 m) and arroyo at p * 0.181
 * (5.5 m); sandstone is mapped by model UVs and the far badlands shader, so its 6 m is a judgement.
 */
function crpg(name: string, metresPerTile: number): Binding {
  const dir = 'crpg-fallout/public/maps/';
  return {
    kit: 'crpg-fallout',
    base: { file: `${dir}${name}.webp` },
    normal: { file: `${dir}${name}-n.webp` },
    normalZ: 'file',
    rough: { file: `${dir}${name}-orm.webp`, channel: 1 },
    metresPerTile,
    wrap: 'repeat',
    licence: CRPG_LICENCE,
  };
}

/**
 * mech-shooter `public/terrain/<n>.webp` and `<n>-nrg.webp`. `src/desert.js` loads both with
 * MirroredRepeatWrapping; its `unpackN` reads the normal's x, y from `rg` (flipping them on mirrored
 * copies) and the material uses `.b` as the roughness (`micro = mapN.z`, `roughnessFactor = micro`),
 * so the normal's z is rebuilt from x and y. Tile sizes: `sediment.js` samples wash at loc * 0.069
 * and, for its detail scale, 0.162 (6.2 m, used here: the 14.5 m scale makes pebbles half a metre);
 * `bedrock.js` divides positions by 17 for strata (17 m).
 */
function mech(name: string, metresPerTile: number): Binding {
  const dir = 'mech-shooter/public/terrain/';
  return {
    kit: 'mech-shooter',
    base: { file: `${dir}${name}.webp` },
    normal: { file: `${dir}${name}-nrg.webp` },
    normalZ: 'rebuilt',
    rough: { file: `${dir}${name}-nrg.webp`, channel: 2 },
    metresPerTile,
    wrap: 'mirror',
    licence: MECH_LICENCE,
  };
}

/**
 * browser-strategy `art/bank.png` (colour) and `art/bankSurface.png` (rgb normal, alpha roughness:
 * `src/bank.js` sets `roughnessFactor = data.a`). The atlas is four quadrants; `bank.js` `readTile`
 * reads quadrant `id` at `0.012 + coord * 0.476 + 0.5 * id` with mirrored `coord` (the quadrants do
 * not tile on their own) on a flipY texture, so in image terms: grass top-left (id 0,1, p * 0.19:
 * 5.3 m), road top-right (unused here), flagstone bottom-left (id 0,0, p * 0.263: 3.8 m), soil
 * bottom-right (id 1,0, p * 0.22: 4.5 m); p is in metres.
 */
function bank(col: 0 | 1, row: 0 | 1, metresPerTile: number): Binding {
  const rect = { x0: 0.5 * col + 0.012, y0: 0.5 * row + 0.012, x1: 0.5 * col + 0.488, y1: 0.5 * row + 0.488 };
  return {
    kit: 'browser-strategy',
    base: { file: 'browser-strategy/art/bank.png', rect },
    normal: { file: 'browser-strategy/art/bankSurface.png', rect },
    normalZ: 'file',
    rough: { file: 'browser-strategy/art/bankSurface.png', rect, channel: 3 },
    metresPerTile,
    wrap: 'mirror',
    licence: BANK_LICENCE,
  };
}

const BINDINGS: Record<(typeof GROUND_MATERIALS)[number], Binding> = {
  grass: bank(0, 0, 1 / 0.19),
  soil: bank(1, 1, 1 / 0.22),
  earth: hex('earth', 4, 'repeat'),
  rut: hex('rut', 4 / 1.252, 'repeat'),
  granite: hex('granite', 1 / 0.217, 'repeat'),
  stone: hex('stone', 5, 'mirror'),
  sandstone: crpg('sandstone', 6),
  arroyo: crpg('arroyo', 1 / 0.181),
  strata: mech('strata', 17),
  wash: mech('wash', 1 / 0.162),
  blacktop: crpg('blacktop', 1 / 0.147),
  flagstone: bank(0, 1, 1 / 0.263),
};

interface Decoded {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

/** Decodes a file (or a sub-rectangle) to raw channels, alpha kept only when the file has one. */
async function decode(root: string, p: Plane, cache: Map<string, Promise<Decoded>>): Promise<Decoded> {
  const key = `${p.file}#${JSON.stringify(p.rect ?? null)}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = (async () => {
      const bytes = await readFile(join(root, p.file));
      let img = sharp(bytes);
      if (p.rect) {
        const m = await img.metadata();
        const W = m.width ?? 0;
        const H = m.height ?? 0;
        const left = Math.round(p.rect.x0 * W);
        const top = Math.round(p.rect.y0 * H);
        img = img.extract({ left, top, width: Math.round(p.rect.x1 * W) - left, height: Math.round(p.rect.y1 * H) - top });
      }
      const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, channels: info.channels, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
    })();
    cache.set(key, hit);
  }
  return hit;
}

/** The given channels of `d` as a raw image of `channels.length` channels. */
function pick(d: Decoded, channels: number[]): Decoded {
  const n = d.width * d.height;
  const out = new Uint8Array(n * channels.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < channels.length; c++) out[i * channels.length + c] = d.data[i * d.channels + channels[c]];
  return { width: d.width, height: d.height, channels: channels.length, data: out };
}

/**
 * Resizes a tile to side x side while keeping it seamless: the tile is surrounded by copies of itself
 * (repeated or mirrored, as it will be sampled), the 3 x 3 mosaic is resized, and the centre kept.
 * No alpha channel goes in, so no channel is premultiplied by another.
 */
async function resizeTile(d: Decoded, side: number, wrap: 'repeat' | 'mirror'): Promise<Uint8Array> {
  const raw = { width: d.width, height: d.height, channels: d.channels as 1 | 2 | 3 | 4 };
  const extended = await sharp(d.data, { raw })
    .extend({ top: d.height, bottom: d.height, left: d.width, right: d.width, extendWith: wrap === 'mirror' ? 'mirror' : 'repeat' })
    .raw()
    .toBuffer();
  const out = await sharp(extended, { raw: { ...raw, width: 3 * d.width, height: 3 * d.height } })
    .resize(3 * side, 3 * side, { fit: 'fill' })
    .extract({ left: side, top: side, width: side, height: side })
    .raw()
    .toBuffer();
  return new Uint8Array(out.buffer, out.byteOffset, out.length);
}

/** A side x side RGBA image, alpha 255, whose texel i (at byte o) `fill` writes. */
function rgbaOf(side: number, fill: (o: number, out: Uint8Array, i: number) => void): RawImage {
  const rgba = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    fill(i * 4, rgba, i);
    rgba[i * 4 + 3] = 255;
  }
  return { width: side, height: side, rgba };
}

async function bind(root: string, name: string, b: Binding, cache: Map<string, Promise<Decoded>>): Promise<GroundSet> {
  const [base, normal, rough] = await Promise.all([decode(root, b.base, cache), decode(root, b.normal, cache), decode(root, b.rough, cache)]);
  if (base.channels < 3 || normal.channels < 2 || rough.channels <= b.rough.channel) {
    throw new Error(`${name}: unexpected channel counts (base ${base.channels}, normal ${normal.channels}, roughness ${rough.channels})`);
  }
  let side = 1;
  while (side * 2 <= Math.min(base.width, base.height, MAX_SIDE)) side *= 2;
  const [c, n, r] = await Promise.all([
    resizeTile(pick(base, [0, 1, 2]), side, b.wrap),
    // Three channels even when blue is not the normal's z: two would be read as grey and alpha.
    resizeTile(pick(normal, [0, 1, 2]), side, b.wrap),
    resizeTile(pick(rough, [b.rough.channel]), side, b.wrap),
  ]);
  const baseColor = rgbaOf(side, (o, out, i) => {
    out[o] = c[i * 3];
    out[o + 1] = c[i * 3 + 1];
    out[o + 2] = c[i * 3 + 2];
  });
  const normalImg = rgbaOf(side, (o, out, i) => {
    const x = n[i * 3];
    const y = n[i * 3 + 1];
    out[o] = x;
    out[o + 1] = y;
    if (b.normalZ === 'file') out[o + 2] = n[i * 3 + 2];
    else {
      const fx = (x / 255) * 2 - 1;
      const fy = (y / 255) * 2 - 1;
      out[o + 2] = Math.round((Math.sqrt(Math.max(0, 1 - fx * fx - fy * fy)) * 0.5 + 0.5) * 255);
    }
  });
  const roughness = rgbaOf(side, (o, out, i) => {
    out[o] = r[i];
  });
  const files = [...new Set([b.base.file, b.normal.file, b.rough.file])];
  return { name, metresPerTile: b.metresPerTile, wrap: b.wrap, baseColor, normal: normalImg, roughness, source: { kit: b.kit, files, licence: b.licence } };
}

const copyImage = (i: RawImage): RawImage => ({ width: i.width, height: i.height, rgba: i.rgba.slice() });

/**
 * One set per `GROUND_MATERIALS` name, in that order (the world function's weights index it). A set
 * that cannot be bound is replaced by a copy of the grass set under its own name with `files: []`,
 * and a `ground-set-missing` warn is logged; fewer than eight bound sets is an error.
 */
export async function loadGroundSets(kitsRoot: string, log?: GateLog): Promise<GroundSet[]> {
  const cache = new Map<string, Promise<Decoded>>();
  const results = await Promise.all(
    GROUND_MATERIALS.map(async (name) => {
      try {
        return await bind(kitsRoot, name, BINDINGS[name], cache);
      } catch (e) {
        return e as Error;
      }
    }),
  );
  const real = results.filter((r): r is GroundSet => !(r instanceof Error));
  if (real.length < MIN_REAL) {
    const why = results.map((r, i) => (r instanceof Error ? `${GROUND_MATERIALS[i]}: ${r.message}` : '')).filter(Boolean);
    throw new Error(`only ${real.length} ground sets could be bound under ${kitsRoot}, at least eight are needed (${why.slice(0, 3).join('; ')})`);
  }
  const grass = results[0] instanceof Error ? real[0] : results[0];
  return results.map((r, i) => {
    if (!(r instanceof Error)) return r;
    const name = GROUND_MATERIALS[i];
    log?.add({ gate: 'ground-set-missing', state: 'warn', subject: name, detail: `${r.message}; using a copy of ${grass.name}` });
    return {
      ...grass,
      name,
      baseColor: copyImage(grass.baseColor),
      normal: copyImage(grass.normal),
      roughness: copyImage(grass.roughness),
      source: { ...grass.source, files: [] },
    };
  });
}

/** Distinct flat colours, one per material, roughly the colour each material reads as. */
const SYNTHETIC: [number, number, number][] = [
  [86, 120, 52], [92, 66, 44], [128, 96, 64], [110, 84, 62], [96, 96, 100], [150, 140, 120],
  [200, 120, 72], [210, 140, 96], [150, 76, 48], [180, 112, 76], [60, 60, 64], [170, 166, 160],
];

/** Twelve 4 x 4 flat-colour sets (a flat normal, roughness 0.5) in `GROUND_MATERIALS` order, for tests and a synthetic world. */
export function syntheticGroundSets(): GroundSet[] {
  const flat = (r: number, g: number, b: number): RawImage => {
    const rgba = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) rgba.set([r, g, b, 255], i * 4);
    return { width: 4, height: 4, rgba };
  };
  return GROUND_MATERIALS.map((name, i) => ({
    name,
    metresPerTile: 4,
    wrap: 'repeat',
    baseColor: flat(...SYNTHETIC[i]),
    normal: flat(128, 128, 255),
    roughness: flat(128, 0, 0),
    source: { kit: 'synthetic', files: [], licence: 'self-made (synthetic flat colour)' },
  }));
}
