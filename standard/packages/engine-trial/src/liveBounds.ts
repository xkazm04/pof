/**
 * Broad phase on the same decoded skin used by the renderer. A vertex is
 * a convex combination of the positions produced by its influencing bones.
 * The union box of those transforms of the bind cell therefore contains
 * every possible skinned point in the cell, even with affine correctives.
 */
import type { Vec3 } from '@pof-std/engine-motion';
import { lipCurvature, slabHeight, type Ground } from './liveGround.ts';
import { crests } from './liveCrossing.ts';
import { REGIONS } from './liveContract.ts';
import type { Surface } from './liveSkin.ts';

const hands = {
  l: { palm:REGIONS.indexOf('palmL'), fingers:REGIONS.indexOf('fingersL') },
  r: { palm:REGIONS.indexOf('palmR'), fingers:REGIONS.indexOf('fingersR') },
};

interface Cell {
  x: number; y: number; z: number;
  a: number; b: number; c: number;
  transforms: number[];
  vertices: number[];
  skip: number;
  probe: boolean;
}

function partition({ bind, weights, joints, count, region }: Surface) {
  const sums = new Float64Array(4*count);
  const bins = new Map<number,number[]>();
  const grid = 36;
  for (let i=0,v=0;i<bind.length;i+=3,v++) {
    const x = bind[i], y = bind[i+1], z = bind[i+2];
    const key = (Math.floor(grid*x)*256+Math.floor(grid*y))*256+Math.floor(grid*z);
    const list = bins.get(key);
    if (list) list.push(v);
    else bins.set(key,[v]);
    // The total of all skinned positions is linear in the palette.
    for (let k=4*v;k<4*v+4;k++) {
      const o = 4*joints[k], w = weights[k]/255;
      sums[o] += w*x;
      sums[o+1] += w*y;
      sums[o+2] += w*z;
      sums[o+3] += w;
    }
  }
  const cells: Cell[] = [];
  const bracing: number[] = [
    REGIONS.indexOf('head'), hands.l.palm, hands.l.fingers, hands.r.palm, hands.r.fingers,
  ];
  function insert(vertices: number[]) {
    let x = Infinity, y = Infinity, z = Infinity;
    let u = -Infinity, v = -Infinity, w = -Infinity;
    const ids = new Set<number>();
    for (const i of vertices) {
      x = Math.min(x,bind[3*i]); u = Math.max(u,bind[3*i]);
      y = Math.min(y,bind[3*i+1]); v = Math.max(v,bind[3*i+1]);
      z = Math.min(z,bind[3*i+2]); w = Math.max(w,bind[3*i+2]);
      for (let k=4*i;k<4*i+4;k++) if (weights[k]) ids.add(12*joints[k]);
    }
    cells.push({
      x:(u+x)/2, y:(v+y)/2, z:(w+z)/2,
      a:(u-x)/2, b:(v-y)/2, c:(w-z)/2, transforms:[...ids],
      vertices, skip:0, probe:vertices.some(i => bracing.includes(region[i])),
    });
  }
  // Lay out the tree in order so rejecting a parent skips the whole run.
  // Cell membership is fixed in bind space. On each tick only surviving
  // groups need their inner bounds transformed.
  const coarse = grid/3;
  function branch(arrays: number[][], scale: number) {
    const groups = new Map<number,number[][]>();
    for (const vertices of arrays) {
      const i = 3*vertices[0];
      const key = (Math.floor(scale*bind[i])*256+Math.floor(scale*bind[i+1]))*256+Math.floor(scale*bind[i+2]);
      const list = groups.get(key);
      if (list) list.push(vertices);
      else groups.set(key,[vertices]);
    }
    for (const group of groups.values()) {
      if (group.length===1) { insert(group[0]); continue; }
      insert(group.flat());
      const i = cells.length-1;
      cells[i].vertices = [];
      if (scale === coarse || group.length < 6) {
        for (const vertices of group) insert(vertices);
      } else branch(group,coarse);
      cells[i].skip = cells.length-1-i;
    }
  }
  branch([...bins.values()],coarse/3);
  return { cells, sums };
}

const cache = new WeakMap<Surface,ReturnType<typeof partition>>();

// Conservative upper bound of all overlapping top faces. The lip can
// support a rolling back just outside the footprint of a box.
function ceiling(g: Ground, x: number, z: number, u: number, w: number, lips: boolean) {
  let high = 0;
  for (let i=0;i<g.features.length;i++) {
    const f = g.features[i];
    if (f.type === 'ellipsoid') {
      if (x <= f.center[0]+f.radii[0] && u >= f.center[0]-f.radii[0] &&
          z <= f.center[2]+f.radii[2] && w >= f.center[2]-f.radii[2]) {
        high = Math.max(high,f.center[1]+f.radii[1]);
      }
    } else if (lips && f.type === 'box') {
      const dx = Math.max(0,f.min[0]-u,x-f.max[0]);
      const dz = Math.max(0,f.min[1]-w,z-f.max[1]);
      high = Math.max(high,f.height-lipCurvature*(dx*dx+dz*dz));
    } else if (x <= f.max[0] && u >= f.min[0] && z <= f.max[1] && w >= f.min[1]) {
      high = Math.max(high,slabHeight(f,Math.max(x,f.min[0]),Math.max(z,f.min[1])),
        slabHeight(f,Math.min(u,f.max[0]),Math.min(w,f.max[1])));
    }
  }
  return high;
}

export function skinBounds(surface: Surface) {
  const { bind, joints, weights, region } = surface;
  const headId = REGIONS.indexOf('head');
  const data = cache.get(surface) ?? partition(surface);
  cache.set(surface,data);
  const { cells, sums } = data;
  const n = cells.length;
  // Evaluate the last extremal vertices in the new pose as initial
  // bounds. They need no continuity assumption, even across a reset.
  let lowIndex = 0, highIndex = 0, contactIndex = 0;
  function seed(p: Float32Array, v: number, axis = 1) {
    const x = bind[v*3], y = bind[v*3+1], z = bind[v*3+2];
    let h = 0;
    for (let k=4*v;k<4*v+4;k++) if (weights[k]) {
      const m = 12*joints[k]+axis;
      h += weights[k]/255*(p[m]*x+p[m+3]*y+p[m+6]*z+p[m+9]-bind[v*3+axis]);
    }
    return Math.fround(bind[v*3+axis]+h);
  }
  const pad = 0.00001; // Skin positions are rounded to float32 at the output.
  return (g: Ground, origin: Vec3, palette: Float32Array, lips: boolean, brace?: 'l' | 'r') => {
    let cx = 0, cy = 0, cz = 0;
    const p = palette;
    for (let o=0,m=0;o<sums.length;o+=4,m+=12) {
      const x = sums[o], y = sums[o+1], z = sums[o+2], count = sums[o+3];
      cx += x*p[m]+y*p[m+3]+z*p[m+6]+count*p[m+9];
      cy += x*p[m+1]+y*p[m+4]+z*p[m+7]+count*p[m+10];
      cz += x*p[m+2]+y*p[m+5]+z*p[m+8]+count*p[m+11];
    }
    let lowest = seed(p,lowIndex), highest = seed(p,highIndex);
    let gap = origin[1]+lowest;
    // On a slope the support need not be the lowest world vertex.
    // Re-evaluate the preceding contact as another feasible bound.
    if (g.features.length) {
      const px = origin[0]+seed(p,contactIndex,0), pz = origin[2]+seed(p,contactIndex,2);
      gap = Math.min(gap,origin[1]+seed(p,contactIndex)-g.height(px,pz));
    }
    let lip = gap;
    const global = ceiling(g,-Infinity,-Infinity,Infinity,Infinity,lips);
    let visited = 0, head = Infinity, hand = Infinity;
    // The bracing pass also needs points above the lowest contact.
    // Outside this band the requested extension is already saturated.
    const ids = brace && hands[brace];
    const rim: number[] = [];
    const stones: number[] = [];
    const edges = crests(g.features,origin[0],origin[2]);
    const nearEdge: number[] = [];
    const rocks = g.features.some(f=>f.type==='ellipsoid');
    for (let i=0;i<n;i++) {
      const { x,y,z,a,b,c,transforms,vertices,skip } = cells[i];
      let bottom = Infinity, top = -Infinity;
      for (let j=0;j<transforms.length;j++) {
        const m = transforms[j];
        const py = p[m+1]*x+p[m+4]*y+p[m+7]*z+p[m+10];
        const ry = Math.abs(p[m+1])*a+Math.abs(p[m+4])*b+Math.abs(p[m+7])*c;
        bottom = Math.min(bottom,py-ry);
        top = Math.max(top,py+ry);
      }
      const floor = origin[1]+bottom-pad;
      const band = ids && cells[i].probe ? 0.125 : 0;
      let contact = floor-global <= gap+Math.max(band,edges.length ? 0.045 : 0);
      const extremes = bottom-pad <= lowest || top+pad >= highest;
      if (contact && global > 0) {
        let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
        for (let j=0;j<transforms.length;j++) {
          const m = transforms[j];
          const px = p[m]*x+p[m+3]*y+p[m+6]*z+p[m+9];
          const rx = Math.abs(p[m])*a+Math.abs(p[m+3])*b+Math.abs(p[m+6])*c;
          const pz = p[m+2]*x+p[m+5]*y+p[m+8]*z+p[m+11];
          const rz = Math.abs(p[m+2])*a+Math.abs(p[m+5])*b+Math.abs(p[m+8])*c;
          minX = Math.min(minX,px-rx); maxX = Math.max(maxX,px+rx);
          minZ = Math.min(minZ,pz-rz); maxZ = Math.max(maxZ,pz+rz);
        }
        const bound = ceiling(g,minX+origin[0]-pad,minZ+origin[2]-pad,maxX+origin[0]+pad,maxZ+origin[2]+pad,lips);
        contact = floor-bound <= gap+band;
        if (!contact) for (const edge of edges) {
          if (floor>edge.height+gap+0.045) continue;
          if (minX+origin[0]<=edge.max[0]+0.19 && maxX+origin[0]>=edge.min[0]-0.19 &&
              minZ+origin[2]<=edge.max[1]+0.19 && maxZ+origin[2]>=edge.min[1]-0.19) contact = true;
        }
      }
      if (!contact && !extremes) {
        i += skip;
        continue;
      }
      if (skip) continue;
      visited += vertices.length;
      for (let j=0;j<vertices.length;j++) {
        const v = vertices[j];
        const x = bind[3*v], y = bind[3*v+1], z = bind[3*v+2];
        let sx = 0, sy = 0, sz = 0;
        const end = 4*v+(weights[4*v]===255 ? 1 : 4);
        for (let k=4*v;k<end;k++) {
          if (!weights[k]) continue;
          const m = joints[k]*12, w = weights[k]/255;
          sy += w*(p[m+1]*x+p[m+4]*y+p[m+7]*z+p[m+10]-y);
          if (contact && (global || ids)) {
            sx += w*(p[m]*x+p[m+3]*y+p[m+6]*z+p[m+9]-x);
            sz += w*(p[m+2]*x+p[m+5]*y+p[m+8]*z+p[m+11]-z);
          }
        }
        const py = Math.fround(y+sy);
        if (py < lowest) { lowest = py; lowIndex = v; }
        if (py > highest) { highest = py; highIndex = v; }
        if (!contact) continue;
        const h = origin[1]+py;
        if (!global && !ids) {
          gap = Math.min(gap,h);
          continue;
        }
        const px = origin[0]+Math.fround(x+sx), pz = origin[2]+Math.fround(z+sz);
        const distance = h-g.height(px,pz);
        if (distance<gap) { gap = distance; contactIndex = v; }
        if (ids) {
          if (region[v]===headId) head = Math.min(head,distance);
          if (region[v]===ids.palm || region[v]===ids.fingers) hand = Math.min(hand,distance);
        }
        // Keep low points for the sweep against rounded obstacles.
        // Measure from the support plane before translating the pose.
        if (rocks && h-gap<global+0.08) stones.push(v);
        for (const edge of edges) {
          if (h-gap>edge.height+0.045) continue;
          const dx = Math.max(edge.min[0]-px,px-edge.max[0]);
          const dz = Math.max(edge.min[1]-pz,pz-edge.max[1]);
          if (Math.abs(Math.max(dx,dz))<=0.19) { nearEdge.push(v); break; }
        }
        if (lips) for (const f of g.features) {
          if (f.type !== 'box') continue;
          const dx = Math.max(0,f.min[0]-px,px-f.max[0]);
          const dz = Math.max(0,f.min[1]-pz,pz-f.max[1]);
          const d = dx*dx+dz*dz;
          if (d>0 && d<0.09 && h-gap<f.height+0.065) rim.push(v);
          lip = Math.min(lip,h-f.height+lipCurvature*d);
        }
      }
    }
    return {
      lowest, highest, gap, head, hand, rim, stones, edges, nearEdge, lip:Math.min(gap,lip), visited,
      cx:3*cx/bind.length, cy:3*cy/bind.length, cz:3*cz/bind.length,
    };
  };
}
