/**
 * The courier's dye sheet. The garment patterns supply the local UVs.
 * Each fabric shares a square across related pieces. Leave room inside
 * each tile for edge bleed, and use the mesh colours for dyed trim.
 */
import type { TextureCommand } from '@pof-std/engine-render3d';
import { texture, toByte } from './rollTexture.ts';
import type { SkinnedMesh } from '@pof-std/engine-character';

export const dyes = [
  'jerkin', 'boots', 'straps',
  'linen', 'trousers', 'kerchief',
  'hair', 'brass', 'skin',
] as const;
export type Dye = typeof dyes[number];

export function dyeOf(name: string): Dye | undefined {
  const part = name.split('.')[0];
  switch (part) {
    case 'jerkin': case 'guard': return 'jerkin';
    case 'shaft': case 'vamp': case 'sole': return 'boots';
    case 'belt': case 'bracer': case 'satchel': case 'sling': case 'straps': return 'straps';
    case 'cap': case 'sleeve': case 'hem': case 'tie': return 'linen';
    case 'trousers': return 'trousers';
    case 'scarf': return 'kerchief';
    case 'hair': case 'tail': return 'hair';
    case 'buckle': return 'brass';
    case 'palm': case 'thumb': case 'index': case 'middle': case 'ring': case 'pinky':
    case 'face': case 'neck': case 'arm': return 'skin';
  }
  return undefined;
}

const clamp = (x: number) => Math.min(1,Math.max(0,x));
export function paintUV(dye: Dye, u: number, v: number): [number,number] {
  const cell = dyes.indexOf(dye);
  return [(cell%3+0.07+0.86*clamp(u))/3, (Math.floor(cell/3)+0.93-0.86*clamp(v))/3];
}

// Median sRGB underpaint, linear headroom, brush contrast, roughness and metallic.
// Headroom lets a light stroke brighten dark leather under Poof's linear tint.
const surfaces: Record<Dye,[number,number,number,number,number,number,number]> = {
  jerkin:   [166,65,27, 0.63,1.08,0.64,0],
  boots:    [123,41,26, 0.64,1.04,0.68,0],
  straps:   [84,27,28,  0.62,1.02,0.58,0],
  linen:    [28,98,90,  0.60,0.80,0.86,0],
  trousers: [56,43,59,  0.67,0.71,0.85,0],
  kerchief: [186,40,23, 0.69,1.04,0.79,0],
  hair:     [125,39,18, 0.71,0.69,0.59,0],
  brass:    [205,127,30,0.86,0.73,0.42,0.63],
  skin:     [235,135,85,0.88,0.92,0.72,0],
};

// Dyed reinforcement and topstitching follow the pattern in bind
// space. y is elevation above the floor, angle turns from the front
// towards the outside of either thigh.
function twill(u:number,v:number) {
  const y = (v*.67+.31)*1000;
  const angle = (u-.5)*Math.PI*2/.82;
  const x = 70*angle;
  const outer = 104+9*Math.sin((y-470)/105)-4*Math.cos((y-342)/43);
  const falloff = clamp((911-y)/72)*clamp((y-339)/24);
  const seam = x-outer;
  const stitch = line((y+1)%12-6,3.8);
  const braid = line(seam,1.9)*.54-line(seam-3.5,1.7)*.30-.36*line(seam+6,1.1)*stitch;
  // Turned fabric over the kneecap, with a folded diamond at the top.
  const height = y-503;
  const side = Math.abs(x)-63 + Math.max(0,Math.abs(height)-40)*.28;
  const top = height-96+Math.abs(x)*.48;
  const base = -height-69+Math.abs(x)*.33;
  const edge = Math.max(side,top,base);
  const inset = clamp(1.5-edge);
  const field = 1-.30*inset-.40*line(edge,2.3)+.20*line(edge-3.5,1.6);
  const hem = .41*line(edge+7.6,1.6)*line((Math.abs(x)-Math.abs(height)+338)%13-6.5,4.3);
  const peak = Math.abs(height-68)*1.44+Math.abs(x);
  const tack = 1.16*line(peak-13,2.2);
  const twine = (tack+hem)*falloff;
  const pigment = 1+falloff*(field-braid-1);
  return [pigment+1.50*twine,pigment+.84*twine,pigment+.07*inset+.35*twine];
}

// The leather panel winds from one side of the centre back seam to
// the other. Cut a shallow yoke and a pair of curved darts, then stamp
// the same compass as the satchel below the crossing of its sling.
function yoke(u:number,v:number) {
  const x = Math.abs(u-Math.round(u))*960;
  if (x>198) return undefined;
  const y = 355.1*v-22.9;
  const shoulder = y-192-.38*x;
  const dart = x-(89+.22*y-14*Math.sin(y*.015));
  const mask = clamp((193-x)/48)*clamp((y-3)/10);
  const under = clamp(-shoulder*.19);
  const dartDark = line(dart,2.4)-.69*line(dart+4.0,1.8);
  const dartThread = line(dart+10,1.8)*line((y+1)%12-6,3.8);
  const fold = line(shoulder,2.7)-.8*line(shoulder-4.1,2.0);
  const edge = line(shoulder-10,1.7)*line((x+1)%14-7,4.2);
  const hem = line(y-13,1.55)*line((x+3)%14-7,4.4);
  const tone = 1+mask*(.10*clamp(shoulder*.32)-.13*clamp(dart*.24)*under
    -.43*(fold+dartDark*under)+.10*line(y-10,3.6));
  const z = Math.abs(y-88);
  const stamp = x+z*.84;
  const rays = .67*Math.max(x,z)+1.4*Math.min(x,z);
  const gilt = (d:number,w:number)=>clamp((w+1.6-Math.abs(d))/3.2);
  const inset = clamp((40-stamp)*.3);
  const gleam = gilt(x-z*.94,3.2)*gilt(z-16,4.2);
  const rose = gilt(stamp-52,2.4)+.48*gilt(stamp-45,1.5)
    +gilt(rays-24,3.45)+.60*gleam+gilt(stamp,10);
  const imprint = tone-.18*inset-.40*(gilt(stamp-55,2.15)+gilt(rays-27,2.45));
  const thread = .69*mask*(edge+dartThread*under+hem)+1.16*rose;
  return [imprint+1.02*thread,imprint+1.69*thread,imprint+.54*thread];
}

/** Non-UV parts are separate components built by oval, cord or compass.
 * Keep little metal attachments off the leather and out of its stitching. */
function gridded(mesh: SkinnedMesh): Uint8Array {
  const has = new Uint8Array(mesh.labels.length);
  const { indices:f, uvs:uv } = mesh;
  for (let k=0;k<f.length;k+=3) {
    const a=f[k], b=f[k+1], c=f[k+2];
    if (uv[2*a] || uv[2*a+1] || uv[2*b] || uv[2*b+1] || uv[2*c] || uv[2*c+1]) {
      has[a]=has[b]=has[c]=1;
    }
  }
  return has;
}

// Give the two outsoles separate wear. Reserve the left part of their
// leather swatch for it. The u coordinate follows distance out from
// the centre of the foot and v follows length from heel to toe.
const shoeU = (x:number)=>.133+2.08*(Math.abs(x)-.0905)+(x>0 ? .27 : 0);
const shoeV = (z:number)=>.50+3.16*(z-.081);

// Edge of the last in millimetres. Measure from the perimeter so
// the stitches round the toe and follow the curve of the arch.
const edge = [
  [0,-62],[-23,-53],[-34,-25],[-37,0],[-37,32],[-42,81],
  [-51,144],[-52,180],[-48,203],[-41,215],[-30,222],[-12,224],
  [6,222],[18,215],[29,203],[39,187],[48,167],[51,144],
  [49,116],[46,81],[43,18],[39,-5],[35,-25],[30,-41],[23,-53],[14,-60],[0,-62],
];

function weltPoint(x:number,z:number) {
  let nearest = Infinity, at = 0, travelled = 0;
  for (let j=1;j<edge.length;j++) {
    const [x0,z0] = edge[j-1], [x1,z1] = edge[j];
    const a = x1-x0, b = z1-z0, size = a*a+b*b;
    const s = clamp(((x-x0)*a+(z-z0)*b)/size);
    const d = (x-x0-a*s)**2+(z-z0-b*s)**2;
    const arc = Math.sqrt(size);
    if (d<nearest) {
      nearest = d;
      at = travelled+s*arc;
    }
    travelled += arc;
  }
  return {inset:Math.sqrt(nearest),at};
}

const line = (d:number,width:number)=>clamp(width+.55-Math.abs(d));
function tread(x:number,z:number) {
  const {inset,at} = weltPoint(x,z);
  const retreat = 1-clamp((inset-10)*.28);
  const heel = clamp((10-z)/4), toe = clamp((z-76)/7);
  const contact = heel+toe;
  // A darker welt and a groove around a sewn edge.
  const stitch = line(inset-6.6,1.1) * line((at%9)-4.5,2.7);
  const finish = .88+.26*contact-.34*retreat-.37*line(inset-10,1.9)+.72*stitch;
  const corners = Math.abs(x+3);
  const chevron = z+(z>30 ? -1 : 1)*corners*.46;
  const grooves = line((chevron+180)%20-10,2.3);
  const burnish = line((chevron+177)%20-10,1.4);
  const latch = contact*(1-retreat);
  const diamond = corners*.91 + Math.abs(z-44)*.77;
  const stamp = line(diamond-16,2.1)+line(diamond-10,1.3);
  return finish+latch*(.20*burnish-.43*grooves)-.53*stamp+.30*clamp((8-diamond)*.3);
}

/** Extra vertices at UV cuts on the render mesh. Each copied corner
 * keeps the same position, normal, weights and place in the index list. */
function cutCharts(mesh: SkinnedMesh, colors: Uint8Array) {
  const sources = Array.from(mesh.labels.keys());
  const indices = mesh.indices.slice();
  const uv = [...mesh.uvs];
  const linen = new Set<number>();
  const copies = new Map<string,number>();
  function cut(k:number, u:number, v:number, cloth=false) {
    const source = mesh.indices[k];
    const key = [source,u,v].join('/');
    let next = copies.get(key);
    if (next===undefined) {
      next = sources.length;
      copies.set(key,next);
      sources.push(source);
      uv.push(u,v);
      if (cloth) linen.add(next);
    }
    indices[k] = next;
  }
  for (const { first,count,name } of mesh.groups) {
    if (!/^(trousers|jerkin|face|hair|tail|satchel)$/.test(name)) continue;
    for (let k=first;k<first+count;k+=3) {
      const corners = [k,k+1,k+2];
      const u = corners.map(i=>uv[indices[i]*2]);
      const v = corners.map(i=>uv[indices[i]*2+1]);
      if (name==='jerkin') {
        // The linen below the vest is continuous with the inset under its laces.
        const lower = Math.max(...v)<0.40;
        if (lower || u.every(x=>Math.abs(x-0.5)<2.1/48)) {
          corners.forEach((i,j)=>cut(i,u[j],v[j],true));
        }
      } else if (name==='trousers') {
        // Keep the twill winding around each leg through the angular seam.
        if (Math.max(...u)-Math.min(...u)>0.5) {
          const shift = u.reduce((s,x)=>s+x,0)/3 < 0.5 ? -1 : 1;
          corners.forEach((i,j)=>{
            if (shift*(0.5-u[j])>0) cut(i,u[j]+shift,v[j]);
          });
        }
      } else {
        // A shared pole closes each rolled lock, crown and bag. Sample
        // the adjacent edge at the pole to avoid pulling in the opposite rim.
        if (Math.max(...v)-Math.min(...v)<0.4 && Math.max(...u)-Math.min(...u)<0.4) continue;
        const j = corners.findIndex((_,p)=>u[p]===0 && v[p]===0);
        if (j>=0) cut(k+j,(u[(j+1)%3]+u[(j+2)%3])/2,(v[(j+1)%3]+v[(j+2)%3])/2);
      }
    }
  }
  const used = [...new Set(indices)];
  const remap = new Uint32Array(sources.length);
  const uvs = new Float32Array(2*used.length);
  used.forEach((v,i)=>{
    remap[v] = i;
    uvs[2*i] = uv[2*v];
    uvs[2*i+1] = uv[2*v+1];
  });
  function expand<T extends Float32Array | Uint8Array>(src: T, stride:number): T {
    const out = new (src instanceof Float32Array ? Float32Array : Uint8Array)(used.length*stride);
    for (let i=0; i<used.length; i++) {
      const o = sources[used[i]]*stride;
      for (let j=0; j<stride; j++) out[i*stride+j] = src[o+j];
    }
    return out as T;
  }
  return {
    mesh: {
      ...mesh,indices:indices.map(v=>remap[v]),uvs,
      positions:expand(mesh.positions,3), normals:expand(mesh.normals,3),
      joints:expand(mesh.joints,4), weights:expand(mesh.weights,4), labels:expand(mesh.labels,1),
    },
    colors:expand(colors,4), linen:new Set([...linen].map(i=>remap[i])),
  };
}

export function dressColours(source: SkinnedMesh, color0: Uint8Array) {
  const {mesh,colors,linen} = cutCharts(source,color0);
  const uvs = mesh.uvs;
  const tints = colors.slice();
  const chart = gridded(mesh);
  for (let i=0; i<mesh.labels.length; i++) {
    const name = mesh.groups[mesh.labels[i]].name;
    const part = name.split('.')[0];
    let u = uvs[2*i], v = uvs[2*i+1];
    let dye = linen.has(i) ? 'linen' : dyeOf(name);
    if (!chart[i] && /^(guard|sling|bracer|satchel|straps|buckle|laces)$/.test(part)) {
      dye = 'brass';
      u = 0.5+0.38*mesh.normals[3*i];
      v = 0.5+0.38*mesh.normals[3*i+1];
    }
    if (!dye) {
      // The unpainted swatch sits in the top-left gutter.
      uvs.set([0.008,0.008],2*i);
      continue;
    }
    switch (part) {
      case 'jerkin':
        if (dye==='linen') v = 0.045+v*0.94;
        else v = (v-0.37)/0.67;
        break;
      case 'guard':
        if (dye==='jerkin') u = .222+.556*u;
        break;
      case 'trousers':
        u = 0.09+0.82*u;
        v = (v-0.31)/0.67;
        break;
      case 'cap': case 'sleeve':
        v = 0.045+0.91*v;
        break;
      case 'sling':
        if (dye==='straps') [u,v] = [v,0.3+0.19*u];
        break;
      case 'hem':
        v *= 1.65;
        break;
      case 'shaft': case 'vamp':
        u = .56+.44*u;
        break;
      case 'sole':
        if (v===0) colors.set([18,8,6],4*i);
        u = shoeU(mesh.positions[i*3]);
        v = shoeV(mesh.positions[i*3+2]);
        break;
    }
    uvs.set(paintUV(dye,u,v),2*i);
    for (let k=0;k<3;k++) {
      const o = 4*i+k;
      tints[o] = Math.min(255,Math.round(colors[o]/surfaces[dye][3]));
    }
  }
  return { mesh, colors:tints };
}

export interface PaintPixels {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** Read the painted sheet as pigment variation over the pattern's own dyes.
 * Surface response comes from the same UV chart, including burnished edges. */
export function paintTextures(sheet: PaintPixels): [TextureCommand, TextureCommand] {
  const {width:n, height, data} = sheet;
  if (n!==height || n<96 || data.length!==n*n*4) throw new RangeError('Expected a square RGBA costume sheet');
  const paint = new Uint8Array(data.length);
  const orm = new Uint8Array(data.length);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i = 4*(y*n+x);
    // Reserve one blank swatch in the top-left gutter.
    if (x<0.015*n && y<0.015*n) {
      paint.set([255,255,255,255],i);
      orm.set([255,192,0,255],i);
      continue;
    }
    const row = Math.floor(y*3/n), col = Math.floor(x*3/n);
    const dye = dyes[3*row+col];
    const base = surfaces[dye];
    const [, , , mid, contrast, rough, metallic] = base;
    const value = (data[i]+2*data[i+1]+data[i+2])/(base[0]+2*base[1]+base[2]);
    const u = (3*(x+.5)/n-col-.07)/.86, v = (row+.93-3*(y+.5)/n)/.86;
    const sole = dye==='boots' && u<.54;
    const stain = sole ? tread((u-(u<.268 ? .133 : .403))*1000/2.08,(v-.5)*1000/3.16+81)
      : 1;
    const seam = dye==='trousers' ? twill(u,v) : dye==='jerkin' ? yoke(u,v) : undefined;
    for (let k=0;k<3;k++) {
      const chroma = data[i+k]/base[k]-value;
      const tint = Math.max(0.35,value+0.45*chroma);
      paint[i+k] = toByte(mid*(sole ? Math.min(1.34,tint)**.76 : tint**contrast)*(seam?.[k]??stain));
    }
    paint[i+3] = 255;
    orm[i] = 255;
    orm[i+1] = Math.round(255*clamp(rough-0.09*(value-1)));
    orm[i+2] = Math.round(255*metallic);
    orm[i+3] = 255;
  }
  return [texture(6,n,paint,true), texture(3,n,orm,false)];
}
