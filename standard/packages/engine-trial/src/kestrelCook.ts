import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeResources } from '@pof-std/engine-render3d';
import type { Body } from './liveContract.ts';
import { importKestrel } from './kestrelImport.ts';
import type { PackedCast } from './kestrelPack.ts';

export function cookCast(folder: string): PackedCast {
  const images: Buffer[] = [];
  function cook(body: Body) {
    const file = 'kestrel-'+body+'.glb';
    const glb = readFileSync(join(folder,file));
    let data: ReturnType<typeof importKestrel>;
    try {
      data = importKestrel(glb,body);
    } catch (e) {
      throw new Error(file+': '+(e instanceof Error ? e.message : String(e)),{ cause:e });
    }
    data.images.forEach((v,i)=>{
      if (!images[i]) images.push(Buffer.from(v));
      else if (!images[i].equals(v)) throw new Error(file+': its atlas '+i+' differs from the one of kestrel-A.glb');
    });
    const blob = encodeResources({ seq:1, commands:[data.mesh] });
    return {
      bones:data.bones,
      region:Buffer.from(data.region).toString('base64'),
      mesh:gzipSync(new Uint8Array(blob),{ level:9 }).toString('base64'),
    };
  }
  const bodies = { A:cook('A'), B:cook('B') };
  return { bodies, images:images.map(b=>b.toString('base64')) };
}
