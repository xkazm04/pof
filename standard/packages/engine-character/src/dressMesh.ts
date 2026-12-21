/** Fixed-topology patterns, colour washes and skin weights shared by the courier's pieces. */
import type { JointName, Vec3 } from '@pof-std/engine-motion';
import type { MeshGroup, SkinnedMesh } from './skinnedMesh.ts';
import { add, clamp, cross, DressRig, scale, slot, sub, TAU, unit } from './dressRig.ts';

export type Ink = Vec3;
export type UV = [number, number];
export type Bone = JointName | number;
export type Skin = Bone | readonly [Bone, number][];
export interface Stitch {
  p: Vec3;
  c: Ink;
  w: Skin;
  uv?: UV;
  n?: Vec3;
}

export interface DressedMesh extends SkinnedMesh {
  /** Linear RGBA8 multipliers for the base colour, before lighting. */
  readonly colors: Uint8Array;
}

const entries = (w: Skin): readonly [Bone,number][] =>
  typeof w === 'string' || typeof w === 'number' ? [[w,1]] : w;
export function blend(a: Skin, b: Skin, t: number): Skin {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return [
    ...entries(a).map(([j,v]): [Bone,number] => [j,v*(1-t)]),
    ...entries(b).map(([j,v]): [Bone,number] => [j,v*t]),
  ];
}

/** Quantise after merging shared influences. Distribute the remainder by largest fraction. */
function pack(w: Skin): { joints: number[]; weights: number[] } {
  const sums = new Map<number, number>();
  for (const [j, v] of entries(w)) {
    const index = typeof j === 'number' ? j : slot(j);
    if (!Number.isInteger(index) || index < 0 || index > 255 || !(v >= 0)) throw new RangeError(`Invalid weight ${j}, ${v}`);
    if (v > 0) sums.set(index, (sums.get(index) ?? 0) + v);
  }
  const strongest = [...sums].sort((a, b) => b[1]-a[1]).slice(0,4);
  const sum = strongest.reduce((s, [,v]) => s+v, 0);
  if (!(sum > 0 && Number.isFinite(sum))) throw new RangeError('Vertex has no influences');
  const joints = [0,0,0,0], weights = [0,0,0,0];
  const fractions = strongest.map(([j,v], i) => {
    joints[i] = j;
    const exact = v * 255 / sum;
    weights[i] = Math.floor(exact);
    return { i, part: exact - weights[i] };
  });
  fractions.sort((a,b) => b.part-a.part);
  const missing = 255 - weights.reduce((s,v) => s+v,0);
  for (let k = 0; k < missing; k++) weights[fractions[k].i]++;
  for (let k = 0; k < 4; k++) if (weights[k] === 0) joints[k] = 0;
  return { joints, weights };
}

const linear = (c: number) => {
  const x = clamp(c / 255);
  return Math.round(255 * (x <= 0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4));
};

export interface Bead {
  p: Vec3;
  r: number;
  c: Ink;
  w: Skin;
}

/** A group is a named surface, also the vertex label used in the contact audit. */
export class Pattern {
  readonly rig: DressRig;
  readonly vertices: Stitch[] = [];
  readonly indices: number[] = [];
  readonly labels: number[] = [];
  readonly groups: MeshGroup[] = [];
  private readonly pairs: [number,number][] = [];

  constructor(rig: DressRig) { this.rig = rig; }

  part<T>(name: string, draw: () => T): T {
    const first = this.indices.length;
    const result = draw();
    const count = this.indices.length - first;
    if (count === 0 || this.groups.length >= 256) throw new RangeError('Invalid part ' + name);
    this.groups.push({ first, count, name });
    return result;
  }

  vertex(v: Stitch): number {
    this.labels.push(this.groups.length);
    return this.vertices.push(v) - 1;
  }

  /** Row-major patches. Increasing u crossed with increasing v points out of the cloth. */
  grid(nx: number, ny: number, at: (u: number, v: number, i: number, j: number) => Stitch,
    options: { loop?: boolean; flip?: boolean; omit?: (i: number,j: number)=>boolean } = {}): number {
    const start = this.vertices.length;
    const ids = new Int32Array((nx+1)*(ny+1));
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const k = j*(nx+1)+i;
        if (options.omit?.(i,j)) {
          ids[k] = -1;
          continue;
        }
        const d = ids[k] = this.vertex(at(i/nx, j/ny, i, j));
        if (options.loop && i === nx) this.pairs.push([ids[k-nx],d]);
        if (i === 0 || j === 0) continue;
        const a = ids[k-nx-2], b = ids[k-nx-1], c = ids[k-1];
        if (a<0 || b<0 || c<0) continue;
        if (options.flip) this.indices.push(a,d,b, a,c,d);
        else this.indices.push(a,b,d, a,d,c);
      }
    }
    return start;
  }

  /** Ellipsoid with shared poles. Axes are half extents, expressed in world bind coordinates. */
  oval(centre: Vec3, radii: Vec3, color: Ink, w: Skin, nx = 12, ny = 7,
    axes: [Vec3,Vec3,Vec3] = [[1,0,0], [0,1,0], [0,0,1]]): void {
    const [ex,ey,ez] = axes;
    const bottom = this.vertex({ p: sub(centre, scale(ey,radii[1])), n: scale(ey,-1), w, c: color });
    for (let j = 1; j < ny; j++) {
      const b = (j/ny-0.5)*Math.PI;
      for (let i = 0; i < nx; i++) {
        const a = i * TAU / nx;
        const x = Math.sin(a)*Math.cos(b), y = Math.sin(b), z = Math.cos(a)*Math.cos(b);
        const point = (sx: number, sy: number, sz: number) => add(add(scale(ex,x*sx), scale(ey,y*sy)), scale(ez,z*sz));
        const p = add(centre, point(...radii));
        const n = unit(point(1/radii[0],1/radii[1],1/radii[2]));
        this.vertex({ p, n, c: color, w });
      }
    }
    const top = this.vertex({ p: add(centre,scale(ey,radii[1])), n: ey, w, c: color });
    for (let i = 0; i < nx; i++) {
      const next = (i+1)%nx;
      this.indices.push(bottom, bottom+1+next, bottom+1+i, top, top-nx+i, top-nx+next);
      for (let j = 0; j < ny-2; j++) {
        const a = bottom+1+j*nx+i, b = a-i+next;
        this.indices.push(a,b,b+nx, a,b+nx,a+nx);
      }
    }
  }

  /** Parallel transport along a drawn line avoids sudden flips where cord or piping turns. */
  cord(path: Bead[], sides = 6, hint: Vec3 = [0,0,1]): void {
    let n = hint;
    const frames = path.map((p, i) => {
      const before = path[Math.max(0,i-1)], after = path[Math.min(i+1,path.length-1)];
      const axis = unit(sub(after.p, before.p));
      if (Math.hypot(...cross(axis,n)) < 0.001) n = Math.abs(axis[0]) < 0.8 ? [1,0,0] : [0,1,0];
      const right = unit(cross(axis,n));
      n = cross(right, axis);
      return { right, n };
    });
    this.grid(sides, path.length-1, (u, _, _i, j) => {
      const { right,n } = frames[j], { p,r,c,w } = path[j];
      const d = add(scale(right,Math.sin(TAU*u)),scale(n,Math.cos(TAU*u)));
      return { p: add(p,scale(d,r)), n: d, w, c };
    }, { loop: true });
  }

  /** Fair a patch against its fixed boundary with simultaneous neighbour averages. */
  relax(selection: number[], passes: number, strength: number): void {
    const near = new Map<number, Set<number>>();
    for (const i of selection) near.set(i,new Set());
    for (let t=0; t<this.indices.length; t+=3) {
      const [a,b,c] = [this.indices[t],this.indices[t+1],this.indices[t+2]];
      near.get(a)?.add(b).add(c);
      near.get(b)?.add(a).add(c);
      near.get(c)?.add(a).add(b);
    }
    // A duplicated UV boundary is one point in the pattern. Average
    // both fans together so fairing cannot split the back seam.
    for (const [a,b] of this.pairs) {
      if (!near.has(a) || !near.has(b)) continue;
      const neighbours = new Set([...near.get(a)!,...near.get(b)!]);
      near.set(a,neighbours);
      near.set(b,neighbours);
    }
    const vertices = this.vertices;
    for (let pass=0; pass<passes; pass++) {
      const positions = selection.map(i => {
        const nbr = near.get(i)!;
        let p: Vec3 = [0,0,0];
        for (const k of nbr) p = add(p,vertices[k].p);
        return add(scale(vertices[i].p,1-strength),scale(p,strength/nbr.size));
      });
      selection.forEach((v,i) => { vertices[v].p = positions[i]; });
    }
  }

  finish(): DressedMesh {
    const n = this.vertices.length;
    const positions = new Float32Array(n*3), normals = new Float32Array(n*3), uvs = new Float32Array(n*2);
    const colors = new Uint8Array(n*4), joints = new Uint8Array(n*4), weights = new Uint8Array(n*4);
    const sums: Vec3[] = Array.from({ length: n }, () => [0,0,0]);
    const v = this.vertices;
    for (let i = 0; i < this.indices.length; i += 3) {
      const a = this.indices[i], b = this.indices[i+1], c = this.indices[i+2];
      const normal = cross(sub(v[b].p,v[a].p),sub(v[c].p,v[a].p));
      for (const k of [a,b,c]) sums[k] = add(sums[k],normal);
    }
    for (const [a,b] of this.pairs) sums[a] = sums[b] = add(sums[a],sums[b]);
    v.forEach(({ p,c,w,uv,n:normal },i) => {
      positions.set(p, i*3);
      normals.set(normal ?? unit(sums[i]),i*3);
      colors.set([linear(c[0]),linear(c[1]),linear(c[2]),255], i*4);
      uvs.set(uv ?? [0,0],i*2);
      const packed = pack(w);
      joints.set(packed.joints,i*4);
      weights.set(packed.weights,i*4);
    });
    return { positions, normals, colors, uvs, joints, weights,
      indices: Uint32Array.from(this.indices), groups: this.groups, labels: Uint8Array.from(this.labels) };
  }
}
