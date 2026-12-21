/** Daylight rehearsal court. One matte surface with broad mineral washes.
 * Its direct shadow is the actor's standard Poof shadow pass. The second
 * texture controls how much sky reaches the ground under a low limb. */
import { LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, pms1Mesh, type TextureCommand } from '@pof-std/engine-render3d';
import { texture } from './rollTexture.ts';
import type { Vec3 } from '@pof-std/engine-motion';

const side = 1024;
const density = 100; // texels per metre
const origin = 1.65;
const u = (x:number)=>0.5+x*density/side;
const v = (z:number)=>u(z-origin);

/** The floor stays flat throughout the track. Roll the far edge up
 * into a continuous backdrop to keep the horizon out of portraits. */
export function court() {
  const count = 128, steps = 18, radius = 5.36;
  const points = [0,0,origin], uv = [.5,.5], colors = [255,255,255,255];
  const indices:number[] = [];
  const normals = [0,1,0];
  for (let j=0;j<=steps+1;j++) {
    const b = Math.PI*.5*Math.min(j/steps,1);
    const r = radius+3.45*Math.sin(b);
    const y = j>steps ? 14 : 3.45*(1-Math.cos(b));
    const dim = Math.min(1,y*.47)**.7;
    for (let i=0;i<count;i++) {
      const a = i*2*Math.PI/count;
      const x = Math.sin(a), z = Math.cos(a);
      points.push(r*x,y,r*z+origin);
      uv.push(u(r*x),v(r*z+origin));
      colors.push(Math.round(255-149*dim),Math.round(255-138*dim),Math.round(255-117*dim),255);
      normals.push(-x*Math.sin(b),Math.cos(b),-z*Math.sin(b));
      const k = 1+j*count+i, next = 1+j*count+(i+1)%count;
      if (!j) indices.push(0,k,next);
      else indices.push(k-count,k,next, k-count,next,next-count);
    }
  }
  const ground = pms1Mesh(2,points,[{indices}],uv,[0,1,0],colors);
  const bytes = new DataView(ground.vertices.buffer);
  for (let i=0;i<normals.length/3;i++) {
    const o = i*LAYOUT_STRIDE.pms1;
    const [x,y,z] = normals.slice(i*3,i*3+3);
    const tangent = Math.abs(x)>.98 ? [0,0,1] : [1,0,0];
    const d = x*tangent[0]+z*tangent[2];
    for (let k=0;k<3;k++) {
      bytes.setInt8(o+PMS1_LAYOUT_OFFSETS.normal+k,Math.round(127*normals[i*3+k]));
      bytes.setInt8(o+PMS1_LAYOUT_OFFSETS.tangent+k,
        Math.round(127*(tangent[k]-d*normals[i*3+k])/Math.sqrt(1-d*d)));
    }
  }
  return ground;
}

// Project triangles from below and retain the nearest height in metres.
// Work in a small window snapped to the floor texels, leaving the rest
// of the ground free of occlusion.
const size = 320;
function horizon(indices:ArrayLike<number>, p:ArrayLike<number>, tx:number,ty:number,tz:number) {
  const h = new Float32Array(size*size).fill(1);
  for (let i=0;i<indices.length;i+=3) {
    const a=3*indices[i], b=3*indices[i+1], c=3*indices[i+2];
    const y = ty+p[a+1], ym = ty+p[b+1], yn = ty+p[c+1];
    if (y>0.95 && ym>0.95 && yn>0.95) continue;
    const ax = tx+p[a]*density, az = tz+p[a+2]*density;
    const bx = tx+p[b]*density, bz = tz+p[b+2]*density;
    const cx = tx+p[c]*density, cz = tz+p[c+2]*density;
    const mx = bx-ax, mz = bz-az, nx = cx-ax, nz = cz-az;
    const det = mx*nz-mz*nx;
    if (Math.abs(det)<1e-8) continue;
    const x0 = Math.max(0,Math.ceil(Math.min(ax,bx,cx))), x1 = Math.min(size-1,Math.floor(Math.max(ax,bx,cx)));
    const z0 = Math.max(0,Math.ceil(Math.min(az,bz,cz))), z1 = Math.min(size-1,Math.floor(Math.max(az,bz,cz)));
    for (let z=z0;z<=z1;z++) for (let x=x0;x<=x1;x++) {
      const m = ((x-ax)*nz-(z-az)*nx)/det;
      const n = (mx*(z-az)-mz*(x-ax))/det;
      if (m<0 || n<0 || m+n>1) continue;
      const k = x+size*z;
      h[k] = Math.min(h[k],y+m*(ym-y)+n*(yn-y));
    }
  }
  return h;
}

// Repeated box filters approximate a soft disc. The second pass
// transposes back, so all reads stay in short contiguous spans.
function diffuse(src:Float32Array, out:Float32Array, r:number) {
  const scale = 1/(2*r+1);
  for (let j=0;j<size;j++) {
    const base = j*size;
    let sum = 0;
    for (let i=0;i<r;i++) sum += src[base+i];
    for (let i=0;i<size;i++) {
      if (i+r<size) sum += src[base+i+r];
      if (i>r) sum -= src[base+i-r-1];
      out[i*size+j] = sum*scale;
    }
  }
}

export function floorLight(indices:ArrayLike<number>,positions:ArrayLike<number>,base:Vec3,z:number):TextureCommand {
  const start = (side-size)/2;
  const row = Math.max(0,Math.min(side-size,start+Math.round((z-origin)*density)));
  const x = base[0]*density+size/2-0.5;
  const depth = (base[2]-origin)*density+side/2-0.5-row;
  const h = horizon(indices,positions,x,base[1],depth);
  const occ = new Float32Array(h.length);
  const temp = new Float32Array(h.length);
  const light = new Float32Array(h.length);
  for (const [range,radius,strength] of [[0.048,1,0.54],[0.197,4,0.37],[0.85,13,0.29]]) {
    for (let i=0;i<h.length;i++) {
      const t = Math.max(0,Math.min(1,h[i]/range));
      occ[i] = strength*(1-t)*(1-t);
    }
    for (let j=0;j<2;j++) {
      diffuse(occ,temp,radius);
      diffuse(temp,occ,radius);
    }
    for (let i=0;i<h.length;i++) light[i] += occ[i];
  }

  // The green channel is a uniformly rough floor. Only the red ambient
  // occlusion channel changes under the actor.
  const bytes = new Uint8Array(side*side*4);
  new Uint32Array(bytes.buffer).fill(0xff00efff);
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    bytes[((row+j)*side+start+i)*4] = Math.round(255*Math.max(0.08,1-light[j*size+i]));
  }
  return { op:'createTexture', id:8, target:'rgba8', srgb:false, width:side,height:side,levels:[bytes] };
}

// A fixed, low-contrast wash on a plain plane. The broken marks are in
// world units, so a moving boot has reference points even on a tracking shot.
export function plaster(resolution = 2048) {
  const size = resolution;
  let seed = 49831;
  const random = () => {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  const relief = new Float32Array(size*size);
  for (const [cells,gain] of [[6,4],[12,2.4],[32,1.7],[95,1.35],[203,1.2]]) {
    const n = cells+1;
    const field = Float32Array.from({ length:n*n },()=>gain*(2*random()-1));
    for (let j=0;j<size;j++) {
      const row = j*cells/size;
      const iy = Math.floor(row), fy = row-iy;
      for (let i=0;i<size;i++) {
        const col = i*cells/size;
        const ix = Math.floor(col), fx = col-ix;
        const k = iy*n+ix, a = field[k]*(1-fx)+field[k+1]*fx, b = field[k+n]*(1-fx)+field[k+n+1]*fx;
        relief[j*size+i] += a*(1-fy)+b*fy;
      }
    }
  }
  for (let i=0;i<19000;i++) {
    const x = random()*size, z = random()*size;
    const r = random();
    const length = (1.4+14*r**5)*size/2048, width = length*(0.1+0.38*random());
    const angle = 0.35+0.75*(random()-0.5)+0.4*Math.cos(x*0.017);
    const sn = Math.sin(angle), cs = Math.cos(angle);
    const depth = (random()-0.56)*(43-21*r);
    for (let j=Math.max(0,Math.floor(z-length));j<=Math.min(size-1,z+length);j++) {
      for (let k=Math.max(0,Math.floor(x-length));k<=Math.min(size-1,x+length);k++) {
        const d = Math.abs(((k-x)*cs+(j-z)*sn)/length);
        const t = ((k-x)*sn-(j-z)*cs)/width;
        if (d+Math.abs(t)<1) relief[j*size+k] += depth*Math.min(1,2*(1-d-Math.abs(t)));
      }
    }
  }
  const bytes = new Uint8Array(size*size*4);
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x = i/size*2-1, z = j/size*2-1;
    const fade = Math.min(1,6*(1-Math.max(Math.abs(x),Math.abs(z))));
    const k = j*size+i, q = k*4;
    const shade = Math.min(1,Math.abs(x*1.22)**1.35+0.15*z*z+0.85*Math.abs(z)**6);
    const wash = (relief[k]+3.2*(random()-0.5))*fade;
    bytes[q] = Math.round(158-36*shade+wash);
    bytes[q+1] = Math.round(150-16*shade+wash);
    bytes[q+2] = Math.round(133+4*shade+wash);
    bytes[q+3] = 255;
  }
  return texture(7,size,bytes,true,8);
}
