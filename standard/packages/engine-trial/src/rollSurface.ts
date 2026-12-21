/** Measure the same decoded skin that the owned executor sees. Only the
 * offline optimiser uses a reduced set. Reports always use all vertices. */
import { positionsOf, skinPositions } from '@pof-std/engine-render3d';
import type { SkinnedMesh } from '@pof-std/engine-character';
import type { Pose, Vec3 } from '@pof-std/engine-motion';
import { courierActor } from './rollActor.ts';
import { actorMesh } from './rollStage.ts';
import { poseAt } from './rollScore.ts';

/** Disjoint patches in bind space. On the back, the leather strap and
 * the belt count in the region they cover. The hem covers the top of
 * the seat. The guard extends out over the leading shoulder. */
export function patch(name: string, x: number, y: number, z: number): string {
  const side = name.slice(-1);
  if (name.startsWith('sole.')) return 'foot.'+side;
  if (name.startsWith('palm.')) return name;
  if (/^(index|middle|ring|thumb|pinky)\./.test(name)) return 'fingers.'+side;
  if (name==='guard.r') return 'guard.r';
  if (name==='cap.l') return 'cap.l';
  if (name==='tail' || name==='tie') return 'tail';
  if (/^(ear|eye|face|mouth|hair|brow|freckles|lids|lower)/.test(name)) return 'head';
  if (name==='neck' || name==='scarf') return 'neck';
  if (name==='trousers' || name==='hem' || name==='jerkin' || name==='sling' || name==='belt') {
    if (z<-0.042 && y>0.817) {
      if (y<1.005 && Math.abs(x)>0.035) return x>0 ? 'seat.l' : 'seat.r';
      if (y>=1.30 && x<-0.072) return 'blade.r';
      if (y>=1.30 && x>0.072) return 'blade.l';
      if (y>=1.292) return 'back.upper';
      if (y>=1.175) return 'back.middle';
      if (y>=1.005) return 'back.lower';
    }
    return name==='trousers' ? 'leg' : 'front';
  }
  return 'other';
}

export type PointArray = Float64Array;

export function garment(rows: number[][], quantise = true) {
  const actor = courierActor(rows);
  const mesh = quantise ? { ...actor.mesh, positions: positionsOf(actorMesh(actor)) } : actor.mesh;
  const patches = regions(mesh);
  const palette = (pose: Pose,t: number) => actor.skin(pose,t);
  const place = (pose: Pose,t: number, out = new Float64Array(mesh.positions.length)) => {
    const pal = palette(pose,t);
    skinPositions(mesh.positions,mesh.joints,mesh.weights,pal,out);
    for (let i=0; i<out.length; i+=3) {
      out[i] += pose.root.position[0];
      out[i+1] += pose.root.position[1];
      out[i+2] += pose.root.position[2];
    }
    return out;
  };
  return { mesh, patches, place, palette };
}

function regions(m: SkinnedMesh) {
  const map: Record<string,number[]> = {};
  const p = m.positions;
  for (let i=0; i<m.labels.length; i++) {
    const region = patch(m.groups[m.labels[i]].name,p[3*i],p[3*i+1],p[3*i+2]);
    (map[region]??=[]).push(i);
  }
  return Object.entries(map).map(([name,v])=>({name, indices:Uint32Array.from(v)}));
}

export function xyz(p: ArrayLike<number>, i: number): Vec3 {
  return [p[3*i],p[3*i+1],p[3*i+2]];
}

export type Garment = ReturnType<typeof garment>;
export type Sections = Garment['patches'];
export interface Ground { gap: Record<string,number>; lowest: Record<string,number> }

export function ground(patches: Sections, p: PointArray): Ground {
  const gap: Record<string,number> = {}, lowest: Record<string,number> = {};
  for (const {name,indices} of patches) {
    let y = Infinity, at = -1;
    for (const i of indices) {
      if (p[3*i+1]<y) { y = p[3*i+1]; at = i; }
    }
    gap[name] = y;
    lowest[name] = at;
  }
  return {gap,lowest};
}

/** Cache the near-ground band of each patch for a local fit. Refresh
 * after each pass. The inner loop needs only skin1's vertical component. */
export function floorFit(seed: number[][]) {
  const { mesh:m, patches, palette, place } = garment(seed);
  const out = new Float64Array(m.positions.length);
  const near = seed.map((row,t) => {
    const p = place(poseAt(t,row),t,out);
    const { gap } = ground(patches,p);
    return patches.map(({name,indices}) => {
      const bound = gap[name] + Math.max(0.004,Math.min(0.034,0.12-gap[name]));
      return { name, indices: indices.filter(i=>p[i*3+1]<=bound) };
    });
  });
  const a = m.positions;
  // The tucked left boot lands on the medial edge. Track one material
  // point there. A landmark on the toe's centre line misses this pivot.
  const left = patches.find(p=>p.name==='foot.l')!;
  const loss = (i: number)=>(a[3*i]-0.038)**2+a[3*i+1]**2+(a[3*i+2]-0.167)**2;
  const tip = left.indices.reduce((best,i)=>loss(i)<loss(best) ? i : best);
  const mark = (pose: Pose,b: Float32Array): Vec3 => {
    const p: Vec3 = [...pose.root.position];
    for (let j=4*tip; j<4*tip+4; j++) {
      const o = 12*m.joints[j];
      for (let k=0; k<3; k++) {
        const h = o+k;
        p[k] += m.weights[j]/255 * (b[h]*a[3*tip]+b[h+3]*a[3*tip+1]+b[h+6]*a[3*tip+2]+b[h+9]);
      }
    }
    return p;
  };
  return (pose: Pose, t: number) => {
    const b = palette(pose,t);
    const gap: Record<string,number> = {};
    for (const region of near[t]) {
      let best = Infinity;
      const list = region.indices;
      for (let i=0; i<list.length; i++) {
        const v = list[i];
        const x = a[3*v], y = a[3*v+1], z = a[3*v+2];
        let h = 0;
        for (let j=v*4; j<v*4+4; j++) {
          const weight = m.weights[j];
          if (!weight) break;
          const o = 12*m.joints[j];
          h += weight*(b[o+1]*x+b[o+4]*y+b[o+7]*z+b[o+10]);
        }
        best = Math.min(best,h/255);
      }
      gap[region.name] = best + pose.root.position[1];
    }
    return {gap, toe:mark(pose,b)};
  };
}
