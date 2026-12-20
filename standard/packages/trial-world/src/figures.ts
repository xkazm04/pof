/**
 * The mill worker in the world (phase 3, Task 11 rulings 1, 5 and 6): with the recipe's `figure` block and a town plan,
 * two figures, each the mannequin (mannequin.ts) in one pose (mannequinPoses.ts):
 *
 * - `mannequin-square`, in `stand`: on the square `SQUARE_OFFSET` metres from its centre along the square's u axis
 *   (across the line from street 1 to the landmark, so it stays clear of the sightline; the other side when that one
 *   comes within `SIGHT_CLEAR` of it), facing back toward the centre: a camera in front of it sees the figure against
 *   the square's buildings.
 * - `mannequin-doorway`, in `carry`: in front of doorway-1's dwelling, `DOOR_AHEAD` metres out from the middle of its
 *   front wall and `DOOR_ASIDE` along it, facing out of the door like the doorway-1 anchor; on the side that puts the
 *   door on the figure's left, so the sack on its right shoulder hangs away from the door.
 *
 * Each figure stands on the world's ground at its point (its soles at `fn.height`). Every segment and the sack is an
 * ordinary site: its own mesh (asset `mannequin-<segment>~<costume>`, the costume's one material), the posed transform
 * turned by the figure's yaw, scale 1, no tint, no collision box, in the cell of the figure's point (all of a figure
 * streams together), entity `reservedEntityBase + FIGURE_OFFSET + FIGURE_STRIDE f + k` for segment k of figure f: after
 * the props (`PROP_OFFSET` 4160 + 512), before the river's fallback (8191). They are never in the far set (cookShard.ts
 * `farSet` takes buildings, abutments and rocks), so they are drawn in detail layers only.
 *
 * The figure's anchors (source `figure`, anchors.ts) are where each figure stands and the way it faces. The first figure
 * wears `figure.costume`, the second `figure.doorwayCostume` when the recipe names one, else the same.
 */
import { cellAt, reservedEntityBase } from '@pof-std/engine-world';
import { rotateByQuat } from '@pof-std/engine-cook';
import { segmentDistSq, yawOf, yawQuat, type Vec2 } from './geometry2d.ts';
import type { KitAsset, KitMaterial } from './kits/kitTypes.ts';
import type { Layout, Site } from './layout.ts';
import { COSTUME_SLOT, mannequinSourceMesh, SEGMENTS, type Segment } from './mannequin.ts';
import { posedSegments, quatMul, type PoseName } from './mannequinPoses.ts';
import type { Recipe } from './recipe.ts';
import { MAX_PROPS, PROP_OFFSET, type TownPlan } from './townPlan.ts';
import type { WorldFn } from './worldFn.ts';

/** Figure f's segment k is entity `reservedEntityBase + FIGURE_OFFSET + FIGURE_STRIDE * f + k`. */
export const FIGURE_OFFSET = PROP_OFFSET + MAX_PROPS;
export const FIGURE_STRIDE = 32;
export const MAX_FIGURES = 16;
/** Metres from the square's centre to mannequin-square. */
export const SQUARE_OFFSET = 5;
/** mannequin-square keeps at least this far from the sightline from mill-approach to the landmark. */
export const SIGHT_CLEAR = 2.5;
/** mannequin-doorway: metres out from the front wall, and along it from the door's middle. */
export const DOOR_AHEAD = 0.75;
export const DOOR_ASIDE = 1.3;

export type FigureId = 'mannequin-square' | 'mannequin-doorway';

export interface Figure {
  id: FigureId;
  pose: PoseName;
  costume: string;
  /** Where it stands (x, z), the ground there and the way it faces (yaw 0 looks toward +z). */
  at: Vec2;
  y: number;
  yaw: number;
  /** One per segment, in `SEGMENTS` order (the sack last). */
  sites: Site[];
}

export const figureAssetId = (segment: Segment, costume: string): string => `mannequin-${segment}~${costume}`;

/** The two figures of a recipe with a `figure` block and a town plan; undefined otherwise. */
export function planFigures(recipe: Recipe, fn: WorldFn, plan: TownPlan | undefined): Figure[] | undefined {
  if (recipe.figure === undefined || plan === undefined) return undefined;
  const g = recipe.grid;
  const base = reservedEntityBase(g);

  /* -- mannequin-square */
  const { centre: C, u } = plan.grid;
  const lm = plan.lots[0];
  const lmFront: Vec2 = [(lm.front[0][0] + lm.front[1][0]) / 2, (lm.front[0][1] + lm.front[1][1]) / 2];
  const mill: Vec2 = [plan.millApproach[0], plan.millApproach[2]];
  const sides = [1, -1].map((k): Vec2 => [C[0] + u[0] * SQUARE_OFFSET * k, C[1] + u[1] * SQUARE_OFFSET * k]);
  const sq = sides.find((p) => segmentDistSq(p[0], p[1], mill, lmFront) >= SIGHT_CLEAR ** 2) ?? sides[0];

  /* -- mannequin-doorway */
  const l = plan.lots[plan.doorway];
  const door: Vec2 = [(l.front[0][0] + l.front[1][0]) / 2, (l.front[0][1] + l.front[1][1]) / 2];
  const out: Vec2 = [Math.sin(l.yaw), Math.cos(l.yaw)];
  // The figure's left (its local +x) when it faces out of the door; standing to its right of the door puts the door on its left.
  const left: Vec2 = [Math.cos(l.yaw), -Math.sin(l.yaw)];
  const dw: Vec2 = [door[0] + out[0] * DOOR_AHEAD - left[0] * DOOR_ASIDE, door[1] + out[1] * DOOR_AHEAD - left[1] * DOOR_ASIDE];

  const costumes = [recipe.figure.costume, recipe.figure.doorwayCostume ?? recipe.figure.costume];
  const places: [FigureId, PoseName, Vec2, number][] = [
    ['mannequin-square', 'stand', sq, yawOf(C[0] - sq[0], C[1] - sq[1])],
    ['mannequin-doorway', 'carry', dw, l.yaw],
  ];
  return places.map(([id, pose, at, yaw], f) => {
    const y = fn.height(at[0], at[1]);
    const cell = cellAt(g, at[0], at[1]);
    if (cell === undefined) throw new Error(`planFigures: ${id} at ${at.join(', ')} is outside the grid`);
    const q = yawQuat(yaw);
    const sites = posedSegments(pose).map((p, k): Site => {
      const o = rotateByQuat(q, ...p.t);
      return { entity: base + FIGURE_OFFSET + FIGURE_STRIDE * f + k, asset: figureAssetId(p.segment, costumes[f]), t: [at[0] + o[0], y + o[1], at[1] + o[2]], r: quatMul(q, p.r), s: 1, cell };
    });
    return { id, pose, costume: costumes[f], at, y, yaw, sites };
  });
}

/** Every figure's sites, figure by figure. */
export function figureSites(layout: Pick<Layout, 'figures'>): Site[] {
  return (layout.figures ?? []).flatMap((f) => f.sites);
}

/**
 * The figure's segments as kit assets of kind `figure`, one per segment and costume (meshes shared between costumes):
 * what the placement light samples and the cook read. `images` gives each costume's padded texture; a costume without
 * one gets a material without a base colour (enough for light samples, never cooked).
 */
export function figureKitAssets(costumes: readonly string[], images: ReadonlyMap<string, KitMaterial['baseColor']> = new Map()): KitAsset[] {
  const meshes = SEGMENTS.map((s) => mannequinSourceMesh(s));
  return costumes.flatMap((costume) => {
    const material: KitMaterial = { vertexColor: 'none', alpha: 'opaque', wrap: 'clamp', flipV: false };
    const img = images.get(costume);
    if (img !== undefined) material.baseColor = img;
    return SEGMENTS.map((segment, k): KitAsset => {
      const P = meshes[k].primitives[0].positions;
      const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) {
        lo[0] = Math.min(lo[0], P[i]); hi[0] = Math.max(hi[0], P[i]);
        lo[1] = Math.min(lo[1], P[i + 2]); hi[1] = Math.max(hi[1], P[i + 2]);
      }
      return {
        id: figureAssetId(segment, costume),
        kind: 'figure',
        mesh: meshes[k],
        materials: { [COSTUME_SLOT]: material },
        footprint: { min: [lo[0], lo[1]], max: [hi[0], hi[1]] },
        provenance: { kit: 'generated', file: 'mannequin', node: segment, licence: 'generated', images: [] },
      };
    });
  });
}
