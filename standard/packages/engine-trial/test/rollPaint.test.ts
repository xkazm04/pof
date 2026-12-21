import { readFileSync } from 'node:fs';
import { describe,expect,it } from 'vitest';
import { decodePng } from '@pof-std/engine-cook';
import { jointsOf,positionsOf,weightsOf } from '@pof-std/engine-render3d';
import { courierActor } from '../src/rollActor.ts';
import { actorMesh } from '../src/rollStage.ts';
import { dressColours, dyes, paintTextures, paintUV } from '../src/rollPaint.ts';
import { paintGuide } from '../src/rollGuide.ts';

describe('the courier dye sheet',()=>{
  const actor = courierActor();
  const original = actor.mesh;

  it('keeps every corner on its original position and skin, including UV cuts',()=>{
    const raw = actorMesh(actor);
    const painted = actorMesh(actor,true);
    const a = raw.lods[0].indices, b = painted.lods[0].indices;
    expect(b.length).toBe(a.length);
    const same = (x:ArrayLike<number>,y:ArrayLike<number>,size:number)=>a.every((i,k)=>{
      for (let j=0;j<size;j++) if (x[size*i+j]!==y[size*b[k]+j]) return false;
      return true;
    });
    expect(same(positionsOf(raw),positionsOf(painted),3)).toBe(true);
    expect(same(jointsOf(raw)!,jointsOf(painted)!,4)).toBe(true);
    expect(same(weightsOf(raw)!,weightsOf(painted)!,4)).toBe(true);
    expect(new Set(b).size).toBe(positionsOf(painted).length/3);
  });

  it('assigns full triangles to individual fabric squares and reuses the same guide',()=>{
    const {mesh} = dressColours(original,actor.colors);
    const tile = (a:number,b:number)=>Math.floor(3*a)+3*Math.floor(3*b);
    const chart = (v:number)=>tile(mesh.uvs[2*v],mesh.uvs[2*v+1]);
    expect(mesh.indices.every((v,i)=>chart(v)===chart(mesh.indices[i-i%3]))).toBe(true);
    expect(mesh.uvs.every(u=>u>0 && u<1)).toBe(true);
    expect(new Set(mesh.indices.map(chart)).size).toBe(dyes.length);
    const { width,height,rgba } = paintGuide(96);
    dyes.forEach((name,i)=>expect(tile(...paintUV(name,0.5,0.5))).toBe(i));
    const [paint,orm] = paintTextures({ width,height,data:rgba });
    expect(paint.srgb).toBe(true);
    expect(orm.srgb).toBe(false);
    expect(paint.levels.map(l=>l.length)).toEqual([96,48,24,12,6].map(n=>4*n*n));
    expect(()=>paintTextures({ width,height:height+1,data:rgba })).toThrow(/square/);
  });

  it('keeps the two tread stamps apart from one another and the boot uppers',()=>{
    const {mesh} = dressColours(original,actor.colors);
    function limits(prefix:string) {
      const corners = Array.from(mesh.labels.keys()).filter(i=>mesh.groups[mesh.labels[i]].name.startsWith(prefix));
      const u = corners.map(i=>mesh.uvs[i*2]);
      return [Math.min(...u),Math.max(...u)];
    }
    const a = limits('sole.r'), b = limits('sole.l');
    expect(a[0]).toBeGreaterThan(paintUV('boots',0,0)[0]);
    expect(a[1]).toBeLessThan(b[0]);
    expect(b[1]).toBeLessThan(Math.min(limits('shaft')[0],limits('vamp')[0]));
  });

  it('reserves the back seam for the compass and leaves the shoulder guard clear',()=>{
    const {mesh} = dressColours(original,actor.colors);
    const guard:number[] = [], back:number[] = [];
    for (let i=0;i<mesh.labels.length;i++) {
      const u = mesh.uvs[2*i], v = mesh.uvs[2*i+1];
      if (u>=1/3 || v>=1/3) continue;
      const name = mesh.groups[mesh.labels[i]].name;
      if (name==='guard.r') guard.push(u);
      if (name==='jerkin') back.push(u);
    }
    const a = paintUV('jerkin',.21,.5)[0], b = paintUV('jerkin',.79,.5)[0];
    expect(guard.length).toBeGreaterThan(50);
    expect(guard.every(u=>u>a && u<b)).toBe(true);
    expect(back.some(u=>u<a)).toBe(true);
    expect(back.some(u=>u>b)).toBe(true);
  });

  it('loads the checked-in source at its painted resolution',async ()=>{
    const source = await decodePng(readFileSync(new URL('../harness/courier-paint.png',import.meta.url)));
    expect([source.width,source.height]).toEqual([1254,1254]);
    expect(source.rgba.length).toBe(1254*1254*4);
  });
});
