/**
 * browser-strategy's town: ten buildings, two yard props and three market wares from `public/town.glb`, `wharf.glb`,
 * `workshops.glb`, `wares.glb` and `mill.glb` (read only), with the game's material logic baked into plain images.
 *
 * Derived from these game files, rule by rule:
 * - `src/shipyard.js` `model()`: every mesh's UVs are rewritten `v = 1 - v` ("atlas ... with bottom-left
 *   UV origin") and the atlases load with three.js's default `flipY`. Here: the same rewrite is applied
 *   to the mesh UVs and every material has `flipV: true`, so the cook's conversion lands on the same
 *   texels the game samples. Each mesh gets `finishes[child.name]` (Limewash) or else `stock`; the slot
 *   names say which: `stock`, `Limewash`, `Sail_linen` (below). glTF materials are absent in these files.
 * - `src/surfaces.js`: `stock.map` = `art/materials.png` (sRGB), `normalMap` = `roughnessMap` =
 *   `art/surface.png` (rgb normal, alpha roughness), `normalScale` 0.89, clamp wrapping (never set).
 *   Here: `normal` = surface.png rgb with x and y scaled by 0.89 (green kept: tools/materials.mjs writes
 *   +Y up, the curl measured in groundSets.ts for its sibling bankSurface.png); `wrap: 'clamp'`.
 * - `src/stock.js` (`MeshStandardMaterial({vertexColors: true, roughness: .93})` plus a shader):
 *   - map_fragment replaces "colour times texel" with a per-quadrant detail multiplier M computed from
 *     the texel and its UV quadrant (oak top-left, plaster top-right, clay bottom-left, flax bottom-right
 *     in game UVs). M is baked per texel. M reaches 3.8 (median 0.93), past what an 8-bit base colour
 *     holds, and the cook stores vertex colours as unorm8, so the factor is split: the image holds M / 1.5
 *     and the stock primitives' vertex colours are multiplied by 1.5, both clipped to 1. Over every stock
 *     vertex of the four files (sampled at its UV) that split gives 8.5 % mean relative error in the
 *     final albedo, against 13.9 % for clipping M alone (2: 10.4 %, 1.25: 9.6 %; measured 2026-12-19).
 *     `vertexColor: 'tint'` (the GLBs' COLOR_0 holds the Cycles AO and the tint; ASSETS.md, coating.js).
 *   - roughness_fragment: `roughness = .93 * clamp(a * 1.28 - .195, .441, .94)` with a = surface.png
 *     alpha; baked into `orm.g`. No occlusion map (r = 255), metalness 0 (b = 0).
 *   - emissivemap_fragment: the paper lanterns, the atlas strip u > .986, v < .494 (game UVs) on red
 *     vertices, get ribs, rings and a glowing core; `diffuse *= paper * .73` and an emissive term. Baked
 *     for the whole strip into `baseColor` and `emissive` (every stock vertex in the strip is red in all
 *     four files, so the vertex test drops out). Not expressible: the view term `inward` (taken as 1,
 *     face-on) and screen-space `fwidth` (taken at one texel, which fades the ribs out); the emissive
 *     peak (about 3.6 in red) is clipped to 1.
 * - `src/coating.js` with `art/limewash.png` and `art/limewashSurface.png` (the `Limewash` node of
 *   mill.glb): vertex colours, colour map as is, normal rgb at strength 1, `roughness = 1 * a` into
 *   `orm.g`; `wrapS` repeat, so `repeat` when the mesh's UVs leave 0..1 (they do not: `clamp`).
 * - `src/sailcloth.js` `tensionedCloth()` (the `Sail_linen` node): a stock clone whose map_fragment is
 *   `diffuse *= (.76, .742, .817) * clamp(.922 + 1.23 * (fibres - .38), .62, 1.26)` with fibres the
 *   texel's luminance, constant roughness .91, normal strength .32, and `emissive += diffuse * .067`.
 *   Baked: base colour from the formula, flat orm, the scaled normal, and an emissive of .067 times the
 *   formula times the sail's mean vertex colour (the format's emissive is not multiplied by vertex
 *   colour). Not expressible: its morph targets and double-sidedness (the asset keeps the rest pose).
 * - `src/sailcloth.js` `windmill()` and `src/harbour.js` (`cargo[0].add(models.mill)`): the mill is
 *   placed as the whole file, so `Stone_mill`, `Limewash`, `Sail_wheel` and `Sail_linen` form one asset,
 *   `Stone_mill` (the only asset made of several top-level nodes); the sails stay at rest.
 * - `src/town.js` and `src/addresses.js` place the buildings with per-placement scales; those are
 *   placement choices, so the assets keep the kit's own size.
 * Not taken: hand props animated by the crew (Rolling_pin, Dough, Landing_net, Jack_plane, Shaving) and
 * quay or shop fittings that attach to a particular building (Derrick, Loading_bay, Pantry, Veranda).
 */
import type { GateLog, RawImage, SourceMesh, SourcePrimitive } from '@pof-std/engine-cook';
import { repack } from '@pof-std/engine-cook';
import {
  SRGB_TO_LINEAR, byTopNode, clamp, flatImage, imageLoader, makeAsset, mapTexels, mix, readKitGlb, requireAtLeast, scaledColors,
  scaledNormal, smoothstep, toSrgb, uvsLeaveUnit, withSlot, type KitAsset, type KitKind, type KitMaterial,
} from './kitTypes.ts';

const KIT = 'browser-strategy';
/** The split of the stock detail multiplier between the image and the vertex colours (see above). */
const STOCK_SPLIT = 1.5;
const MIN_BUILDINGS = 6;
const MIN_BUILDING_SIDE = 4;

const LICENCE: Record<string, string> = {
  'public/town.glb': 'Self-made (browser-strategy ASSETS.md: public/town.glb, art/architecture.py and art/shops.py; atlases art/materials.png and art/surface.png)',
  'public/wharf.glb': 'Self-made (browser-strategy ASSETS.md: public/wharf.glb, art/wharf.py with art/architecture.py and art/freight.py; atlases art/materials.png and art/surface.png)',
  'public/workshops.glb': 'Self-made (browser-strategy ASSETS.md: public/workshops.glb, art/workshops.py; atlases art/materials.png and art/surface.png)',
  'public/wares.glb': 'Self-made (browser-strategy ASSETS.md: public/wares.glb, art/market.py; atlases art/materials.png and art/surface.png)',
  'public/mill.glb': 'Self-made (browser-strategy ASSETS.md: public/mill.glb, art/mill.py and art/forge.py; Sail_linen from art/tension.py; art/limewash.png and art/limewashSurface.png from tools/limewash.mjs)',
};

interface Entry {
  file: string;
  id: string;
  kind: KitKind;
  nodes: string[];
}
const b = (file: string, id: string, kind: KitKind = 'building', nodes = [id]): Entry => ({ file: `public/${file}.glb`, id, kind, nodes });
const ENTRIES: Entry[] = [
  b('town', 'Tea_Inn'), b('town', 'Fruit_Market'), b('town', 'Bakery'), b('town', 'Warehouse'), b('town', 'Cottage'), b('town', 'Country_House'),
  b('wharf', 'Storehouse'), b('wharf', 'Bales', 'furniture'), b('wharf', 'Bundled_cane', 'furniture'),
  b('workshops', 'Net_house'), b('workshops', 'Boatwright'),
  // The market wares the game sets out at its stalls (addresses.js stalls()); the town puts one group on its square.
  b('wares', 'Barrels', 'furniture'), b('wares', 'Freight', 'furniture'), b('wares', 'Baskets', 'furniture'),
  b('mill', 'Stone_mill', 'building', ['Stone_mill', 'Limewash', 'Sail_wheel', 'Sail_linen']),
];

/** The slot a node's primitives get: the game's material for that node (shipyard.js, sailcloth.js). */
const slotOf = (node: string): string => (node === 'Limewash' || node === 'Sail_linen' ? node : 'stock');

const BASE = { vertexColor: 'tint', alpha: 'opaque', wrap: 'clamp', flipV: true } as const;

/** The stock material (surfaces.js, stock.js), baked per texel of materials.png in game UVs. */
async function stockMaterial(load: (f: string) => Promise<RawImage>): Promise<KitMaterial> {
  const sources = [`${KIT}/art/materials.png`, `${KIT}/art/surface.png`];
  const [colors, surface] = await Promise.all(sources.map(load));
  const W = colors.width;
  const H = colors.height;
  const emissive = new Uint8Array(W * H * 4);
  const fwSpine = 10 / (0.00828 * W);
  const baseColor = mapTexels(colors, (s, o, out, x, y) => {
    const u = (x + 0.5) / W;
    const v = 1 - (y + 0.5) / H;
    const sx = u >= 0.5 ? 1 : 0;
    const sy = v >= 0.5 ? 1 : 0;
    const sw = [SRGB_TO_LINEAR[s[o]], SRGB_TO_LINEAR[s[o + 1]], SRGB_TO_LINEAR[s[o + 2]]];
    const base = [
      mix(mix(0.54, 0.69, sx), mix(0.235, 0.78, sx), sy),
      mix(mix(0.18, 0.46, sx), mix(0.092, 0.61, sx), sy),
      mix(mix(0.065, 0.25, sx), mix(0.03, 0.41, sx), sy),
    ];
    const det = [sw[0] / base[0], sw[1] / base[1], sw[2] / base[2]];
    const value = det[0] * 0.35 + det[1] * 0.52 + det[2] * 0.13;
    const k = 0.13 + 0.34 * sx * sy;
    const timber = (1 - sx) * sy;
    const plaster = sx * sy;
    const fired = (1 - sx) * (1 - sy);
    const f = mix(0.81, 1.017, sy);
    const firedK = 1 + fired * clamp((value - 1) * 0.867, -0.37, 0.52);
    const tTimber = [0.963, 1.074, 1.195];
    const tPlaster = [1.11, 1.114, 1.19];
    const m = [0, 1, 2].map((c) => mix(1, Math.min(mix(value, det[c], k), 2.84), f) * mix(1, tTimber[c], timber) * mix(1, tPlaster[c], plaster) * firedK);
    emissive[o + 3] = 255;
    if (u > 0.986 && v < 0.494) {
      const wx = (u - 0.988) / 0.00828;
      const wy = (v - 0.02) / 0.46;
      const band = 0.53 * wy + 2.17 * clamp(wy - 0.4, 0, 0.2) + 0.18 * clamp(wy - 0.6, 0, 0.2);
      const spine = wx * 10;
      const fr = spine + 0.5 - Math.floor(spine + 0.5);
      const cage = 1 - smoothstep(0.019, 0.087 + 0.32 * fwSpine, Math.abs(fr - 0.5));
      const rods = cage * (1 - smoothstep(0.27, 0.862, fwSpine));
      const dBand = (0.53 + (wy > 0.4 && wy < 0.6 ? 2.17 : 0) + (wy > 0.6 && wy < 0.8 ? 0.18 : 0)) / (0.46 * H);
      const coil = band * 16;
      const ridge = 0.5 + 0.5 * Math.cos(2 * Math.PI * coil);
      const rings = ridge * ridge * (1 - smoothstep(0.293, 0.822, 16 * dBand));
      const paper = 1 - 0.527 * rods - 0.176 * rings;
      const center = 1 - smoothstep(0.043, 0.525, Math.abs(band - 0.529));
      const core = center * center; // inward = 1
      for (let c = 0; c < 3; c++) m[c] *= paper * 0.73;
      emissive[o] = toSrgb(paper * (0.468 + center * 0.872 + core * 2.287));
      emissive[o + 1] = toSrgb(paper * (0.012 + center * 0.069 + core * 0.822));
      emissive[o + 2] = toSrgb(paper * (0.002 + center * 0.009 + core * 0.224));
    }
    for (let c = 0; c < 3; c++) out[o + c] = toSrgb(m[c] / STOCK_SPLIT);
  });
  const rough = mapTexels(surface, (s, o, out) => {
    out[o] = Math.round(255 * 0.93 * clamp((s[o + 3] / 255) * 1.28 - 0.195, 0.441, 0.94));
  });
  const orm = await repack([{ image: flatImage(255, 255, 255), from: 0 }, { image: rough, from: 0 }], surface.width, surface.height);
  return { ...BASE, baseColor, normal: scaledNormal(surface, 0.89), orm, emissive: { width: W, height: H, rgba: emissive }, sources };
}

/** coating.js with the limewash maps. */
async function limewashMaterial(load: (f: string) => Promise<RawImage>): Promise<KitMaterial> {
  // limewash.png has no alpha channel, so the decoded image's alpha is already 255.
  const sources = [`${KIT}/art/limewash.png`, `${KIT}/art/limewashSurface.png`];
  const [baseColor, surface] = await Promise.all(sources.map(load));
  const orm = await repack([{ image: flatImage(255, 255, 255), from: 0 }, { image: surface, from: 3 }], surface.width, surface.height);
  return { ...BASE, baseColor, normal: scaledNormal(surface, 1), orm, sources };
}

/** sailcloth.js `tensionedCloth()`; `tint` is the sail's mean vertex colour, for the emissive term. */
async function linenMaterial(load: (f: string) => Promise<RawImage>, tint: [number, number, number]): Promise<KitMaterial> {
  const sources = [`${KIT}/art/materials.png`, `${KIT}/art/surface.png`];
  const [colors, surface] = await Promise.all(sources.map(load));
  const W = colors.width;
  const H = colors.height;
  const emissive = new Uint8Array(W * H * 4);
  const weave = [0.76, 0.742, 0.817];
  const baseColor = mapTexels(colors, (s, o, out) => {
    const fibres = SRGB_TO_LINEAR[s[o]] * 0.28 + SRGB_TO_LINEAR[s[o + 1]] * 0.61 + SRGB_TO_LINEAR[s[o + 2]] * 0.11;
    const k = clamp(0.922 + 1.23 * (fibres - 0.38), 0.62, 1.26);
    for (let c = 0; c < 3; c++) {
      out[o + c] = toSrgb(weave[c] * k);
      emissive[o + c] = toSrgb(0.067 * weave[c] * k * tint[c]);
    }
    emissive[o + 3] = 255;
  });
  return { ...BASE, baseColor, normal: scaledNormal(surface, 0.32), orm: flatImage(255, Math.round(0.91 * 255), 0), emissive: { width: W, height: H, rgba: emissive }, sources };
}

/** The game's UV rewrite (shipyard.js) and slot binding for one node's primitives. */
function bindNode(m: SourceMesh, node: string): SourceMesh {
  const slot = slotOf(node);
  return {
    name: m.name,
    primitives: m.primitives.map((p): SourcePrimitive => {
      const q = withSlot(p, slot, slot === 'stock' ? scaledColors(p, STOCK_SPLIT) : undefined);
      if (p.uvs !== undefined) {
        const uvs = new Float32Array(p.uvs.length);
        for (let i = 0; i < uvs.length; i += 2) {
          uvs[i] = p.uvs[i];
          uvs[i + 1] = 1 - p.uvs[i + 1];
        }
        q.uvs = uvs;
      }
      return q;
    }),
  };
}

function meanColor(prims: SourcePrimitive[]): [number, number, number] {
  const sum = [0, 0, 0];
  let n = 0;
  for (const p of prims) {
    if (p.colors === undefined) continue;
    for (let i = 0; i < p.colors.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += p.colors[i + c];
    n += p.colors.length / 4;
  }
  return n === 0 ? [1, 1, 1] : [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** The buildings and yard props of browser-strategy (see the header for how each rule was carried over). */
export async function loadStrategyTown(kitsRoot: string, log: GateLog): Promise<KitAsset[]> {
  const load = imageLoader(kitsRoot);
  const files = [...new Set(ENTRIES.map((e) => e.file))];
  const read = new Map(await Promise.all(files.map(async (f) => [f, await readKitGlb(kitsRoot, KIT, f, log)] as const)));
  const unbound = (id: string, why: string): void => log.add({ gate: 'kit-asset-unbound', state: 'warn', subject: `${KIT}#${id}`, detail: why });

  const parts = new Map<string, SourceMesh[]>();
  for (const e of ENTRIES) {
    const meshes = read.get(e.file);
    if (meshes === undefined) {
      unbound(e.id, `${e.file} could not be read`);
      continue;
    }
    const nodes = byTopNode(meshes);
    const missing = e.nodes.filter((n) => !nodes.has(n));
    if (missing.length > 0) {
      unbound(e.id, `${e.file} has no top-level node ${missing.join(', ')}`);
      continue;
    }
    parts.set(e.id, e.nodes.flatMap((n) => nodes.get(n)!.map((m) => bindNode(m, n))));
  }

  const slotsUsed = new Set([...parts.values()].flatMap((ms) => ms.flatMap((m) => m.primitives.map((p) => p.slot))));
  const linenPrims = [...parts.values()].flatMap((ms) => ms.flatMap((m) => m.primitives.filter((p) => p.slot === 'Sail_linen')));
  const makers: Record<string, () => Promise<KitMaterial>> = {
    stock: () => stockMaterial(load),
    Limewash: () => limewashMaterial(load),
    Sail_linen: () => linenMaterial(load, meanColor(linenPrims)),
  };
  const shared = new Map<string, KitMaterial | Error>();
  await Promise.all(
    [...slotsUsed].map(async (slot) => {
      try {
        shared.set(slot, await makers[slot]());
      } catch (e) {
        shared.set(slot, e as Error);
      }
    }),
  );

  const assets: KitAsset[] = [];
  for (const e of ENTRIES) {
    const ms = parts.get(e.id);
    if (ms === undefined) continue;
    const prims = ms.flatMap((m) => m.primitives);
    const materials: Record<string, KitMaterial> = {};
    let failed: string | undefined;
    for (const slot of new Set(prims.map((p) => p.slot))) {
      const m = shared.get(slot);
      if (m === undefined || m instanceof Error) {
        failed = `material ${slot}: ${m?.message ?? 'not built'}`;
        break;
      }
      const ownPrims = prims.filter((p) => p.slot === slot);
      materials[slot] = { ...m, wrap: slot === 'Limewash' && uvsLeaveUnit(ownPrims) ? 'repeat' : 'clamp' };
    }
    if (failed !== undefined) {
      unbound(e.id, failed);
      continue;
    }
    const asset = makeAsset({ id: e.id, kind: e.kind, parts: ms, materials, provenance: { kit: KIT, file: e.file, node: e.nodes.join('+'), licence: LICENCE[e.file] } });
    if (e.kind === 'building') {
      const side = Math.min(asset.footprint.max[0] - asset.footprint.min[0], asset.footprint.max[1] - asset.footprint.min[1]);
      if (side < MIN_BUILDING_SIDE) {
        unbound(e.id, `footprint's shorter side is ${side.toFixed(2)} m, below ${MIN_BUILDING_SIDE} m`);
        continue;
      }
    }
    assets.push(asset);
  }
  requireAtLeast('loadStrategyTown', kitsRoot, assets, 'building', MIN_BUILDINGS, ` (each at least ${MIN_BUILDING_SIDE} m on its shorter side)`);
  return assets;
}
