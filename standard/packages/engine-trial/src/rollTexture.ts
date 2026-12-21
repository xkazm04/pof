import type { TextureCommand } from '@pof-std/engine-render3d';

const fromByte = Array.from({length:256},(_,i)=>{
  const x = i/255;
  return x<=0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4;
});

export function toByte(x: number): number {
  const v = x<=0.0031308 ? 12.92*x : 1.055*x**(1/2.4)-0.055;
  return Math.round(255*Math.max(0,Math.min(1,v)));
}

/** Filter the stage's opaque materials in linear light. Stop before
 * distant mips would mix adjacent fabric swatches. */
export function texture(id: number, size: number, data: Uint8Array, srgb: boolean, count = 5): TextureCommand {
  const levels = [data];
  for (let l=1; l<count && size>1; l++) {
    const n = Math.floor(size/2);
    const prev = levels[l-1], out = new Uint8Array(n*n*4);
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const px = Math.floor(x*size/n), py = Math.floor(y*size/n);
      const i = (py*size+px)*4, o = (y*n+x)*4;
      for (let k=0;k<3;k++) {
        const a = prev[i+k], b = prev[i+k+4];
        const c = prev[i+k+4*size], d = prev[i+k+4*size+4];
        out[o+k] = srgb
          ? toByte((fromByte[a]+fromByte[b]+fromByte[c]+fromByte[d])*0.25)
          : Math.round((a+b+c+d)*0.25);
      }
      out[o+3] = 255;
    }
    levels.push(out);
    size = n;
  }
  const width = Math.sqrt(levels[0].length/4);
  return { op:'createTexture', id, target:'rgba8', srgb, width, height:width, levels };
}
