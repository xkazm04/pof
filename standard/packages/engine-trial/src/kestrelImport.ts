/** Convert the exchange GLB once. The browser only needs Poof skin1 meshes. */
import { affineCompose, affineMultiply, type Quat, type Vec3 } from '@pof-std/engine-motion';
import {
  LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, pms1Mesh, skin1From, skinJointCount,
} from '@pof-std/engine-render3d';
import { readKestrel } from './kestrelGLB.ts';
import { REGIONS, type Body, type Region } from './liveContract.ts';

type Exchange = ReturnType<typeof readKestrel>;
export interface Bone {
  name: string;
  parent: number;
  p: Vec3;
  q: Quat;
  inverse: number[];
}

// Both conventions are right handed. Kestrel faces +X with her left
// along -Z. Rotate the model, local frames and inverse binds together.
function turn(a: ArrayLike<number>, i = 0): Vec3 {
  return [-a[i+2],a[i+1],a[i]];
}

export function readBones(skeleton: Exchange['skeleton']) {
  const rest = new Float64Array(skeleton.length*12);
  const check = new Float64Array(12);
  const names = new Set<string>();
  return skeleton.map(({ name,parent,translation,rotation,inverse:m },i): Bone => {
    if (names.has(name) || parent>=i || (parent<0 && i!==0)) throw new Error('Invalid parent or name for '+name);
    names.add(name);
    const p: Vec3 = translation ? turn(translation) : [0,0,0];
    const q: Quat = rotation ? [...turn(rotation),rotation[3]] : [0,0,0,1];
    const inverse = new Float64Array([...turn(m,8).map(x=>-x),...turn(m,4),...turn(m,0),...turn(m,12)]);
    const o = 12*i;
    affineCompose(rest,o,q,p);
    if (parent>=0) affineMultiply(rest,o,rest,parent*12,rest,o);
    affineMultiply(check,0,rest,o,inverse,0);
    for (let j=0;j<12;j++) {
      if (!(Math.abs(check[j]-(j%4===0 ? 1 : 0))<1e-6)) throw new Error('Inconsistent bind for '+name);
    }
    return { name,parent,p,q,inverse:[...inverse] };
  });
}

// Distribute the rounding remainder to the largest fractions. This
// gives the GPU and the contact solver identical, unit-sum weights.
export function quantised(w: ArrayLike<number>, i: number) {
  const a = [w[i],w[i+1],w[i+2],w[i+3]];
  const sum = a[0]+a[1]+a[2]+a[3];
  if (!(Math.abs(1-sum)<0.0001) || a.some(x=>x<0)) throw new Error('Invalid skin weights');
  const ideal = a.map(x=>255*x/sum);
  const bytes = ideal.map(Math.floor);
  let left = 255-bytes[0]-bytes[1]-bytes[2]-bytes[3];
  while (left-- > 0) {
    let best = 0;
    for (let j=1;j<4;j++) if (ideal[j]-bytes[j]>ideal[best]-bytes[best]) best = j;
    bytes[best]++;
  }
  return bytes;
}

function label(name: string, x: number, y: number, z: number): Region {
  const side = name.endsWith('.R') || (!name.endsWith('.L') && x<0) ? 'R' : 'L';
  const [part,id] = name.split('.');
  switch (part) {
    case 'Head': case 'Knot': case 'Forelock': case 'Charm': return 'head';
    case 'Boot': case 'Instep': return z<0.064 ? `heel${side}` : `toe${side}`;
    case 'Wrist': case 'Hand': return `palm${side}`;
    case 'Thumb': case 'Little': case 'Ring': case 'Middle': case 'Index': return `fingers${side}`;
    case 'Knee': return +id>=5 && +id<=11 ? `knee${side}` : +id<=1 ? `hip${side}` : 'other';
    case 'Elbow': return +id>=3 && +id<=9 ? `elbow${side}` : 'other';
    case 'Pelvis': case 'Seat': case 'Rise': case 'Crease': case 'Pouch': return `hip${side}`;
    case 'Scapula': case 'Upper': return `shoulder${side}`;
    case 'Chest':
      if (Math.abs(x)>0.115 && y>1.36) return `shoulder${side}`;
      return z<0 ? 'back' : 'other';
    case 'Spine': case 'Ribs': case 'Lumbar': return z<0 ? 'back' : 'other';
    default: return 'other';
  }
}

export function importKestrel(bytes: Uint8Array, body: Body) {
  const { skeleton, lods, images } = readKestrel(bytes);
  const bones = readBones(skeleton);
  const positions: number[] = [], uv: number[] = [], joints: number[] = [], weights: number[] = [];
  const region = new Uint8Array(lods[0].positions.length/3);
  const levels = lods.map((l,tier) => {
    const base = positions.length/3;
    for (let i=0,v=0;i<l.positions.length;i+=3,v++) {
      const [x,y,z] = turn(l.positions,i);
      positions.push(x,y,z);
      uv.push(l.uv[v*2],l.uv[v*2+1]);
      let most = 4*v;
      for (let k=4*v;k<4*v+4;k++) {
        joints.push(l.influences[k]);
        if (l.weights[k]>l.weights[most]) most = k;
      }
      weights.push(...quantised(l.weights,4*v));
      if (!tier) {
        const name = bones[l.influences[most]].name;
        const b = body==='B';
        region[v] = REGIONS.indexOf(label(name,x/(b?1.15:1),y/(b?1.1:1),z/(b?1.1:1)));
      }
    }
    return { indices:Array.from(l.indices,j=>j+base) };
  });
  const base = pms1Mesh(body==='A' ? 1 : 2,positions,levels,uv);
  const view = new DataView(base.vertices.buffer,base.vertices.byteOffset,base.vertices.byteLength);
  let offset = 0;
  for (const l of lods) for (let v=0;v<l.positions.length/3;v++) {
    const normal = turn(l.normals,3*v);
    const tangent = [...turn(l.tangents,4*v),l.tangents[4*v+3]];
    for (let k=0;k<3;k++) view.setInt8(offset+PMS1_LAYOUT_OFFSETS.normal+k,Math.round(normal[k]*127));
    for (let k=0;k<4;k++) view.setInt8(offset+PMS1_LAYOUT_OFFSETS.tangent+k,Math.round(tangent[k]*127));
    offset += LAYOUT_STRIDE.pms1;
  }
  const mesh = skin1From(base,joints,weights);
  if (skinJointCount(mesh)!==bones.length) throw new RangeError('Palette and mesh disagree');
  return { bones,mesh,region,images };
}
