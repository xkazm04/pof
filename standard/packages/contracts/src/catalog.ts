/**
 * `pof.catalog/2` and `pof.catalog-shard/2` (and revision 1 of both, still read): the catalog of a cooked world.
 *
 * The catalog root lists the shards and carries the whole-world coarse visual; each shard is
 * self-contained: every index inside it refers to that shard's own `resources` or `materials`
 * (a resource shared by many shards is described in each). Resources are content-addressed blobs
 * (`sha256`); a layer's `resources` list names everything that must be resident to draw it.
 *
 * The format revision is the number in `format` (not the document's `revision`, which counts the world's content
 * revisions). Revision 2 adds what lighting needs: a material's `kind`, `family` and `alphaCutoff`, and a placement's
 * `tint` and `light` sample. A writer writes revision 2 only. Revision 1 (the cooked control world) still parses and
 * refuses every revision 2 field, so nothing can write a half-new `/1`; readers take its defaults (kind `standard`, no
 * family, white tint, light 255 and 255) from `@pof-std/engine-world`'s readers. A world's root catalog and its shards
 * are one revision; that is checked where a world is opened, because one document cannot see the other.
 */
import { z } from 'zod';
import { RelPath, Sha256, Slug, addDuplicateIssues, runParse, type ParseResult } from './common.ts';

/** What a writer writes. */
export const CATALOG_FORMAT = 'pof.catalog/2' as const;
export const CATALOG_SHARD_FORMAT = 'pof.catalog-shard/2' as const;
/** Revision 1, read only: the phase 2 worlds, the cooked control world among them. */
export const CATALOG_FORMAT_R1 = 'pof.catalog/1' as const;
export const CATALOG_SHARD_FORMAT_R1 = 'pof.catalog-shard/1' as const;

/** What a material is drawn as. */
export const MATERIAL_KINDS = ['standard', 'water'] as const;
/**
 * A `water` material's mesh carries the water's depth in its vertex colour's alpha: (waterline - terrain height) over
 * this many metres, clamped to 0..1, as 0..255 (rgb white). The cook and every shader share this one number.
 */
export const WATER_DEPTH_RANGE_METRES = 4;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
/** The look family of a material: it picks look parameters, never a pipeline. Defined here once for every package. */
export const MATERIAL_FAMILIES = ['ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted'] as const;
export type MaterialFamily = (typeof MATERIAL_FAMILIES)[number];

/** The format revision of a catalog or shard document. */
export function catalogRevision(doc: { format: string }): 1 | 2 {
  return doc.format === CATALOG_FORMAT_R1 || doc.format === CATALOG_SHARD_FORMAT_R1 ? 1 : 2;
}

/** Index into a `resources` or `materials` table. */
const Index = z.number().int().min(0);
const Count = z.number().int().min(1);
/** An entity id: a positive 32-bit number (plan D9; the kernel stores it as a u32). */
const EntityId = z.number().int().min(1).max(4_294_967_295);
const Num = z.number();
const Vec2 = z.tuple([Num, Num]);
const Vec3 = z.tuple([Num, Num, Num]);
const Vec4 = z.tuple([Num, Num, Num, Num]);

/* ---------------------------------------------------------------- resources */

const resourceBase = { sha256: Sha256, bytes: Count, codecVersion: Count };

export const TextureLevelSchema = z.strictObject({ offset: z.number().int().min(0), bytes: Count, sha256: Sha256 });

const TextureSize = z
  .number()
  .int()
  .min(4)
  .max(8192)
  .refine((n) => n % 4 === 0, 'must be a multiple of 4');

export const TextureResourceSchema = z.strictObject({
  kind: z.literal('texture'),
  ...resourceBase,
  codec: z.literal('ktx2-uastc'),
  width: TextureSize,
  height: TextureSize,
  supercompression: z.enum(['none', 'zstd']),
  channels: z.enum(['rgb', 'rgba']),
  transfer: z.enum(['srgb', 'linear']),
  role: z.enum(['baseColor', 'normal', 'orm', 'emissive', 'light']),
  /** Texels at level 0. */
  gutter: z.number().int().min(0),
  /** From level 0 down. */
  levels: z.array(TextureLevelSchema).min(1),
});
export type TextureResource = z.infer<typeof TextureResourceSchema>;

export const MeshAttributeSchema = z.enum(['normal', 'tangent', 'uv0', 'color0']);

export const MeshResourceSchema = z.strictObject({
  kind: z.literal('mesh'),
  ...resourceBase,
  codec: z.literal('pms1'),
  vertexCount: z.number().int().min(1).max(16_777_216),
  vertexStride: z
    .number()
    .int()
    .min(8)
    .max(24)
    .refine((n) => n % 4 === 0, 'must be a multiple of 4'),
  attributes: z.array(MeshAttributeSchema),
  indexWidth: z.union([z.literal(16), z.literal(32)]),
  /** Primitive slot names. */
  slots: z.array(z.string().min(1)).min(1),
  lods: z
    .array(
      z.strictObject({
        indexCount: z
          .number()
          .int()
          .min(3)
          .refine((n) => n % 3 === 0, 'must be a multiple of 3'),
        errorMetres: z.number().min(0),
      }),
    )
    .min(1),
  /** Asset-local bounds. */
  min: Vec3,
  max: Vec3,
});
export type MeshResource = z.infer<typeof MeshResourceSchema>;

export const HeightfieldResourceSchema = z.strictObject({
  kind: z.literal('heightfield'),
  ...resourceBase,
  codec: z.literal('phf1'),
  /** Samples per side. */
  samples: z.number().int().min(2).max(1025),
  /** Metres between samples. */
  spacing: z.number().gt(0),
});
export type HeightfieldResource = z.infer<typeof HeightfieldResourceSchema>;

export const ResourceDescriptorSchema = z.discriminatedUnion('kind', [
  TextureResourceSchema,
  MeshResourceSchema,
  HeightfieldResourceSchema,
]);
export type ResourceDescriptor = z.infer<typeof ResourceDescriptorSchema>;

/* ------------------------------------------------------ materials and layers */

export const MaterialEntrySchema = z.strictObject({
  /** sRGB reflectance; alpha matters only with `alpha: 'mask'`. */
  baseColor: Index.optional(),
  /** Linear, `rgb = n * 0.5 + 0.5`: world space (terrain) or tangent space with +Y toward image row 0, per `normalSpace`. */
  normal: Index.optional(),
  /** Linear: r occlusion (255 = open), g roughness, b metal. */
  orm: Index.optional(),
  /** sRGB emitted colour, no intensity. */
  emissive: Index.optional(),
  /**
   * Linear, terrain only, for the sun direction the generator baked (255 = lit): r is sun visibility from the terrain
   * alone, g from the terrain and the static occluders that stay drawn at distance. Until the occluders are baked into g
   * a writer may write r into both.
   */
  light: Index.optional(),
  normalSpace: z.enum(['tangent', 'world', 'none']),
  vertexColor: z.enum(['none', 'tint', 'ao']),
  alpha: z.enum(['opaque', 'mask']),
  wrap: z.enum(['repeat', 'clamp']),
  uvScale: Vec2,
  uvOffset: Vec2,
  /** Revision 2, required there. */
  kind: z.enum(MATERIAL_KINDS).optional(),
  /** Revision 2; absent when no family fits. */
  family: z.enum(MATERIAL_FAMILIES).optional(),
  /** Revision 2: base colour alpha below it is cut. Required with `alpha: 'mask'`, refused with `'opaque'`. */
  alphaCutoff: z.number().gt(0).lt(1).optional(),
});
export type MaterialEntry = z.infer<typeof MaterialEntrySchema>;

const R2_MATERIAL_FIELDS = ['kind', 'family', 'alphaCutoff'] as const;
const R2_PLACEMENT_FIELDS = ['tint', 'light'] as const;
const Byte = z.number().int().min(0).max(255);

const TEXTURE_SLOTS = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;

export const PlacementSchema = z.strictObject({
  entity: EntityId,
  mesh: Index,
  /** Which LOD of the mesh this placement draws. */
  lod: Index,
  /** One material index per primitive slot of the mesh. */
  materials: z.array(Index),
  /** World = translate(t) * rotate(r) * scale(s) * asset-local: scale, then rotate, then translate. */
  t: Vec3,
  /** Unit quaternion in x, y, z, w order. */
  r: Vec4,
  /** Uniform scale. */
  s: z.number().gt(0),
  /** Revision 2: multiplies the base colour, r g b a. Default (and omitted by a writer) 255, 255, 255, 255. */
  tint: z.tuple([Byte, Byte, Byte, Byte]).optional(),
  /** Revision 2: the sun visibility and sky openness at the placement (255 = open). Default (and omitted) 255 and 255. */
  light: z.strictObject({ sun: Byte, sky: Byte }).optional(),
});
export type Placement = z.infer<typeof PlacementSchema>;

export const LayerEntrySchema = z.strictObject({
  /** Everything that must be resident for the layer. */
  resources: z.array(Index),
  /**
   * The heightfield's first sample sits at the minimum corner of the layer's cell, shard or grid and its
   * `(samples - 1) * spacing` spans it; drawn as `heightfieldTriangles(samples, stride)` (stride divides
   * samples - 1); UV = (position - min) / extent, then the material's `uvScale` / `uvOffset`.
   */
  terrain: z.strictObject({ heightfield: Index, stride: Count, material: Index, entity: EntityId }).optional(),
  placements: z.array(PlacementSchema),
});
export type LayerEntry = z.infer<typeof LayerEntrySchema>;

export const CellEntrySchema = z.strictObject({
  x: Index,
  z: Index,
  sim: z.strictObject({
    heightfield: Index,
    boxes: z.array(z.strictObject({ min: Vec3, max: Vec3, entity: EntityId })),
    interactables: z.array(
      z.strictObject({ id: Slug, kind: z.enum(['door', 'teleport']), at: Vec3, target: Slug.optional() }),
    ),
  }),
  coarse: LayerEntrySchema,
  detail: LayerEntrySchema,
  rooms: z.array(z.strictObject({ id: Slug, detail: LayerEntrySchema })).optional(),
});
export type CellEntry = z.infer<typeof CellEntrySchema>;

/* ---------------------------------------------------------- cross-field rules */

type Path = (string | number)[];
const issue = (ctx: z.RefinementCtx, path: Path, message: string) => ctx.addIssue({ code: 'custom', path, message });

/** A revision 1 document's refusal of a revision 2 field. */
const notInR1 = (format: string, field: string): string => `${format} has no ${field}: it is a revision 2 field`;

/** The material rules that depend on the format revision. */
function checkMaterialRevision(ctx: z.RefinementCtx, format: string, m: MaterialEntry, at: Path): void {
  if (catalogRevision({ format }) === 1) {
    for (const f of R2_MATERIAL_FIELDS) if (m[f] !== undefined) issue(ctx, [...at, f], notInR1(format, f));
    return;
  }
  if (m.kind === undefined) issue(ctx, [...at, 'kind'], `${format} requires kind on every material`);
  if (m.alpha === 'mask' && m.alphaCutoff === undefined) issue(ctx, [...at, 'alphaCutoff'], "alpha 'mask' requires alphaCutoff");
  if (m.alpha === 'opaque' && m.alphaCutoff !== undefined) issue(ctx, [...at, 'alphaCutoff'], "alpha 'opaque' takes no alphaCutoff");
}

/** Resource-table and material-table rules; the tables are the ones every index in the document refers to. */
function checkTables(
  ctx: z.RefinementCtx,
  format: string,
  resources: readonly ResourceDescriptor[],
  materials: readonly MaterialEntry[],
): void {
  addDuplicateIssues(ctx, resources.map((r) => r.sha256), ['resources'], 'sha256', 'resource sha256');
  resources.forEach((r, i) => {
    if (r.kind !== 'texture') return;
    const sorted = r.levels.map((l, k) => ({ l, k })).sort((a, b) => a.l.offset - b.l.offset);
    sorted.forEach(({ l, k }, n) => {
      const here: Path = ['resources', i, 'levels', k];
      if (l.offset + l.bytes > r.bytes) {
        issue(ctx, here, `level ends at ${l.offset + l.bytes}, past the resource's ${r.bytes} bytes`);
      }
      const prev = sorted[n - 1];
      if (prev && prev.l.offset + prev.l.bytes > l.offset) issue(ctx, here, `level overlaps level ${prev.k}`);
    });
  });
  materials.forEach((m, i) => {
    for (const slot of TEXTURE_SLOTS) {
      const idx = m[slot];
      if (idx !== undefined) expectKind(ctx, resources, idx, 'texture', ['materials', i, slot]);
    }
    checkMaterialRevision(ctx, format, m, ['materials', i]);
  });
}

/** Report an index outside the table, or pointing at a resource of the wrong kind. True when it is usable. */
function expectKind(
  ctx: z.RefinementCtx,
  resources: readonly ResourceDescriptor[],
  idx: number,
  kind: ResourceDescriptor['kind'],
  path: Path,
): boolean {
  const r = resources[idx];
  if (!r) {
    issue(ctx, path, `index ${idx} is outside resources (${resources.length} entries)`);
    return false;
  }
  if (r.kind !== kind) {
    issue(ctx, path, `resource ${idx} is a ${r.kind}, expected a ${kind}`);
    return false;
  }
  return true;
}

function checkLayer(
  ctx: z.RefinementCtx,
  format: string,
  layer: LayerEntry,
  at: Path,
  resources: readonly ResourceDescriptor[],
  materials: readonly MaterialEntry[],
): void {
  layer.resources.forEach((idx, i) => {
    if (idx >= resources.length) issue(ctx, [...at, 'resources', i], `index ${idx} is outside resources`);
  });
  addDuplicateIssues(ctx, layer.resources.map(String), [...at, 'resources'], null, 'resource index');
  const resident = new Set(layer.resources);
  const needResident = (idx: number, path: Path) => {
    if (idx < resources.length && !resident.has(idx)) issue(ctx, path, `resource ${idx} is not in the layer's resources`);
  };
  const useMaterial = (idx: number, path: Path) => {
    const m = materials[idx];
    if (!m) return issue(ctx, path, `index ${idx} is outside materials (${materials.length} entries)`);
    for (const slot of TEXTURE_SLOTS) {
      if (m[slot] !== undefined) needResident(m[slot], path);
    }
  };

  const t = layer.terrain;
  if (t) {
    if (expectKind(ctx, resources, t.heightfield, 'heightfield', [...at, 'terrain', 'heightfield'])) {
      needResident(t.heightfield, [...at, 'terrain', 'heightfield']);
      const intervals = (resources[t.heightfield] as HeightfieldResource).samples - 1;
      if (intervals % t.stride !== 0) {
        issue(ctx, [...at, 'terrain', 'stride'], `stride ${t.stride} does not divide the heightfield's ${intervals} intervals`);
      }
    }
    useMaterial(t.material, [...at, 'terrain', 'material']);
  }
  layer.placements.forEach((p, i) => {
    const here: Path = [...at, 'placements', i];
    const meshOk = expectKind(ctx, resources, p.mesh, 'mesh', [...here, 'mesh']);
    if (meshOk) needResident(p.mesh, [...here, 'mesh']);
    const mesh = meshOk ? (resources[p.mesh] as MeshResource) : undefined;
    if (mesh) {
      if (p.lod >= mesh.lods.length) issue(ctx, [...here, 'lod'], `lod ${p.lod} but the mesh has ${mesh.lods.length} lods`);
      if (p.materials.length !== mesh.slots.length) {
        issue(ctx, [...here, 'materials'], `${p.materials.length} materials for ${mesh.slots.length} mesh slots`);
      }
    }
    p.materials.forEach((m, k) => useMaterial(m, [...here, 'materials', k]));
    if (catalogRevision({ format }) === 1) {
      for (const f of R2_PLACEMENT_FIELDS) if (p[f] !== undefined) issue(ctx, [...here, f], notInR1(format, f));
    }
  });
}

function checkMeshes(ctx: z.RefinementCtx, resources: readonly ResourceDescriptor[]): void {
  resources.forEach((r, i) => {
    if (r.kind !== 'mesh') return;
    addDuplicateIssues(ctx, r.attributes, ['resources', i, 'attributes'], null, 'attribute');
    r.lods.forEach((l, k) => {
      const prev = r.lods[k - 1];
      if (prev && l.errorMetres < prev.errorMetres) {
        issue(ctx, ['resources', i, 'lods', k, 'errorMetres'], 'lod error must not decrease');
      }
    });
  });
}

/* -------------------------------------------------------------------- shard */

export const CatalogShardSchema = z
  .strictObject({
    format: z.enum([CATALOG_SHARD_FORMAT_R1, CATALOG_SHARD_FORMAT]),
    world: Slug,
    revision: Count,
    x: Index,
    z: Index,
    resources: z.array(ResourceDescriptorSchema),
    materials: z.array(MaterialEntrySchema),
    coarse: LayerEntrySchema,
    cells: z.array(CellEntrySchema),
  })
  .superRefine((s, ctx) => {
    checkTables(ctx, s.format, s.resources, s.materials);
    checkMeshes(ctx, s.resources);
    checkLayer(ctx, s.format, s.coarse, ['coarse'], s.resources, s.materials);
    s.cells.forEach((c, i) => {
      const at: Path = ['cells', i];
      expectKind(ctx, s.resources, c.sim.heightfield, 'heightfield', [...at, 'sim', 'heightfield']);
      checkLayer(ctx, s.format, c.coarse, [...at, 'coarse'], s.resources, s.materials);
      checkLayer(ctx, s.format, c.detail, [...at, 'detail'], s.resources, s.materials);
      (c.rooms ?? []).forEach((room, k) => {
        checkLayer(ctx, s.format, room.detail, [...at, 'rooms', k, 'detail'], s.resources, s.materials);
      });
    });
  });
export type CatalogShard = z.infer<typeof CatalogShardSchema>;

export function parseCatalogShard(input: unknown): ParseResult<CatalogShard> {
  return runParse(CatalogShardSchema, input);
}

/* ------------------------------------------------------------------ catalog */

export const CatalogSchema = z
  .strictObject({
    format: z.enum([CATALOG_FORMAT_R1, CATALOG_FORMAT]),
    world: Slug,
    revision: Count,
    shards: z.array(z.strictObject({ x: Index, z: Index, path: RelPath, sha256: Sha256, bytes: Count })),
    /** The whole-world coarse visual; its indices refer to this file's tables. */
    root: LayerEntrySchema,
    resources: z.array(ResourceDescriptorSchema),
    materials: z.array(MaterialEntrySchema),
  })
  .superRefine((c, ctx) => {
    const seen = new Set<string>();
    c.shards.forEach((s, i) => {
      const key = `${s.x},${s.z}`;
      if (seen.has(key)) issue(ctx, ['shards', i], `duplicate shard (${s.x}, ${s.z})`);
      seen.add(key);
    });
    checkTables(ctx, c.format, c.resources, c.materials);
    checkMeshes(ctx, c.resources);
    checkLayer(ctx, c.format, c.root, ['root'], c.resources, c.materials);
  });
export type Catalog = z.infer<typeof CatalogSchema>;

export function parseCatalog(input: unknown): ParseResult<Catalog> {
  return runParse(CatalogSchema, input);
}
