import { decodeResources, type TextureCommand } from '@pof-std/engine-render3d';
import type { Body } from './liveContract.ts';
import type { Bone } from './kestrelImport.ts';
import { kestrel } from './kestrelSkin.ts';

interface SkinFile {
  bones: Bone[];
  mesh: string;
  region: string;
}

export interface PackedCast {
  bodies: Record<Body,SkinFile>;
  images: string[];
}

// All assets live in the document so the same build works on file://.
function bytes(base64: string) {
  const raw = atob(base64), data = new Uint8Array(raw.length);
  for (let i=0;i<raw.length;i++) data[i] = raw.charCodeAt(i);
  return data;
}

const linear = Float32Array.from({ length:256 },(_,i)=>{
  const c = i/255;
  return c<=0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
});
const gamma = Uint8Array.from({ length:4097 },(_,i)=>{
  const l = i/4096;
  return Math.round(255*(l<=0.0031308 ? l*12.92 : 1.055*l**(1/2.4)-0.055));
});

/** Average base colour in linear light. The other maps are linear data.
 * Normal samples are normalised by the material shader after filtering. */
export function pyramid(pixels: Uint8Array, size: number, colour: boolean) {
  const levels = [pixels];
  for (let side=size;side>1;side>>=1) {
    const next = new Uint8Array(side*side);
    let dst = 0;
    for (let y=0;y<side;y+=2) for (let x=0;x<side;x+=2) {
      const row = 4*(y*side+x);
      for (let k=0;k<3;k++) {
        const a = row+k, b = a+4*side;
        const p = pixels[a], q = pixels[a+4], r = pixels[b], s = pixels[b+4];
        next[dst++] = colour
          ? gamma[Math.round(1024*(linear[p]+linear[q]+linear[r]+linear[s]))]
          : (p+q+r+s+2)>>2;
      }
      next[dst++] = 255;
    }
    levels.push(next);
    pixels = next;
  }
  return levels;
}

async function texture(image: string, index: number): Promise<TextureCommand> {
  const source = new Blob([bytes(image)],{ type:'image/png' });
  const bitmap = await createImageBitmap(source,{ colorSpaceConversion:'none' });
  const { width,height } = bitmap;
  if (width!==height || width>2048 || width & (width-1)) throw new Error('Expected a square power-of-two atlas');
  const canvas = new OffscreenCanvas(width,height);
  const ctx = canvas.getContext('2d',{ willReadFrequently:true })!;
  ctx.drawImage(bitmap,0,0);
  bitmap.close();
  const data = ctx.getImageData(0,0,width,height).data;
  const levels = pyramid(new Uint8Array(data.buffer),width,index===0);
  return { op:'createTexture', id:11+index, width,height, srgb:index===0, target:'rgba8',levels };
}

export async function castFrom(pack: PackedCast) {
  const maps = Promise.all(pack.images.map(texture));
  async function character(body: Body) {
    const { mesh,bones,region } = pack.bodies[body];
    const stream = new Blob([bytes(mesh)]).stream().pipeThrough(new DecompressionStream('gzip'));
    const result = decodeResources(await new Response(stream).arrayBuffer());
    if (!result.ok) throw new Error(result.reason);
    const command = result.value.commands[0];
    if (command.op!=='createMesh') throw new Error('Missing Kestrel mesh');
    return kestrel(body,bones,command,bytes(region),await maps);
  }
  const [A,B] = await Promise.all([character('A'),character('B')]);
  return { A,B };
}
