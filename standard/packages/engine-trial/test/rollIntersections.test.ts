import { describe, expect, it } from 'vitest';
import { behind, closest, connectedSurfaces, crossings, hierarchyOf } from '../src/rollIntersections.ts';

function pair() {
  const mesh = {
    positions: Float32Array.of(
      0,0,0, 1,0,0, 0,1,0, 0,0,-0.1, 1,0,-0.1, 0,1,-0.1,
      0.3,0.2,0.06, 0.3,0.3,-0.008, 0.3,0.5,0.03),
    labels: Uint8Array.of(0,0,0,0,0,0,1,1,1),
    groups: [{ name:'wall',first:0,count:6 },{ name:'cloth',first:6,count:3 }],
    indices: Uint32Array.of(0,1,2, 3,5,4, 6,7,8),
  };
  const h = hierarchyOf(mesh);
  const p = Float64Array.from(mesh.positions);
  h.refit(p);
  return { h,p,wall:h.shells[0],cloth:h.shells[1] };
}

describe('dressed surface queries', () => {
  it('finds crossings within a folded panel while keeping embedded trim separate', () => {
    const {p} = pair();
    const mesh = {
      labels:new Uint8Array(9), indices:Uint32Array.of(0,1,2, 3,5,4, 6,7,8, 2,7,6),
      groups:[{name:'panel',first:0,count:12}],positions:Float32Array.from(p),
    };
    const surface = connectedSurfaces(mesh);
    expect(new Set(surface).size).toBe(2);
    expect(surface[1]).toBe(surface[8]);
    expect(surface[1]).not.toBe(surface[5]);
    const {root} = hierarchyOf(mesh).shells[0];
    const hits:number[][] = [];
    crossings(p,root,root,(a,b)=>{
      if (surface[a.a]===surface[b.a]) hits.push([a.i,b.i]);
    });
    expect(hits).toEqual([[0,2]]);
  });

  it('measures penetration from a crossing and updates when skinned positions change', () => {
    const { h,p,wall,cloth } = pair();
    expect(crossings(p,wall.root,cloth.root)).toBe(1);
    expect(behind(p,cloth,wall).depth).toBeCloseTo(0.008,7);
    p[7*3+2] += 0.010;
    h.refit(p);
    expect(crossings(p,wall.root,cloth.root)).toBe(0);
    expect(behind(p,cloth,wall).depth).toBe(0);
  });

  it('locates the closest face, edge or corner and respects the distance budget', () => {
    const { p,wall } = pair();
    const r = closest(p,7,wall.root);
    expect(r.triangle?.i).toBe(0);
    expect(r.u).toBeCloseTo(0.3,6);
    expect(r.v).toBeCloseTo(0.3,6);
    p.set([0.75,0.75,0],21);
    expect(closest(p,7,wall.root).squared).toBeCloseTo(0.125,7);
    p.set([-0.5,-0.5,0.5],21);
    expect(closest(p,7,wall.root).squared).toBeCloseTo(0.75,7);
    expect(closest(p,7,wall.root,0.1).triangle).toBeUndefined();
  });
});
