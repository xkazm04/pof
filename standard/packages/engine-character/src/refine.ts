import type { Vec3 } from '@pof-std/engine-motion';
import { type Bone, type Pattern, type Stitch } from './dressMesh.ts';
import { add, scale } from './dressRig.ts';

function average(v: Stitch[], coeff: number[]) {
  let p: Vec3 = [0,0,0], c: Vec3 = [0,0,0];
  const w: [Bone,number][] = [];
  let u = 0, t = 0;
  const start = v[0].uv?.[0] ?? 0;
  for (let k=0; k<v.length; k++) {
    const { p:point,c:dye,w:skin,uv } = v[k];
    p = add(p,scale(point,coeff[k]));
    c = add(c,scale(dye,coeff[k]));
    if (typeof skin==='number' || typeof skin==='string') w.push([skin,coeff[k]]);
    else for (const [j,a] of skin) w.push([j,a*coeff[k]]);
    if (uv) {
      u += coeff[k]*(uv[0]-Math.round(uv[0]-start));
      t += coeff[k]*uv[1];
    }
  }
  return { p,c,w,uv:[u,t] } as Stitch;
}

/** One Loop pass over the last triangle patch. Leave the borders intact
 * so the next cut can still stitch onto the same row of vertices. */
export function refine(p: Pattern, start: number, keep: (p: Vec3)=>boolean) {
  const idx = p.indices.splice(start);
  const old = p.vertices.slice();
  const links = new Map<number,Set<number>>();
  const edges = new Map<number,number[]>();
  const key = (i: number,j: number) => Math.min(i,j)*old.length+Math.max(i,j);
  const adjacent = (a: number,b: number,c: number) => {
    const k = key(a,b);
    if (!edges.has(k)) edges.set(k,[]);
    edges.get(k)!.push(c);
    if (!links.has(a)) links.set(a,new Set());
    links.get(a)!.add(b).add(c);
  };
  for (let i=0; i<idx.length; i+=3) {
    const a=idx[i], b=idx[i+1], c=idx[i+2];
    adjacent(a,b,c); adjacent(b,c,a); adjacent(c,a,b);
  }
  const boundary = new Set<number>();
  const mid = new Map<number,number>();
  for (const [k,pair] of edges) {
    const a = Math.floor(k/old.length), b = k%old.length;
    if (pair.length===1 || keep(old[a].p) || keep(old[b].p)) {
      boundary.add(a).add(b);
      continue;
    }
    const group = [a,b,...pair].map(i=>old[i]);
    mid.set(k,p.vertex(average(group,[3/8,3/8,1/8,1/8])));
  }
  for (const [a,set] of links) {
    if (boundary.has(a)) continue;
    const beta = set.size===3 ? 3/16 : 3/(8*set.size);
    p.vertices[a] = average([old[a],...[...set].map(i=>old[i])],[1-set.size*beta,...Array(set.size).fill(beta)]);
  }
  for (let i=0; i<idx.length; i+=3) {
    const tri = idx.slice(i,i+3);
    const m = tri.map((v,k)=>mid.get(key(v,tri[(k+1)%3])));
    const last = m.indexOf(undefined);
    if (last<0) {
      const [a,b,c] = tri, [x,y,z] = m as number[];
      p.indices.push(a,x,z, b,y,x, c,z,y, x,y,z);
    } else {
      const a = tri[last], b = tri[(last+1)%3], c = tri[(last+2)%3];
      const y = m[(last+1)%3], z = m[(last+2)%3];
      if (y===undefined && z===undefined) p.indices.push(a,b,c);
      else if (y===undefined && z!==undefined) p.indices.push(a,b,z, b,c,z);
      else if (y!==undefined && z===undefined) p.indices.push(a,b,y, a,y,c);
      else if (y!==undefined && z!==undefined) p.indices.push(a,b,y, a,y,z, c,z,y);
    }
  }
}
