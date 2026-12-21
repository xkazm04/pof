import { expect, it } from 'vitest';
import { affineTransformPoint, type Vec3 } from '@pof-std/engine-motion';
import { accessories } from '../src/kestrelLag.ts';
import type { Bone } from '../src/kestrelImport.ts';

const anchor: Vec3 = [-0.19,1.02,0.07];
const identity = [1,0,0,0,1,0,0,0,1,0,0,0];
const names = ['Spine','Charm.L','Pouch','Forelock','Charm.R','Knot'];
const bones: Bone[] = names.map(name=>({
  name,p:anchor,parent:0,q:[0,0,0,1],inverse:[...identity.slice(0,9),...anchor.map(v=>-v)],
}));
const rest = new Float32Array(names.flatMap(()=>identity));
const out = (step: ReturnType<typeof accessories>, x: number, free = 1) => {
  const palette = rest.slice();
  step(palette,[x,0.4,297],free);
  return palette;
};

it('lags a lateral acceleration while preserving all attachment points', () => {
  const step = accessories(bones,false);
  for (let t=0;t<5;t++) expect(out(step,t/16)).toEqual(rest);
  const a = out(step,0.5);
  expect(a.slice(0,12)).toEqual(rest.slice(0,12));
  for (let j=1;j<bones.length;j++) {
    const p = affineTransformPoint(a,j*12,anchor);
    for (let k=0;k<3;k++) expect(p[k]).toBeCloseTo(anchor[k],6);
    expect(a.slice(j*12,j*12+9)).not.toEqual(rest.slice(j*12,j*12+9));
  }
  const bob: Vec3 = [anchor[0],anchor[1]-0.025,anchor[2]];
  expect(affineTransformPoint(a,12,bob)[0]).toBeLessThan(anchor[0]);
  for (let t=0;t<120;t++) out(step,0.5);
  expect(out(step,0.5)).toEqual(rest);
});

it('carries the spring through the tuck, with separate deterministic histories per actor', () => {
  const actor = accessories(bones,true), twin = accessories(bones,true), idle = accessories(bones,true);
  for (let t=0;t<20;t++) {
    const x = t<10 ? 0 : (t-10)**2/80;
    const free = t<15 ? 0 : 1;
    const a = out(actor,x,free);
    expect(out(idle,0)).toEqual(rest);
    expect(out(twin,x,free)).toEqual(a);
    if (!free) expect(a).toEqual(rest);
    else expect(a).not.toEqual(rest);
    expect(a.every(Number.isFinite)).toBe(true);
  }
  expect(out(accessories(bones,true),10)).toEqual(rest);
});
