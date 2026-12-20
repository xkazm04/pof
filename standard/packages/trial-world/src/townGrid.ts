/**
 * The street town's ground plan (world revision 2, `recipe.town.plan` present): the square and the streets
 * leaving it. A pure function of the recipe and the town loop, so the world function (its road mask and its
 * paving) and the town planner (lots, props, routes, anchors) read the same geometry.
 *
 * - The square: side `squareSide`, centred on the town centre, turned so that its side 0 faces the loop
 *   vertex where the approach road arrives (the junction). `n` is the unit vector from the centre toward
 *   the junction; side k faces `n` turned k quarter turns (side 1 faces `u`, side 2 faces `-n`, side 3
 *   faces `-u`, where `u` is `n` turned a quarter turn toward +x from +z, see `turn`).
 * - Street 1 runs from the middle of side 0 straight to the junction, so the approach road continues as
 *   street 1 into the square and someone arriving looks down it across the square at side 2, where the
 *   landmark stands.
 * - Streets 2..N leave sides 1, 3 and 2 in that order (repeating), each toward the unused loop vertex whose
 *   direction from the centre is nearest the side's facing (spread by a twelfth of a turn when a side has
 *   several). A street leaves the middle of its side, or the corner (as near as its width and `CORNER_GAP`
 *   allow) beyond which its vertex lies, so a corner street runs straight out or away from the side's middle;
 *   several streets on one side are spread evenly over it. On side 2 the landmark holds the middle, so a street
 *   there always leaves at a corner and only toward a vertex beyond that corner.
 * - Streets are straight polylines `street-<k>` from the mouth on the square's side to the loop vertex, of
 *   width `streetWidth`. The loop itself, unchanged, is the ring lane.
 */
import type { Vec2 } from './geometry2d.ts';
import type { TownPlanRecipe } from './recipe.ts';

/** A street's mouth keeps at least this far from the square's corner (street edge to corner). */
export const CORNER_GAP = 0.5;
/** The side of the square that holds the landmark: the one opposite street 1's mouth. */
export const LANDMARK_SIDE = 2;

export interface Street {
  /** `street-1` .. `street-N`. */
  id: string;
  /** The square's side it leaves (0..3). */
  side: number;
  /** The mouth's offset from the side's middle along `sideFrame(side).along`. */
  offset: number;
  /** The middle of the mouth, on the square's side. */
  mouth: Vec2;
  /** The loop vertex it runs to. */
  vertex: number;
  end: Vec2;
}

export interface TownGrid {
  centre: Vec2;
  /** Half the square's side. */
  half: number;
  /** Unit: from the centre toward the junction (side 0's facing). */
  n: Vec2;
  /** Unit: `n` turned a quarter turn (side 1's facing). */
  u: Vec2;
  /** Half the street width. */
  streetHalf: number;
  streets: Street[];
  /** The loop (the ring lane), its first point not repeated, and the junction vertex. */
  loop: Vec2[];
  junction: number;
}

/** (x, z) turned a quarter turn: +z goes to +x, +x goes to -z (the trial's yaw sense). */
const turn = ([x, z]: Vec2): Vec2 => [z, -x];
const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Side k's outward facing and its along axis (the facing turned a quarter turn). */
export function sideFrame(grid: Pick<TownGrid, 'n'>, side: number): { normal: Vec2; along: Vec2 } {
  let normal = grid.n;
  for (let k = 0; k < ((side % 4) + 4) % 4; k++) normal = turn(normal);
  return { normal, along: turn(normal) };
}

/** A point given in the square's frame: `along` metres along side `side`'s axis, `out` metres out from the centre along its facing. */
export function sidePoint(grid: Pick<TownGrid, 'n' | 'centre'>, side: number, along: number, out: number): Vec2 {
  const f = sideFrame(grid, side);
  return [grid.centre[0] + f.normal[0] * out + f.along[0] * along, grid.centre[1] + f.normal[1] * out + f.along[1] * along];
}

/** The square's corners, in order (each between side k and side k + 1). */
export function squareCorners(grid: TownGrid): Vec2[] {
  return [0, 1, 2, 3].map((k) => sidePoint(grid, k, grid.half, grid.half));
}

/** Signed distance from (x, z) to the square's edge: negative inside. */
export function squareDistance(grid: TownGrid, x: number, z: number): number {
  const d: Vec2 = [x - grid.centre[0], z - grid.centre[1]];
  const a = Math.abs(dot(d, grid.u)) - grid.half;
  const b = Math.abs(dot(d, grid.n)) - grid.half;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
}

/** Distance from (x, z) to the nearest street's centreline. */
export function streetDistance(grid: TownGrid, x: number, z: number): number {
  let best = Infinity;
  for (const s of grid.streets) {
    const [a, b] = [s.mouth, s.end];
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)) : 0;
    best = Math.min(best, Math.hypot(a[0] + vx * t - x, a[1] + vz * t - z));
  }
  return best;
}

/** Distance from (x, z) to the edge of the square's and the streets' paving: 0 or less on it. */
export function gridPavedDistance(grid: TownGrid, x: number, z: number): number {
  return Math.min(squareDistance(grid, x, z), streetDistance(grid, x, z) - grid.streetHalf);
}

export function planTownGrid(centre: Vec2, plan: TownPlanRecipe, loop: Vec2[], junction: number): TownGrid {
  const half = plan.squareSide / 2;
  const hw = plan.streetWidth / 2;
  const j = loop[junction];
  const len = Math.hypot(j[0] - centre[0], j[1] - centre[1]);
  if (!(len > half + plan.streetWidth)) throw new Error(`planTownGrid: the junction vertex is ${len.toFixed(1)} m from the centre, inside the square (half side ${half})`);
  const n: Vec2 = [(j[0] - centre[0]) / len, (j[1] - centre[1]) / len];
  const grid: TownGrid = { centre, half, n, u: turn(n), streetHalf: hw, streets: [], loop, junction };
  const reach = half - hw - CORNER_GAP;
  if (!(reach > 0)) throw new Error(`planTownGrid: a ${plan.streetWidth} m street does not fit a side of the ${plan.squareSide} m square`);

  grid.streets.push({ id: 'street-1', side: 0, offset: 0, mouth: sidePoint(grid, 0, 0, half), vertex: junction, end: j });
  const order = [1, 3, LANDMARK_SIDE];
  const sides = Array.from({ length: plan.streets - 1 }, (_, i) => order[i % order.length]);
  const used = new Set([junction]);
  const angleOf = (p: Vec2): number => Math.atan2(p[1] - centre[1], p[0] - centre[0]);
  for (let k = 0; k < sides.length; k++) {
    const side = sides[k];
    const same = sides.filter((s) => s === side).length;
    const rank = sides.slice(0, k).filter((s) => s === side).length;
    const f = sideFrame(grid, side);
    const want = Math.atan2(f.normal[1], f.normal[0]) + (rank - (same - 1) / 2) * (Math.PI / 6);
    const projOf = (i: number): number => dot([loop[i][0] - centre[0], loop[i][1] - centre[1]], f.along);
    // On the landmark's side a street leaves at a corner and must run straight out or away from the middle (its vertex
    // lies beyond that corner), so it never crosses the landmark; a second street there takes the other corner.
    const taken = grid.streets.filter((q) => q.side === side).map((q) => Math.sign(q.offset));
    const allowed = (i: number): boolean => side !== LANDMARK_SIDE || (Math.abs(projOf(i)) >= reach && !taken.includes(Math.sign(projOf(i))));
    let vertex = -1;
    for (let i = 0; i < loop.length; i++) {
      if (used.has(i) || !allowed(i)) continue;
      if (vertex < 0 || Math.abs(wrap(angleOf(loop[i]) - want)) < Math.abs(wrap(angleOf(loop[vertex]) - want))) vertex = i;
    }
    if (vertex < 0) throw new Error(`planTownGrid: the loop has no free vertex for street ${k + 2} on the square's side ${side}`);
    used.add(vertex);
    const v = loop[vertex];
    const proj = projOf(vertex);
    // The middle of the side, or the corner beyond which the vertex lies (the street then runs out or away from the middle).
    let offset = Math.abs(proj) > reach || side === LANDMARK_SIDE ? Math.sign(proj) * reach : 0;
    // Several streets on another side: spread evenly over it, in the order they were given sides.
    if (side !== LANDMARK_SIDE && same > 1) offset = -reach + ((2 * reach) * (rank + 0.5)) / same;
    grid.streets.push({ id: `street-${k + 2}`, side, offset, mouth: sidePoint(grid, side, offset, half), vertex, end: v });
  }
  return grid;
}
