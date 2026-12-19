/**
 * hex-tbs's rocks: the nine granite variants and the carved waystone of `public/vale.glb` (read only).
 *
 * Derived from these game files, rule by rule:
 * - `src/models.js` `load()` / `surface()`: each mesh's material is chosen by its glTF material name
 *   (`granite`, `heath`), with `vertexColors: true` ("Blender provides UVs, per-vertex tint and Cycles
 *   ambient occlusion"), double-sided, and the `surfaces` row read as `[tile, roughness, metalness,
 *   bump, brightness]`: granite `['granite', .88, .013, .77, 1.242]`, heath `[null, .936, 0, 0, 1.323]`.
 *   So `color` (brightness) is 1.242 for granite and 1.323 for heath; metalness .013 and 0. Granite's
 *   roughness .88 and bump .77 have no effect in the game: `rockLayers` replaces both the roughness and
 *   the normal-map code. Here: slots keep those names, `vertexColor: 'tint'`.
 *   `maps()` loads textures with `flipY = false` on glTF UVs (v = 0 at the top row): `flipV: false`;
 *   it sets RepeatWrapping, and the rock UVs leave 0..1, so granite is `repeat`.
 * - `src/granite.js` `rockLayers()` (granite): the shader ignores the mesh UVs and samples
 *   `public/maps/granite.webp` triplanar in world space (2.89 m a tile), plus a second scale, a grain
 *   scale and a blurred growth sample at sheared coordinates, then builds the colour from them:
 *   quartz, rust, frost, moss. Not expressible as a plain image on the mesh UVs: the triplanar
 *   projection (the mesh's own UVs are used, about 1 m a tile), the extra scales (they do not tile
 *   with the base tile, so all four samples are taken as the same texel), and the moss (it needs the
 *   world normal). Baked per texel of granite.webp with those substitutions: the colour formula times
 *   the 1.242 brightness, divided by GRANITE_SPLIT (below), into `baseColor`;
 *   `roughness = mix(.839, .432, quartz)` into `orm.g`
 *   (granite-rough.webp is not read by the game), metalness .013 into `orm.b`, no occlusion map
 *   (r = 255). The normal: the shader adds the map's x and y as a slope of weight .64 (no moss) to
 *   the surface normal, so `normal = normalize(.64 x, .64 y, 1)` from granite-normal.webp; green is
 *   kept (+Y up, the curl measured in groundSets.ts).
 * - `heath` (the `stonecrop` cushion): no texture, roughness .936, brightness 1.323. The base colour is
 *   white and the brightness goes into the heath primitives' vertex colours (clipped to 1: the
 *   cushion's maximum 0.843 becomes 1.0 instead of 1.115). The `catchLight` rim term is
 *   view-dependent: dropped.
 * - The granite split: the game's albedo is `1.242 * base * vColor`; the baked factor `1.242 * base`
 *   reaches 1.23 and the file's granite vertex colours reach 1.24, and the cook stores both in 0..1.
 *   So the image holds `1.242 * base / 0.92` and the granite vertex colours are multiplied by 0.92,
 *   both clipped to 1 here (none is left for the cook to clip). Over every granite vertex (sampled at
 *   its UV) that split gives 0.07 % mean relative error in the final albedo, against 2.5 % at 1.0
 *   (clipping only the vertex colours) and 0.09 % at 0.9, 0.62 % at 0.94 (measured 2026-12-19).
 * - `src/vale.js` `standStones()`: `stonecrop` is drawn only as a cover on the first instance of
 *   `granite6` (`cover.applyMatrix4(batches[6][0][0])`), and both nodes sit at the same origin in the
 *   file, so `stonecrop` is merged into the `granite6` asset. `waystone` is placed on its own
 *   (`getObjectByName('waystone')`) and is a rock here. Instance tints, tilts and scales are placement.
 */
import type { GateLog, RawImage, SourceMesh } from '@pof-std/engine-cook';
import { repack } from '@pof-std/engine-cook';
import {
  SRGB_TO_LINEAR, assetSize, byTopNode, flatImage, imageLoader, makeAsset, mapTexels, mix, readKitGlb, requireAtLeast, scaledColors,
  scaledNormal, smoothstep, toSrgb, uvsLeaveUnit, withSlot, type KitAsset, type KitMaterial,
} from './kitTypes.ts';

const KIT = 'hex-tbs';
const FILE = 'public/vale.glb';
const LICENCE = 'self-made (hex-tbs ASSETS.md: public/vale.glb, original rock variants, carved spiral waystone and rock sculpts via art/vale.py and art/erratics.py; public/maps/granite*.webp derived with art/maps.mjs)';
const MIN_ROCKS = 9;
const MAX_ROCK_SIDE = 6;
const HEATH_BRIGHTNESS = 1.323;
const GRANITE_BRIGHTNESS = 1.242;
/** The split of the granite factor between the image and the vertex colours (see the header). */
const GRANITE_SPLIT = 0.92;

/** Each asset and the top-level nodes it is made of. */
const ENTRIES: { id: string; nodes: string[] }[] = [
  ...[0, 1, 2, 3, 4, 5, 7, 8].map((i) => ({ id: `granite${i}`, nodes: [`granite${i}`] })),
  { id: 'granite6', nodes: ['granite6', 'stonecrop'] },
  { id: 'waystone', nodes: ['waystone'] },
].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); // code-point order: no locale reaches the layout

async function graniteMaterial(load: (f: string) => Promise<RawImage>): Promise<KitMaterial> {
  const sources = [`${KIT}/public/maps/granite.webp`, `${KIT}/public/maps/granite-normal.webp`];
  const [map, normal] = await Promise.all(sources.map(load));
  const rough = new Uint8Array(map.width * map.height * 4);
  const baseColor = mapTexels(map, (s, o, out) => {
    const r = SRGB_TO_LINEAR[s[o]];
    const g = SRGB_TO_LINEAR[s[o + 1]];
    const b = SRGB_TO_LINEAR[s[o + 2]];
    // stone = scale = grain = this texel (see the header).
    const quartz = smoothstep(0.227, 0.438, g * 0.661 + g * 0.433);
    const rust = smoothstep(0.041, 0.114, r - b + 0.214 * (r - b));
    const lift = 0.648 + Math.min(0.864, Math.max(0.086, b * 3));
    const glint = [0.183, 0.199, 0.208];
    const oxide = [0.97, 0.741, 0.314];
    const frostTone = [0.448, 0.424, 0.356];
    const frost = smoothstep(0.293, 0.349, g * 0.76 + 0.436 * g);
    const stone = [r, g, b];
    for (let c = 0; c < 3; c++) {
      let v = Math.max(0.026, stone[c] * 1.211 - 0.034) * lift + glint[c] * quartz;
      v *= mix(1, oxide[c], rust);
      v = mix(v, frostTone[c], frost * 0.62);
      out[o + c] = toSrgb((GRANITE_BRIGHTNESS * v) / GRANITE_SPLIT);
    }
    rough[o] = Math.round(255 * mix(0.839, 0.432, quartz));
    rough[o + 3] = 255;
  });
  const orm = await repack(
    [{ image: flatImage(255, 255, 255), from: 0 }, { image: { width: map.width, height: map.height, rgba: rough }, from: 0 }, { image: flatImage(Math.round(0.013 * 255), 0, 0), from: 0 }],
    map.width,
    map.height,
  );
  return { baseColor, normal: scaledNormal(normal, 0.64, true), orm, vertexColor: 'tint', alpha: 'opaque', wrap: 'repeat', flipV: false, sources };
}

/** Built per call, so no image object is shared between `loadVale` calls. */
const heathMaterial = (): KitMaterial => ({ baseColor: flatImage(255, 255, 255), orm: flatImage(255, Math.round(0.936 * 255), 0), vertexColor: 'tint', alpha: 'opaque', wrap: 'clamp', flipV: false });

/** The game's vertex colours with the slot's share of its brightness (heath 1.323, granite GRANITE_SPLIT), clipped to 1. */
const COLOR_SCALE: Record<string, number> = { heath: HEATH_BRIGHTNESS, granite: GRANITE_SPLIT };

/** The rocks of hex-tbs's vale (see the header for how each rule was carried over). */
export async function loadVale(kitsRoot: string, log: GateLog): Promise<KitAsset[]> {
  const meshes = await readKitGlb(kitsRoot, KIT, FILE, log);
  const unbound = (id: string, why: string): void => log.add({ gate: 'kit-asset-unbound', state: 'warn', subject: `${KIT}#${id}`, detail: why });
  const assets: KitAsset[] = [];
  if (meshes === undefined) {
    for (const e of ENTRIES) unbound(e.id, `${FILE} could not be read`);
  } else {
    let granite: KitMaterial | Error;
    try {
      granite = await graniteMaterial(imageLoader(kitsRoot));
    } catch (e) {
      granite = e as Error;
    }
    const heath = heathMaterial();
    const nodes = byTopNode(meshes);
    for (const e of ENTRIES) {
      const missing = e.nodes.filter((n) => !nodes.has(n));
      if (missing.length > 0) {
        unbound(e.id, `${FILE} has no top-level node ${missing.join(', ')}`);
        continue;
      }
      const parts: SourceMesh[] = e.nodes.flatMap((n) =>
        nodes.get(n)!.map((m) => ({ name: m.name, primitives: m.primitives.map((p) => (p.slot in COLOR_SCALE ? withSlot(p, p.slot, scaledColors(p, COLOR_SCALE[p.slot])) : p)) })),
      );
      const prims = parts.flatMap((m) => m.primitives);
      const materials: Record<string, KitMaterial> = {};
      let failed: string | undefined;
      for (const slot of new Set(prims.map((p) => p.slot))) {
        if (slot === 'heath') materials.heath = heath;
        else if (slot === 'granite' && !(granite instanceof Error)) materials.granite = { ...granite, wrap: uvsLeaveUnit(prims.filter((p) => p.slot === slot)) ? 'repeat' : 'clamp' };
        else failed = slot === 'granite' ? `granite maps: ${(granite as Error).message}` : `slot ${slot} has no material in models.js`;
      }
      if (failed !== undefined) {
        unbound(e.id, failed);
        continue;
      }
      const asset = makeAsset({ id: e.id, kind: 'rock', parts, materials, provenance: { kit: KIT, file: FILE, node: e.nodes.join('+'), licence: LICENCE } });
      const longest = Math.max(...assetSize(asset));
      if (longest >= MAX_ROCK_SIDE) {
        unbound(e.id, `longest side ${longest.toFixed(2)} m is not under ${MAX_ROCK_SIDE} m`);
        continue;
      }
      assets.push(asset);
    }
  }
  requireAtLeast('loadVale', kitsRoot, assets, 'rock', MIN_ROCKS, ` (each under ${MAX_ROCK_SIDE} m)`);
  return assets;
}
