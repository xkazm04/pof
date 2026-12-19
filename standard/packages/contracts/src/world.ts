/**
 * `pof.world/1`: the manifest of a cooked world: its grid, the codec profile, the catalog it
 * points at (by hash), the blobs a cold start needs, the spawn, the scripted routes and the
 * mutation sites. Right-handed, Y up, metres.
 */
import { z } from 'zod';
import { RelPath, Sha256, Slug, addDuplicateIssues, runParse, type ParseResult } from './common.ts';

export const WORLD_FORMAT = 'pof.world/1' as const;

const Num = z.number();
const Vec2 = z.tuple([Num, Num]);
const Vec3 = z.tuple([Num, Num, Num]);
const Count = z.number().int().min(1);
const CellCount = z.number().int().min(1).max(1024);
const NonEmpty = z.string().min(1);

const U32_MAX = 4_294_967_295;

export const WorldGridSchema = z.strictObject({
  originX: Num,
  originZ: Num,
  /** Metres. */
  cellSize: Count,
  cellsX: CellCount,
  cellsZ: CellCount,
  /** Cells per shard side; divides both counts. */
  shardCells: Count,
  heightMin: Num,
  heightMax: Num,
});

export const WorldSchema = z
  .strictObject({
    format: z.literal(WORLD_FORMAT),
    id: Slug,
    revision: Count,
    seed: z.number().int().min(0).max(U32_MAX),
    grid: WorldGridSchema,
    profile: z.strictObject({
      id: Slug,
      capabilities: z.array(z.enum(['webgl2-v1', 'webgpu-v1'])).min(1),
      textureCodec: z.literal('ktx2-uastc'),
      meshCodec: z.literal('pms1'),
      heightCodec: z.literal('phf1'),
    }),
    catalog: z.strictObject({ path: RelPath, sha256: Sha256, bytes: Count }),
    /** The blobs a cold start needs before play. */
    bootstrap: z.array(Sha256),
    /** `yaw` in radians: 0 looks toward +z, positive turns toward +x. */
    spawn: z.strictObject({ x: Num, y: Num, z: Num, yaw: Num }),
    routes: z
      .array(
        z.strictObject({
          id: Slug,
          /** Metres per second. */
          speed: z.number().gt(0),
          points: z.array(Vec2).min(2),
        }),
      )
      .min(1),
    /** `yaw` in radians: 0 looks toward +z, positive turns toward +x; `y` is the ground. */
    teleports: z.array(z.strictObject({ id: Slug, x: Num, y: Num, z: Num, yaw: Num })),
    mutationSites: z.array(
      z.strictObject({
        id: Slug,
        kind: z.literal('bridge'),
        min: Vec3,
        max: Vec3,
        firstEntity: Count,
        entityCount: Count,
      }),
    ),
    toolchain: z.strictObject({ node: NonEmpty, ktx: NonEmpty, meshoptimizer: NonEmpty, sharp: NonEmpty }),
  })
  .superRefine((w, ctx) => {
    const g = w.grid;
    if (!(g.heightMax > g.heightMin)) {
      ctx.addIssue({ code: 'custom', path: ['grid', 'heightMax'], message: 'heightMax must be greater than heightMin' });
    }
    if (g.cellsX % g.shardCells !== 0 || g.cellsZ % g.shardCells !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['grid', 'shardCells'],
        message: `shardCells ${g.shardCells} must divide cellsX ${g.cellsX} and cellsZ ${g.cellsZ}`,
      });
    }
    addDuplicateIssues(ctx, w.profile.capabilities, ['profile', 'capabilities'], null, 'capability');
    addDuplicateIssues(ctx, w.bootstrap, ['bootstrap'], null, 'bootstrap blob');
    addDuplicateIssues(ctx, w.routes.map((r) => r.id), ['routes'], 'id', 'route id');
    addDuplicateIssues(ctx, w.teleports.map((t) => t.id), ['teleports'], 'id', 'teleport id');
    w.mutationSites.forEach((m, i) => {
      if (m.firstEntity + m.entityCount - 1 > U32_MAX) {
        ctx.addIssue({
          code: 'custom',
          path: ['mutationSites', i, 'entityCount'],
          message: `entity range ${m.firstEntity}..${m.firstEntity + m.entityCount - 1} exceeds ${U32_MAX}`,
        });
      }
    });
  });
export type World = z.infer<typeof WorldSchema>;

export function parseWorld(input: unknown): ParseResult<World> {
  return runParse(WorldSchema, input);
}
