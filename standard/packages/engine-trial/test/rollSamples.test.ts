import { expect,test } from 'vitest';
import { central, detector, exposures } from '../src/rollSamples.ts';

test('sampling preserves the camera centre and stays inside the sun disc', () => {
  expect(exposures(1)).toEqual([central]);
  for (const n of [4,8,12,16,24,32]) {
    const samples = exposures(n,0.02);
    for (const k of ['dx','dy'] as const) {
      expect(samples.reduce((s,v)=>s+v[k],0)).toBeCloseTo(0,8);
      expect(new Set(samples.map(s=>s[k])).size).toBe(n);
    }
    for (const {sun} of samples) {
      expect(Math.hypot(...sun)).toBeCloseTo(1,8);
      expect(Math.hypot(...sun.map((v,i)=>v-central.sun[i]))).toBeLessThan(0.02);
    }
  }
});

test('detector resolves light before encoding to sRGB', () => {
  const film = detector(1,1);
  film.add(Uint8Array.of(0,10,255,255));
  film.add(Uint8Array.of(255,10,0,255));
  expect([...film.read()]).toEqual([188,10,188,255]);
  const ramp = Uint8Array.from({length:256},(_,i)=>i);
  const fixed = detector(64,1);
  fixed.add(ramp);
  expect(fixed.read()).toEqual(ramp);
});
