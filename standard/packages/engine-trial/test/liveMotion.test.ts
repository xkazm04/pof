import { expect, it } from 'vitest';
import { playback, score } from '../src/rollScore.ts';
import { Ground } from '../src/liveGround.ts';
import { rowan } from '../src/liveRowan.ts';
import { player, record } from '../src/liveMotion.ts';
import { REGIONS, type Input, type Start } from '../src/liveContract.ts';
import { clearance } from '../src/liveSkin.ts';

const ground = new Ground([
  { type: 'ramp', min: [-1, -3], max: [2,3], axis: 'x', h0: 0, h1: 1.092 },
  { type: 'box', min: [2,-3], max:[7,3], height:1.092 },
]);
const action = playback(Array.from({ length: 101 }, (_, t) => score(t)));

it('repeats exact world palettes after reset, reacts to a hit and clears the grade with both bodies', () => {
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const points = new Float32Array(surface.bind.length);
    for (const region of REGIONS) expect(surface.region).toContain(REGIONS.indexOf(region));
    const make = () => player(character, ground, action, { body, position: [-2,0,0], facing: [1,0], speed: 3.5 });
    const main = make(), again = make();
    let min = Infinity;
    for (let i = 0; i < 80; i++) {
      const input: Input = { stick:[3.5,0], roll:i === 13, hit:i === 29 ? { from:[0,1] } : null };
      const a = main.tick(input), b = again.tick(input);
      if (i % 7 === 0) expect(record(a).palette).toEqual(record(b).palette);
      if (i === 29) expect(a.state).toBe('hit');
      if (i === 79) expect(a.state).toBe('jog');
      surface.deform(a.skin.matrices, points);
      min = Math.min(min, clearance(ground, a.skin.origin, points, surface.region).gap);
    }
    expect(min).toBeGreaterThan(-0.002);
    expect(min).toBeLessThan(0.01);
  }
});

it('returns control after the catch and carries a late press into the next gather', () => {
  const floor = new Ground([]);
  const character = rowan('A');
  const start = { body:'A' as const, position:[0,0,0] as [number,number,number], facing:[1,0] as [number,number], speed:3.6 };
  const make = () => player(character,floor,action,start);
  const a = make(), b = make(), reference = make();
  const turn = -Math.SQRT1_2*3.6;
  const path = [];
  let repeated = false, response = 0;
  for (let i=0;i<110;i++) {
    const input: Input = { stick:[3.6,0], roll:i === 16, hit:null };
    const x = a.tick(i>=72 ? { ...input,stick:[turn,turn] } : input);
    const y = b.tick(i>=72 ? { ...input,stick:[-turn,turn],roll:i===72 } : input);
    path.push(x.collider.center);
    const paired = reference.tick(input);
    if (i===74) {
      // The jog is still blended with the roll for this tick. Turning
      // already changes the path before the last recovery key.
      expect(x.state).toMatch(/^roll\./);
      expect(x.root[2]).toBeLessThan(paired.root[2]-0.012);
      expect(y.root[2]).toBeCloseTo(paired.root[2],6);
      for (let j=0;j<y.skin.matrices.length;j++) response += Math.abs(y.skin.matrices[j]-paired.skin.matrices[j]);
    }
    if (i>90 && y.state.startsWith('roll.')) repeated = true;
  }
  expect(repeated).toBe(true);
  expect(response).toBeGreaterThan(1);
  const dx = path[95][0]-path[89][0], dz = path[95][2]-path[89][2];
  expect(dx).toBeLessThan(-0.15);
  expect(dz).toBeLessThan(-0.15);
  expect(Math.abs(dx-dz)).toBeLessThan(0.13);
});

it('releases a planted foot on entry and recovery without snapping a knee or a wrist', () => {
  const floor = new Ground([]);
  let worst = 0;
  for (const body of ['A','B'] as const) {
    const c = rowan(body);
    const n = c.surface.bind.length;
    const points = [0,1,2].map(() => new Float32Array(n));
    // Exercise both release windows. These tests use unfitted poses
    // for the roll. The full tumble uses the fitted action in Chrome.
    const windows = [[2.74,-135,18,76,112],[4.35,90,18,76,112],[4.3,0,68,68,84]];
    for (const [speed,deg,press,first,end] of windows) {
      const me = player(c,floor,action,{ body, position:[0,0,0], facing:[0,1], speed });
      const angle = deg*Math.PI/180;
      for (let i=0;i<end;i++) {
        const { skin } = me.tick({
          stick:i < 80 ? [0,speed] : [speed*Math.sin(angle),speed*Math.cos(angle)],
          roll:i===press, hit:null,
        });
        if (i<first) continue;
        const a = points[(i+1)%3], b = points[(i+2)%3], d = points[i%3];
        c.surface.deform(skin.matrices,d);
        for (let j=0;j<n;j+=3) {
          d[j] += skin.origin[0];
          d[j+1] += skin.origin[1];
          d[j+2] += skin.origin[2];
          if (i<first+2) continue;
          const x = a[j]-2*b[j]+d[j], y = a[j+1]-2*b[j+1]+d[j+1], z = a[j+2]-2*b[j+2]+d[j+2];
          worst = Math.max(worst,x*x+y*y+z*z);
        }
      }
    }
  }
  expect(Math.sqrt(worst)).toBeLessThan(0.08);
});

it('keeps a continuous support history when a reversal leaves and re-enters the nearby terrain', () => {
  const box = new Ground([{ type:'box', min:[-2,-5], max:[0,5], height:0.15 }]);
  const character = rowan('B');
  const speed = 3.5;
  const start: Start = { body:'B', position:[3.52-20*speed/60,0,0], facing:[1,0], speed };
  const make = () => player(character,box,action,start);
  const a = make(), b = make();
  let farthest = 0, last = 0;
  for (let i=0;i<80;i++) {
    const input: Input = { stick:[i<20 ? speed : -speed,0], roll:i===20, hit:null };
    const x = a.tick(input), y = b.tick(input);
    farthest = Math.max(farthest,x.root[0]);
    last = x.root[0];
    if (i%12===0) expect(record(x).palette).toEqual(record(y).palette);
    expect(Number.isFinite(x.skin.origin[1])).toBe(true);
  }
  expect(farthest).toBeGreaterThan(3.6);
  expect(last).toBeLessThan(0.5);
});

it('keeps ground contact through a blow to the chest as the shoulders roll onto the hip', () => {
  const box = new Ground([{ type:'box', min:[-6,-6], max:[6,6], height:0.6 }]);
  const character = rowan('B');
  const start: Start = { body:'B', position:[0,0.6,0], facing:[1,0], speed:4 };
  const make = () => player(character,box,action,start);
  const a = make(), b = make();
  const { surface } = character;
  const points = new Float32Array(surface.bind.length);
  for (let i=0;i<60;i++) {
    const input: Input = { stick:i<12 ? [4,0] : [0,-4], roll:i===12, hit:null };
    const x = a.tick(input), y = b.tick(i===47 ? { ...input,hit:{ from:[-0.8,0.6] } } : input);
    if (i<48) continue;
    const support = ({ skin }: typeof x) => {
      surface.deform(skin.matrices,points);
      return clearance(box,skin.origin,points,surface.region).gap;
    };
    expect(support(y)).toBeCloseTo(support(x),5);
    if (i===52) expect(y.skin.matrices).not.toEqual(x.skin.matrices);
  }
});

it('lets the hips rise between contacts on the approach to a steep incline', () => {
  const uphill = new Ground([{ type:'ramp', min:[0,-4], max:[3,4], h0:0, h1:1.092, axis:'x' }]);
  const c = rowan('B');
  const jog = player(c,uphill,action,{ body:'B',speed:4.5,position:[-2,0,0],facing:[1,0] });
  const y: number[] = [];
  let spike = 0;
  for (let t=0;t<42;t++) {
    const { skin } = jog.tick({ stick:[4.5,0], roll:false, hit:null });
    y.push(skin.origin[1]);
    if (t>=2) spike = Math.max(spike,Math.abs(y[t-2]+y[t]-2*y[t-1]));
  }
  expect(spike).toBeLessThan(0.035);
});

it.each([
  { body:'A' as const, press:18, blow:33, direction:1 },
  { body:'B' as const, press:38, blow:50, direction:-1 },
])('absorbs a hit in the shoulders while preserving the reach for body $body', ({ body,press,blow,direction }) => {
  const c = rowan(body);
  const start: Start = { body,position:[0,0,0],facing:[1,0],speed:3.5 };
  const make = () => player(c,new Ground([]),action,start);
  const a = make(), b = make();
  const points = new Float32Array(c.surface.bind.length), other = points.slice();
  const peak = REGIONS.map(()=>0);
  for (let i=0;i<blow+5;i++) {
    const input: Input = { stick:[i<press ? 3.5 : direction*3.5,0],roll:i===press,hit:null };
    const x = a.tick(input).skin, y = b.tick(i===blow ? { ...input,hit:{ from:[0,direction] } } : input).skin;
    if (i<blow) continue;
    c.surface.deform(x.matrices,points);
    c.surface.deform(y.matrices,other);
    for (let j=0;j<c.surface.region.length;j++) {
      const r = c.surface.region[j];
      const dx = x.origin[0]+points[3*j]-y.origin[0]-other[3*j];
      const dz = x.origin[2]+points[3*j+2]-y.origin[2]-other[3*j+2];
      peak[r] = Math.max(peak[r],Math.hypot(dx,dz));
    }
  }
  expect(peak[REGIONS.indexOf('head')]).toBeGreaterThan(0.08);
  expect(peak[REGIONS.indexOf('palmL')]).toBeLessThan(0.01);
  expect(peak[REGIONS.indexOf('palmR')]).toBeLessThan(0.01);
});

it('deflects the raised heels away from the blow while keeping the palms and crown steady', () => {
  const c = rowan('A');
  const start: Start = { body:'A',position:[0,0,0],facing:[1,0],speed:3.5 };
  const make = () => player(c,new Ground([]),action,start);
  const x = new Float32Array(c.surface.bind.length), y = x.slice();
  for (const dir of [-1,1]) {
    const a = make(), b = make();
    let push = 0, drift = 0;
    for (let i=0;i<47;i++) {
      const input: Input = { stick:[3.5,0],roll:i===21,hit:null };
      const p = a.tick(input).skin, q = b.tick(i===43 ? { ...input,hit:{ from:[0,dir] } } : input).skin;
      if (i<43) continue;
      c.surface.deform(p.matrices,x);
      c.surface.deform(q.matrices,y);
      for (let j=0;j<c.surface.region.length;j++) {
        const part = REGIONS[c.surface.region[j]];
        const dz = p.origin[2]+x[3*j+2]-q.origin[2]-y[3*j+2];
        if (part==='heelL' || part==='heelR') push = Math.max(push,dz*dir);
        if (part==='head' || part==='palmL' || part==='palmR') {
          const dy = p.origin[1]+x[3*j+1]-q.origin[1]-y[3*j+1];
          drift = Math.max(drift,Math.hypot(dy,dz));
        }
      }
    }
    expect(push).toBeGreaterThan(0.03);
    expect(drift).toBeLessThan(0.01);
  }
});

it('settles on the requested heading without alternating across it on later ticks', () => {
  const c = rowan('A');
  const g = new Ground([]);
  for (const turn of [0.01,-1.23,1.57,2.77,-3.14]) {
    const jog = player(c,g,action,{ body:'A',position:[0,0,0],facing:[0,1],speed:3.5 });
    const input: Input = { stick:[3.5*Math.sin(turn),3.5*Math.cos(turn)],roll:false,hit:null };
    let last = jog.tick(input).root;
    for (let i=1;i<45;i++) {
      const now = jog.tick(input).root;
      if (i>=30) {
        expect((now[0]-last[0])*60).toBeCloseTo(input.stick[0],8);
        expect((now[2]-last[2])*60).toBeCloseTo(input.stick[1],8);
      }
      last = now;
    }
  }
});

it('starts the next tuck with the head while the hands follow their existing swing', () => {
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const floor = new Ground([]);
    const make = () => player(character,floor,action,{ body,position:[0,0,0],facing:[1,0],speed:4.15 });
    const once = make(), twice = make();
    for (let i=0;i<=65;i++) {
      const input: Input = { stick:[i<21 ? 4.15 : -4.15,0],roll:i===21,hit:null };
      const a = once.tick(input).skin;
      const b = twice.tick(i===63 ? { ...input,roll:true } : input).skin;
      if (i!==65) continue;
      const p = new Float32Array(surface.bind.length), q = p.slice();
      surface.deform(a.matrices,p);
      surface.deform(b.matrices,q);
      let head = 0, hand = 0;
      for (let v=0;v<surface.region.length;v++) {
        const name = REGIONS[surface.region[v]];
        if (name!=='head' && !name.startsWith('fingers')) continue;
        const delta = Math.hypot(...a.origin.map((x,k) => x-b.origin[k]+p[3*v+k]-q[3*v+k]));
        if (name==='head') head = Math.max(head,delta);
        else hand = Math.max(hand,delta);
      }
      expect(head).toBeGreaterThan(0.035);
      expect(hand).toBeLessThan(0.025);
    }
  }
});

it('takes the load on the departing toe before a reversal from either stride', () => {
  const floor = new Ground([]);
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const points = new Float32Array(surface.bind.length);
    for (const press of [3,10,20,27]) {
      const me = player(character,floor,action,{ body,position:[0,0,0],facing:[1,0],speed:3.5 });
      let air = 0, longest = 0;
      for (let i=0;i<press+14;i++) {
        const { skin } = me.tick({ stick:[i<press ? 3.5 : -3.5,0],roll:i===press,hit:null });
        if (i<press) continue;
        surface.deform(skin.matrices,points);
        const { gap } = clearance(floor,skin.origin,points,surface.region);
        air = gap>0.03 ? air+1 : 0;
        longest = Math.max(longest,air);
        if (i===press+2) expect(gap).toBeLessThan(0.02);
      }
      expect(longest).toBeLessThanOrEqual(5);
    }
  }
});

it('keeps the settled boots still while the head and shoulders move with the breath', () => {
  const floor = new Ground([]);
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const points = new Float32Array(surface.bind.length);
    const initial = points.slice();
    const me = player(character,floor,action,{ body,position:[0,0,0],facing:[1,0],speed:0 });
    let head = 0, boot = 0, palm = 0;
    for (let i=0;i<=90;i++) {
      const { skin } = me.tick({ stick:[0,0],roll:false,hit:null });
      if (i%10) continue;
      surface.deform(skin.matrices,points);
      for (let v=0;v<surface.region.length;v++) {
        const o = 3*v;
        for (let k=0;k<3;k++) points[o+k] += skin.origin[k];
        if (!i) continue;
        const name = REGIONS[surface.region[v]];
        const d = Math.hypot(points[o]-initial[o],points[o+1]-initial[o+1],points[o+2]-initial[o+2]);
        if (name==='head') head = Math.max(head,d);
        else if (name.startsWith('toe') || name.startsWith('heel')) boot = Math.max(boot,d);
        else if (name.startsWith('palm')) palm = Math.max(palm,d);
      }
      if (!i) initial.set(points);
    }
    expect(boot).toBeLessThan(0.0001);
    expect(head).toBeGreaterThan(0.01);
    expect(palm).toBeGreaterThan(0.02);
  }
});

it('carries the rising knee through a reversal at the foot of a steep ramp', () => {
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const points = [0,1,2].map(() => new Float32Array(surface.bind.length));
    const speed = 4.49;
    const facing: [number,number] = [Math.cos(0.17),-Math.sin(0.17)];
    const me = player(character,ground,action,{ body,position:[-2.55,0,0],facing,speed });
    let worst = 0;
    for (let i=0;i<32;i++) {
      const v = i<23 ? speed : -speed;
      const { skin } = me.tick({ stick:[v*facing[0],v*facing[1]],roll:i===23,hit:null });
      if (i<21) continue;
      const a = points[(i+1)%3], b = points[(i+2)%3], d = points[i%3];
      surface.deform(skin.matrices,d);
      for (let j=0;j<d.length;j++) d[j] += skin.origin[j%3];
      if (i<23) continue;
      for (let j=0;j<d.length;j+=3) {
        const x = a[j]-2*b[j]+d[j], y = a[j+1]-2*b[j+1]+d[j+1], z = a[j+2]-2*b[j+2]+d[j+2];
        worst = Math.max(worst,x*x+y*y+z*z);
      }
    }
    expect(Math.sqrt(worst)).toBeLessThan(0.08);
  }
});
