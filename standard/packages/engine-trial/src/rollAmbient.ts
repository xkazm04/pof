import type { SkinnedMesh } from '@pof-std/engine-character';
import { hierarchyOf, type Branch } from './rollIntersections.ts';

/** Diffuse accessibility in the bind pose. Integrate the visible hemisphere
 * on a Fibonacci sphere. All vertices share the same directions so that
 * coincident vertices at UV cuts get exactly the same accessibility. */
export function occlusion(mesh: SkinnedMesh, count = 64, reach = 0.095): Float32Array {
  const pos = mesh.positions;
  const root = hierarchyOf(mesh,()=>'actor').shells[0].root;
  const shade = new Float32Array(mesh.labels.length);
  const sum = new Float32Array(mesh.labels.length);
  const normal = mesh.normals;
  for (let j=0;j<count;j++) {
    const y = 1-2*(j+0.5)/count;
    const r = Math.sqrt(1-y*y), theta = (j+0.5)*Math.PI*(3-Math.sqrt(5));
    const x = r*Math.cos(theta), z = r*Math.sin(theta);
    const ix = 1/x, iy = 1/(y||1e-14), iz = 1/z;

    // Traverse at most a hand's breadth. The ground and other figures
    // are excluded so an arm lifted in the air cannot take a floor shadow with it.
    function nearest(node: Branch, px:number,py:number,pz:number, stop:number): number {
      const x0 = (node.x0-px)*ix, x1 = (node.x1-px)*ix;
      const y0 = (node.y0-py)*iy, y1 = (node.y1-py)*iy;
      const z0 = (node.z0-pz)*iz, z1 = (node.z1-pz)*iz;
      const a = Math.max(0,Math.min(x0,x1),Math.min(y0,y1),Math.min(z0,z1));
      const b = Math.min(stop,Math.max(x0,x1),Math.max(y0,y1),Math.max(z0,z1));
      if (a>b) return stop;
      if (node.nodes) {
        const d = nearest(node.nodes[0],px,py,pz,stop);
        return nearest(node.nodes[1],px,py,pz,d);
      }
      for (const f of node.tris) {
        const i = f.a*3, j = f.b*3, k = f.c*3;
        const ax = pos[j]-pos[i], ay = pos[j+1]-pos[i+1], az = pos[j+2]-pos[i+2];
        const bx = pos[k]-pos[i], by = pos[k+1]-pos[i+1], bz = pos[k+2]-pos[i+2];
        const cx = y*bz-z*by, cy = z*bx-x*bz, cz = x*by-y*bx;
        const det = ax*cx+ay*cy+az*cz;
        if (Math.abs(det)<1e-14) continue;
        const qx = px-pos[i], qy = py-pos[i+1], qz = pz-pos[i+2];
        const u = (qx*cx+qy*cy+qz*cz)/det;
        if (u<0 || u>1) continue;
        const dx = qy*az-qz*ay, dy = qz*ax-qx*az, dz = qx*ay-qy*ax;
        const v = (x*dx+y*dy+z*dz)/det;
        if (v<0 || u+v>1) continue;
        const t = (bx*dx+by*dy+bz*dz)/det;
        if (t>0 && t<stop) stop = t;
      }
      return stop;
    }
    for (let i=0;i<shade.length;i++) {
      const k = 3*i, nx = normal[k], ny = normal[k+1], nz = normal[k+2];
      const w = x*nx+y*ny+z*nz;
      if (w<=0) continue;
      const bias = 0.00055;
      const t = nearest(root,pos[k]+bias*nx,pos[k+1]+bias*ny,pos[k+2]+bias*nz,reach);
      sum[i] += w;
      shade[i] += w*(1-t/reach)**2;
    }
  }
  return shade.map((v,i)=>sum[i]>0 ? Math.min(1,v/sum[i]) : 0);
}

/** Submillimetre pieces such as the eyelids cast sharp patterns in bind
 * space. Diffuse the baked component a little along smooth continuous surfaces.
 * Keep the original shadow at sharp creases and on the metalwork. */
export function diffuse(mesh: SkinnedMesh, values: Float32Array, iterations = 2): Float32Array {
  const { indices:f, normals:n,positions:p } = mesh;
  const sum = new Float32Array(values.length), weights = new Float32Array(values.length);
  for (let r=0;r<iterations;r++) {
    sum.fill(0);
    weights.fill(0);
    for (let i=0;i<f.length;i++) {
      const a = f[i], b = f[i%3===2 ? i-2 : i+1];
      const j = 3*a, k = 3*b;
      const cosine = n[j]*n[k]+n[j+1]*n[k+1]+n[j+2]*n[k+2];
      if (cosine<0.7) continue;
      const d2 = (p[j]-p[k])**2+(p[j+1]-p[k+1])**2+(p[j+2]-p[k+2])**2;
      const w = (cosine-0.7)/(1+12000*d2);
      sum[a] += w*values[b]; weights[a] += w;
      sum[b] += w*values[a]; weights[b] += w;
    }
    values = values.map((v,i)=>(1.1*v+sum[i])/(1.1+weights[i]));
  }
  return values;
}

/** Cooler creases on leather, red bounce in skin. Apply to the underpaint
 * before the lit pass. Moving parts still cast their live sun shadows. */
export function shadeColours(mesh: SkinnedMesh, colors: Uint8Array, ao: Float32Array): Uint8Array {
  const out = colors.slice();
  for (let i=0;i<ao.length;i++) {
    const name = mesh.groups[mesh.labels[i]].name.split('.')[0];
    const skin = /^(face|neck|ear|arm|palm|thumb|index|middle|ring|pinky)$/.test(name);
    const depth = /^(eye|lids|lower|brow|freckles|mouth)$/.test(name) ? 0.30 : skin ? 0.82 : 1.34;
    const weight = Math.min(0.82,ao[i]*depth);
    for (let k=0;k<3;k++) {
      const o = 4*i+k;
      const tint = skin ? [0.85,1.10,1.08] : [1.01,0.97,0.76];
      out[o] = Math.round(colors[o]*(1-weight*tint[k]));
    }
  }
  return out;
}
