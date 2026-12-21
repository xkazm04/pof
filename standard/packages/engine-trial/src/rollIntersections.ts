/** Offline narrow phase for the dressed actor. Refit the hierarchy to the
 * actual skinned vertices, so it also catches a hand crossing a bag, two
 * pieces of cloth crossing, or a limb contacting itself at a deep bend. */
import type { SkinnedMesh } from '@pof-std/engine-character';
import type { Vec3 } from '@pof-std/engine-motion';
import { type PointArray } from './rollSurface.ts';

interface Bounds {
  x0: number; x1: number;
  y0: number; y1: number;
  z0: number; z1: number;
}
const bounds = (): Bounds => ({ x0:Infinity,x1:-Infinity,y0:Infinity,y1:-Infinity,z0:Infinity,z1:-Infinity });
function combine(out: Bounds, a: Bounds, b: Bounds) {
  out.x0 = Math.min(a.x0,b.x0);
  out.y0 = Math.min(a.y0,b.y0);
  out.z0 = Math.min(a.z0,b.z0);
  out.x1 = Math.max(a.x1,b.x1);
  out.y1 = Math.max(a.y1,b.y1);
  out.z1 = Math.max(a.z1,b.z1);
}
function overlaps(a: Bounds, b: Bounds) {
  return a.x0<=b.x1 && a.x1>=b.x0 && a.y0<=b.y1 && a.y1>=b.y0 && a.z0<=b.z1 && a.z1>=b.z0;
}
function distance2(b: Bounds, x: number,y: number,z: number) {
  const dx = Math.max(0,b.x0-x,x-b.x1), dy = Math.max(0,b.y0-y,y-b.y1), dz = Math.max(0,b.z0-z,z-b.z1);
  return dx*dx+dy*dy+dz*dz;
}

export interface Triangle extends Bounds {
  i: number;
  a: number;
  b: number;
  c: number;
  centre: Vec3;
}
export interface Branch extends Bounds {
  tris: Triangle[];
  nodes?: [Branch,Branch];
  count: number;
}
function hierarchy(tris: Triangle[]): Branch {
  const tree: Branch = { ...bounds(), tris, count:tris.length };
  if (tris.length>6) {
    for (const t of tris) combine(tree,tree,t);
    const dx = tree.x1-tree.x0, dy = tree.y1-tree.y0, dz = tree.z1-tree.z0;
    const k = dx>=dy && dx>=dz ? 0 : dy>=dz ? 1 : 2;
    tris.sort((a,b)=>a.centre[k]-b.centre[k]);
    const split = tris.length >> 1;
    tree.nodes = [hierarchy(tris.slice(0,split)),hierarchy(tris.slice(split))];
    tree.tris = [];
  } else {
    for (const t of tris) combine(tree,tree,t);
  }
  return tree;
}
function setBox(t: Triangle, p: ArrayLike<number>) {
  const i = 3*t.a, j = 3*t.b, k = 3*t.c;
  t.x0 = Math.min(p[i],p[j],p[k]);
  t.x1 = Math.max(p[i],p[j],p[k]);
  t.y0 = Math.min(p[i+1],p[j+1],p[k+1]);
  t.y1 = Math.max(p[i+1],p[j+1],p[k+1]);
  t.z0 = Math.min(p[i+2],p[j+2],p[k+2]);
  t.z1 = Math.max(p[i+2],p[j+2],p[k+2]);
}
function refit(tree: Branch, p: PointArray) {
  if (tree.nodes) {
    const [a,b] = tree.nodes;
    refit(a,p);
    refit(b,p);
    combine(tree,a,b);
  } else {
    for (let i=0; i<tree.tris.length; i++) {
      const t = tree.tris[i];
      setBox(t,p);
      combine(tree,i===0 ? t : tree,t);
    }
  }
}

export interface Shell {
  name: string;
  root: Branch;
  vertices: Uint32Array;
  neighbours: Map<number, Set<number>>;
}

export function hierarchyOf(mesh: Pick<SkinnedMesh,'positions'|'labels'|'groups'|'indices'>,
  select: (group: string, centre: Vec3)=>string = name=>name) {
  const byName = new Map<string,Triangle[]>();
  for (let i=0; i<mesh.indices.length; i+=3) {
    const a=mesh.indices[i], b=mesh.indices[i+1], c=mesh.indices[i+2];
    const triangle: Triangle = { ...bounds(), a,b,c,i:i/3,centre:[0,0,0] };
    setBox(triangle,mesh.positions);
    const t = triangle;
    t.centre = [(t.x0+t.x1)/2,(t.y0+t.y1)/2,(t.z0+t.z1)/2];
    const name = select(mesh.groups[mesh.labels[a]].name,t.centre);
    if (!byName.has(name)) byName.set(name,[]);
    byName.get(name)!.push(t);
  }
  const shells: Shell[] = [];
  for (const [name,tris] of byName) {
    const indices = new Set<number>();
    const neighbours = new Map<number,Set<number>>();
    function link(i: number,j: number,k: number) {
      if (!neighbours.has(i)) neighbours.set(i,new Set());
      neighbours.get(i)!.add(j).add(k);
    }
    for (const {a,b,c} of tris) {
      indices.add(a).add(b).add(c);
      link(a,b,c); link(b,c,a); link(c,a,b);
    }
    shells.push({ name, root:hierarchy(tris), vertices:Uint32Array.from(indices), neighbours });
  }
  return { shells, refit: (p: PointArray) => {
    for (const shell of shells) refit(shell.root,p);
  } };
}

// An edge crosses a face in its interior. Endpoint touches, coplanar
// overlaps and the two edges of a common seam do not count as crossings.
function pierces(p: PointArray, start: number, end: number, f: Triangle) {
  const i = start*3, j = end*3, a = f.a*3, b = f.b*3, c = f.c*3;
  const dx = p[j]-p[i], dy = p[j+1]-p[i+1], dz = p[j+2]-p[i+2];
  const bx = p[b]-p[a], by = p[b+1]-p[a+1], bz = p[b+2]-p[a+2];
  const cx = p[c]-p[a], cy = p[c+1]-p[a+1], cz = p[c+2]-p[a+2];
  const px = dy*cz-dz*cy, py = dz*cx-dx*cz, pz = dx*cy-dy*cx;
  const det = bx*px+by*py+bz*pz;
  if (Math.abs(det)<1e-16) return false;
  const x = p[i]-p[a], y = p[i+1]-p[a+1], z = p[i+2]-p[a+2];
  const u = (x*px+y*py+z*pz)/det;
  if (u<=1e-7 || u>=1-1e-7) return false;
  const qx = y*bz-z*by, qy = z*bx-x*bz, qz = x*by-y*bx;
  const v = (dx*qx+dy*qy+dz*qz)/det;
  if (v<=1e-7 || u+v>=1-1e-7) return false;
  const t = (cx*qx+cy*qy+cz*qz)/det;
  return t>1e-7 && t<1-1e-7;
}
function cuts(p: PointArray, a: Triangle,b: Triangle) {
  return pierces(p,a.a,a.b,b) || pierces(p,a.b,a.c,b) || pierces(p,a.c,a.a,b);
}

export function crossings(p: PointArray, a: Branch, b: Branch, visit?: (s: Triangle,t: Triangle)=>void): number {
  if (!overlaps(a,b)) return 0;
  if (a===b && a.nodes) {
    const [l,r] = a.nodes;
    return crossings(p,l,l,visit)+crossings(p,l,r,visit)+crossings(p,r,r,visit);
  }
  if (a.nodes && a.count>=b.count) return crossings(p,a.nodes[0],b,visit)+crossings(p,a.nodes[1],b,visit);
  if (b.nodes) return crossings(p,a,b.nodes[0],visit)+crossings(p,a,b.nodes[1],visit);
  if (a.nodes) return crossings(p,a.nodes[0],b,visit)+crossings(p,a.nodes[1],b,visit);
  let count = 0;
  for (const s of a.tris) {
    if (!overlaps(s,b)) continue;
    for (const t of b.tris) {
      if ((a===b && s.i>=t.i) || !overlaps(s,t)) continue;
      if (s.a===t.a || s.a===t.b || s.a===t.c || s.b===t.a || s.b===t.b || s.b===t.c ||
        s.c===t.a || s.c===t.b || s.c===t.c) continue;
      if (!cuts(p,s,t) && !cuts(p,t,s)) continue;
      count++;
      visit?.(s,t);
    }
  }
  return count;
}

// Closest point on the triangle. Project onto its supporting plane if
// the result lies inside, otherwise take the nearest of the three edges.
export interface Nearest {
  squared: number;
  u: number;
  v: number;
  /** Signed offset along the outward face normal. */
  offset: number;
  triangle?: Triangle;
}
function testPoint(p: PointArray,x: number,y: number,z: number,t: Triangle,best: Nearest) {
  const i = 3*t.a, j = 3*t.b, k = 3*t.c;
  const ax = p[i], ay = p[i+1], az = p[i+2];
  const bx = p[j]-ax, by = p[j+1]-ay, bz = p[j+2]-az;
  const cx = p[k]-ax, cy = p[k+1]-ay, cz = p[k+2]-az;
  const dx = x-ax, dy = y-ay, dz = z-az;
  const b2 = bx*bx+by*by+bz*bz, c2 = cx*cx+cy*cy+cz*cz, bc = bx*cx+by*cy+bz*cz;
  const db = dx*bx+dy*by+dz*bz, dc = dx*cx+dy*cy+dz*cz;
  const area2 = b2*c2-bc*bc;
  if (area2<1e-25) return;
  let u = (db*c2-dc*bc)/area2, v = (dc*b2-db*bc)/area2;
  const clamp = (a: number) => Math.max(0,Math.min(1,a));
  const dist2 = (h: number,q: number) => {
    const ex = dx-h*bx-q*cx, ey = dy-h*by-q*cy, ez = dz-h*bz-q*cz;
    return ex*ex+ey*ey+ez*ez;
  };
  if (u<0 || v<0 || u+v>1) {
    u = clamp(db/b2);
    v = clamp(dc/c2);
    if (dist2(u,0)<dist2(0,v)) v = 0;
    else u = 0;
    const r = clamp((dc-db-bc+b2)/(b2+c2-2*bc));
    if (dist2(1-r,r)<dist2(u,v)) { u = 1-r; v = r; }
  }
  const sq = dist2(u,v);
  if (sq>=best.squared) return;
  best.squared = sq;
  best.u = u;
  best.v = v;
  best.offset = ((by*cz-bz*cy)*dx+(bz*cx-bx*cz)*dy+(bx*cy-by*cx)*dz)/Math.sqrt(area2);
  best.triangle = t;
}

function walk(p: PointArray,x: number,y: number,z: number,b: Branch,best: Nearest) {
  if (distance2(b,x,y,z)>best.squared) return;
  if (!b.nodes) {
    for (const t of b.tris) if (distance2(t,x,y,z)<best.squared) testPoint(p,x,y,z,t,best);
    return;
  }
  const [left,right] = b.nodes;
  const k = distance2(left,x,y,z)<distance2(right,x,y,z) ? 0 : 1;
  walk(p,x,y,z,b.nodes[k],best);
  walk(p,x,y,z,b.nodes[1-k],best);
}

export function closest(p: PointArray, vertex: number, root: Branch, within = Infinity): Nearest {
  const result: Nearest = { squared:within*within, u:0, v:0, offset:0 };
  walk(p,p[3*vertex],p[3*vertex+1],p[3*vertex+2],root,result);
  return result;
}

/** Trace only the inward side of an actual crossing. A query against an
 * open cuff or collar is local. Behind a face far beyond an open edge
 * does not by itself mean that cloth has entered the body. */
export function behind(p: PointArray, source: Shell, target: Shell) {
  const flood = new Set<number>();
  crossings(p,source.root,target.root,a=>flood.add(a.a).add(a.b).add(a.c));
  let depth = 0, index = -1;
  let match: Nearest | undefined;
  for (const i of flood) {
    // A very thin shell can have zero box thickness along one axis.
    const hit = closest(p,i,target.root);
    if (hit.offset>=0 || hit.offset*hit.offset<0.64*hit.squared) continue;
    for (const j of source.neighbours.get(i)!) flood.add(j);
    if (-hit.offset<=depth) continue;
    depth = -hit.offset;
    index = i;
    match = hit;
  }
  return {depth,index,match};
}

/** A single name can cover many meshes, for example a hand and the five
 * embedded nail beds. Label each connected surface by an incident vertex.
 * Indices keep a moving panel distinct from any trims mounted on it. */
export function connectedSurfaces(mesh:Pick<SkinnedMesh,'indices'|'labels'>) {
  const parent = Uint32Array.from(mesh.labels,(_,i)=>i);
  function root(i:number) {
    while (i!==parent[i]) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  const f = mesh.indices;
  for (let i=0;i<f.length;i+=3) {
    const a = root(f[i]);
    parent[root(f[i+1])] = a;
    parent[root(f[i+2])] = a;
  }
  return parent.map(root);
}
