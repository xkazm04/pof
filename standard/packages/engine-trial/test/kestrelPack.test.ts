import { expect, it } from 'vitest';
import { pyramid } from '../src/kestrelPack.ts';

it('filters base colour in linear light and the two data maps without a gamma transform', () => {
  const tile = new Uint8Array(4*4*4);
  for (let i=0;i<16;i++) tile.set([i%2*255,130,0,255],i*4);
  const colour = pyramid(tile,4,true);
  expect(colour.map(data=>data.length)).toEqual([64,16,4]);
  expect([...colour[2]]).toEqual([188,130,0,255]);
  expect([...pyramid(tile,4,false)[2]]).toEqual([128,130,0,255]);
});
