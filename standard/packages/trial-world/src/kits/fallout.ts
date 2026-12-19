/**
 * crpg-fallout's pieces: the seven sandstone boulders of `public/models/boulders.glb`, the fractured
 * overpass of `viaduct.glb` cut into an approach (abutment) and the span, and the twelve furniture and
 * cargo pieces of `hearth.glb` (all read only), with the game's material logic baked into plain images.
 *
 * Derived from these game files, rule by rule:
 * - `src/assets.js` `assemble()`: the material is chosen by node name, not by the glTF material (the
 *   files' `Alloy.00N` names are Blender leftovers): `Soft*` cloth, `Road*` road, `Mesa*` sandstone,
 *   anything else alloy. Here the slots are renamed to those four names. All four are
 *   `MeshStandardMaterial({...maps, vertexColors: true})`: `vertexColor: 'tint'` (the GLBs' COLOR_0 is
 *   Blender vertex AO and tint).
 * - `src/assets.js` `maps()` / `texture()`: `<name>.webp` (sRGB), `<name>-n.webp` (normal) and
 *   `<name>-orm.webp` bound as aoMap (r), roughnessMap (g) and metalnessMap (b). The four atlases used
 *   here (plates, textile, infrastructure, sandstone) load with `flip = false` and `flipY = false` on
 *   glTF UVs, so v = 0 is the top row: `flipV: false`. Only sandstone sets RepeatWrapping, and the
 *   boulders' UVs stay inside 0..1: every material is `clamp`.
 * - The `MeshStandardMaterial` parameters, baked per texel of the orm file: `orm.r = 1 + (r - 1) *
 *   aoMapIntensity` (alloy .97, others 1), `orm.g = min(1, roughness * g)` (alloy .93, cloth 1.04, road
 *   .995, sandstone 1.04), `orm.b = metalness * b` (alloy .63, road .715, cloth and sandstone 0).
 *   `normalScale` is (s, -s) with s = .97 (alloy, cloth), 1.33 (road), 2.1 (sandstone): the negative y
 *   undoes three.js's +v-up tangent frame on a flipY = false texture, so the maps are +Y up as stored
 *   (the curl measured in groundSets.ts for arroyo, blacktop and sandstone); here x and y are scaled by
 *   s and green is kept.
 * - `src/world.js`: `span.material.color.setRGB(.731, .776, .922)` on RoadSpan; multiplied into the road
 *   base colour (only RoadSpan uses it here). `src/sheetMetal.js` `ageSteel(span, wear)` adds a
 *   procedural weathering in object space with view-dependent terms: not expressible, dropped.
 * - `src/hearth.js` `cargoLight()` (every hearth piece but the lamp sits in the cargo batches): cloth
 *   texels at u > .5, .25 < v < .5 get `roughness = clamp(.687 r, .394, .682)` and `diffuse *= (.859,
 *   .906, 1.116)`; baked into the cloth images. Its added pavement bounce and sheen are lighting: dropped.
 *   `lamp()` adds a procedural glass ball, halo and point light to OilLamp at runtime: not in the kit.
 * - The bridge: viaduct.glb holds no separate end piece (RoadRail and RoadEnd are guardrail parts,
 *   RoadGantry a sign gantry, RoadPower a utility pole; none is taken). tools/span.py builds RoadSpan as
 *   nine deck slabs from x = -8 to 23, the road approaching at the left and four piers from x = 8.5.
 *   It is cut at the joint between the third and fourth slab (x = 6.46): every connected piece (welded
 *   by position) that lies wholly at x <= 6.46 forms `RoadSpanApproach` (role `abutment`, the ramp up
 *   from the ground), everything else `RoadSpan` (role `span`, the piers and the broken deck).
 * - Not taken: `MesaRim`, a 27 m cliff shelf that world.js places once as a backdrop.
 */
import type { GateLog, RawImage, SourceMesh, SourcePrimitive } from '@pof-std/engine-cook';
import {
  SRGB_TO_LINEAR, assetSize, byTopNode, clamp, imageLoader, makeAsset, mapTexels, readKitGlb, requireAtLeast, scaledNormal, toSrgb,
  uvsLeaveUnit, withSlot, type KitAsset, type KitKind, type KitMaterial,
} from './kitTypes.ts';

const KIT = 'crpg-fallout';
const LICENCE: Record<string, string> = {
  'public/models/boulders.glb': 'self-made (crpg-fallout ASSETS.md "Scope and licences" and "Canyon scrub": public/models/boulders.glb from tools/boulders.py; sandstone maps from built-in image_gen art)',
  'public/models/viaduct.glb': 'self-made (crpg-fallout ASSETS.md "Scope and licences" and "Overpass": public/models/viaduct.glb from tools/span.py and tools/spall.py; infrastructure maps from built-in image_gen art)',
  'public/models/hearth.glb': 'self-made (crpg-fallout ASSETS.md "Scope and licences" and "Traveling households": public/models/hearth.glb from tools/domestic.py; plates and textile maps from built-in image_gen art)',
};
const MIN_FURNITURE = 4;
const MAX_FURNITURE_SIDE = 2.5;
/** The vale gives at least nine rocks; twelve are needed in all. */
const MIN_ROCKS = 3;
/** The joint between RoadSpan's third and fourth deck slabs (tools/span.py `overpass()`). */
const APPROACH_CUT = 6.46;

type Slot = 'alloy' | 'cloth' | 'road' | 'sandstone';
const slotOf = (node: string): Slot => (node.startsWith('Soft') ? 'cloth' : node.startsWith('Road') ? 'road' : node.startsWith('Mesa') ? 'sandstone' : 'alloy');

interface Finish {
  maps: string;
  normalScale: number;
  roughness: number;
  metalness: number;
  aoIntensity: number;
  repeat: boolean;
  tint?: [number, number, number];
  /** cargoLight's cloth region. */
  cargoCloth?: boolean;
}
const FINISH: Record<Slot, Finish> = {
  alloy: { maps: 'plates', normalScale: 0.97, roughness: 0.93, metalness: 0.63, aoIntensity: 0.97, repeat: false },
  cloth: { maps: 'textile', normalScale: 0.97, roughness: 1.04, metalness: 0, aoIntensity: 1, repeat: false, cargoCloth: true },
  road: { maps: 'infrastructure', normalScale: 1.33, roughness: 0.995, metalness: 0.715, aoIntensity: 1, repeat: false, tint: [0.731, 0.776, 0.922] },
  sandstone: { maps: 'sandstone', normalScale: 2.1, roughness: 1.04, metalness: 0, aoIntensity: 1, repeat: true },
};

async function finishMaterial(load: (f: string) => Promise<RawImage>, f: Finish): Promise<KitMaterial> {
  const dir = `${KIT}/public/maps/${f.maps}`;
  const sources = [`${dir}.webp`, `${dir}-n.webp`, `${dir}-orm.webp`];
  const [map, normal, ormSrc] = await Promise.all(sources.map(load));
  const hidden = (x: number, y: number, W: number, H: number): boolean => {
    if (!f.cargoCloth) return false;
    const u = (x + 0.5) / W;
    const v = (y + 0.5) / H;
    return u > 0.5 && v > 0.25 && v < 0.5;
  };
  const tint = f.tint ?? [1, 1, 1];
  const baseColor = mapTexels(map, (s, o, out, x, y) => {
    const hide = hidden(x, y, map.width, map.height);
    const k = hide ? [0.859, 0.906, 1.116] : [1, 1, 1];
    for (let c = 0; c < 3; c++) out[o + c] = f.tint === undefined && !hide ? s[o + c] : toSrgb(SRGB_TO_LINEAR[s[o + c]] * tint[c] * k[c]);
  });
  const orm = mapTexels(ormSrc, (s, o, out, x, y) => {
    let rough = Math.min(1, (f.roughness * s[o + 1]) / 255);
    if (hidden(x, y, ormSrc.width, ormSrc.height)) rough = clamp(0.687 * rough, 0.394, 0.682);
    out[o] = Math.round(255 + (s[o] - 255) * f.aoIntensity);
    out[o + 1] = Math.round(255 * rough);
    out[o + 2] = Math.round(f.metalness * s[o + 2]);
  });
  return { baseColor, normal: scaledNormal(normal, f.normalScale), orm, vertexColor: 'tint', alpha: 'opaque', wrap: 'clamp', flipV: false, sources };
}

/** The triangles of `p` that `keep` accepts, with only the vertices they use. */
function subset(p: SourcePrimitive, keep: (t: number) => boolean): SourcePrimitive {
  const n = p.positions.length / 3;
  const remap = new Int32Array(n).fill(-1);
  const tris: number[] = [];
  let count = 0;
  for (let t = 0; t < p.indices.length; t += 3) {
    if (!keep(t)) continue;
    for (let k = 0; k < 3; k++) {
      const v = p.indices[t + k];
      if (remap[v] < 0) remap[v] = count++;
      tris.push(remap[v]);
    }
  }
  const pick = (a: Float32Array, w: number): Float32Array => {
    const out = new Float32Array(count * w);
    for (let v = 0; v < n; v++) if (remap[v] >= 0) for (let c = 0; c < w; c++) out[remap[v] * w + c] = a[v * w + c];
    return out;
  };
  const q: SourcePrimitive = { slot: p.slot, positions: pick(p.positions, 3), indices: Uint32Array.from(tris) };
  if (p.normals !== undefined) q.normals = pick(p.normals, 3);
  if (p.uvs !== undefined) q.uvs = pick(p.uvs, 2);
  if (p.colors !== undefined) q.colors = pick(p.colors, 4);
  return q;
}

/** Splits `p` into the connected pieces (welded by position) lying wholly at x <= cut, and the rest. */
function cutAtX(p: SourcePrimitive, cut: number): [SourcePrimitive, SourcePrimitive] {
  const n = p.positions.length / 3;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const join = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(p.positions[i * 3] * 1e4)},${Math.round(p.positions[i * 3 + 1] * 1e4)},${Math.round(p.positions[i * 3 + 2] * 1e4)}`;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, i);
    else join(i, first);
  }
  for (let t = 0; t < p.indices.length; t += 3) {
    join(p.indices[t], p.indices[t + 1]);
    join(p.indices[t], p.indices[t + 2]);
  }
  const maxX = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    maxX.set(r, Math.max(maxX.get(r) ?? -Infinity, p.positions[i * 3]));
  }
  const near = (t: number): boolean => maxX.get(find(p.indices[t]))! <= cut;
  return [subset(p, near), subset(p, (t) => !near(t))];
}

interface Entry {
  file: string;
  node: string;
  kind: KitKind;
}
const ENTRIES: Entry[] = [
  ...[0, 1, 2, 3, 4, 5, 6].map((i): Entry => ({ file: 'public/models/boulders.glb', node: `Mesa${i}`, kind: 'rock' })),
  { file: 'public/models/viaduct.glb', node: 'RoadSpan', kind: 'bridge' },
  ...['Holdall', 'Munitions', 'Fuel', 'SoftCrate', 'Sunwheel', 'Clay', 'DrumPot', 'OilLamp', 'Flask', 'Tin', 'SoftTable', 'SoftChair'].map(
    (node): Entry => ({ file: 'public/models/hearth.glb', node, kind: 'furniture' }),
  ),
];

/** The boulders, the bridge pieces and the furniture of crpg-fallout (see the header for each rule). */
export async function loadFallout(kitsRoot: string, log: GateLog): Promise<KitAsset[]> {
  const load = imageLoader(kitsRoot);
  const files = [...new Set(ENTRIES.map((e) => e.file))];
  const read = new Map(await Promise.all(files.map(async (f) => [f, await readKitGlb(kitsRoot, KIT, f, log)] as const)));
  const unbound = (id: string, why: string): void => log.add({ gate: 'kit-asset-unbound', state: 'warn', subject: `${KIT}#${id}`, detail: why });

  const bound: { e: Entry; parts: SourceMesh[] }[] = [];
  for (const e of ENTRIES) {
    const meshes = read.get(e.file);
    const nodes = meshes === undefined ? undefined : byTopNode(meshes);
    const list = nodes?.get(e.node);
    if (list === undefined) {
      unbound(e.node, meshes === undefined ? `${e.file} could not be read` : `${e.file} has no top-level node ${e.node}`);
      continue;
    }
    const slot = slotOf(e.node);
    bound.push({ e, parts: list.map((m) => ({ name: m.name, primitives: m.primitives.map((p) => withSlot(p, slot)) })) });
  }

  const slots = [...new Set(bound.map((x) => slotOf(x.e.node)))];
  const shared = new Map<Slot, KitMaterial | Error>();
  await Promise.all(
    slots.map(async (s) => {
      try {
        shared.set(s, await finishMaterial(load, FINISH[s]));
      } catch (err) {
        shared.set(s, err as Error);
      }
    }),
  );

  const assets: KitAsset[] = [];
  for (const { e, parts } of bound) {
    const slot = slotOf(e.node);
    const m = shared.get(slot)!;
    if (m instanceof Error) {
      unbound(e.node, `${slot} maps: ${m.message}`);
      continue;
    }
    const provenance = { kit: KIT, file: e.file, node: e.node, licence: LICENCE[e.file] };
    const material = (prims: SourcePrimitive[]): Record<string, KitMaterial> => ({ [slot]: { ...m, wrap: FINISH[slot].repeat && uvsLeaveUnit(prims) ? 'repeat' : 'clamp' } });
    if (e.kind === 'bridge') {
      const halves = parts.flatMap((mesh) => mesh.primitives).map((p) => cutAtX(p, APPROACH_CUT));
      const near = halves.map((h) => h[0]).filter((p) => p.indices.length > 0);
      const far = halves.map((h) => h[1]).filter((p) => p.indices.length > 0);
      for (const [id, role, prims] of [[`${e.node}Approach`, 'abutment', near], [e.node, 'span', far]] as const) {
        if (prims.length === 0) {
          unbound(id, `nothing of ${e.node} lies on the ${role === 'abutment' ? 'near' : 'far'} side of x = ${APPROACH_CUT}`);
          continue;
        }
        assets.push(makeAsset({ id, kind: 'bridge', bridgeRole: role, parts: [{ name: id, primitives: [...prims] }], materials: material([...prims]), provenance }));
      }
      continue;
    }
    const prims = parts.flatMap((mesh) => mesh.primitives);
    const asset = makeAsset({ id: e.node, kind: e.kind, parts, materials: material(prims), provenance });
    const longest = Math.max(...assetSize(asset));
    if (e.kind === 'furniture' && longest >= MAX_FURNITURE_SIDE) {
      unbound(e.node, `longest side ${longest.toFixed(2)} m is not under ${MAX_FURNITURE_SIDE} m`);
      continue;
    }
    assets.push(asset);
  }

  const bridge = assets.filter((a) => a.kind === 'bridge');
  if (!bridge.some((a) => a.bridgeRole === 'abutment') || !bridge.some((a) => a.bridgeRole === 'span')) {
    const names = bridge.map((a) => `${a.id} (${a.bridgeRole})`).join(', ');
    throw new Error(`loadFallout: found ${bridge.length} bridge assets under ${kitsRoot}${names ? ` (${names})` : ''}, an abutment and a span are needed`);
  }
  requireAtLeast('loadFallout', kitsRoot, assets, 'furniture', MIN_FURNITURE, ` (each under ${MAX_FURNITURE_SIDE} m)`);
  requireAtLeast('loadFallout', kitsRoot, assets, 'rock', MIN_ROCKS);
  return assets;
}
