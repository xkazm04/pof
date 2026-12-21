/** Measure support directly on the decoded skin. All distances in the
 * public result are in millimetres. Times are in 60 Hz ticks. */
import { dressedContacts, plants, type Contact } from './rollFit.ts';
import { LAST } from './rollScore.ts';
import { type Garment, type Ground, type PointArray, xyz } from './rollSurface.ts';

const mm = (v:number) => v*1000;

interface Sample {
  t:number;
  x:number;
  z:number;
}

/** A sole rolls from heel to toe, so locking the ankle would count the
 * foot rocker as slip. Compare every pair of horizontal positions of
 * each sole vertex over each uninterrupted near-ground interval. */
export function grip(patch: Uint32Array, threshold = 0.010) {
  const traces = new Map<number,Sample[]>();
  let furthest = { distanceMm:0, vertex:-1, from:0, to:0 };
  let mostTogether = 0, events = 0;
  let longest = 0;
  return {
    add(t:number,p:PointArray) {
      for (const i of patch) {
        if (p[3*i+1]>threshold) {
          traces.delete(i);
          continue;
        }
        let trace = traces.get(i);
        if (!trace) {
          trace = [];
          traces.set(i,trace);
          events++;
        }
        const x = p[3*i], z = p[3*i+2];
        for (const s of trace) {
          const d = mm(Math.hypot(x-s.x,z-s.z));
          if (d>furthest.distanceMm) furthest = { distanceMm:d,vertex:i,from:s.t,to:t };
        }
        trace.push({ t,x,z });
        longest = Math.max(longest,t-trace[0].t);
      }
      mostTogether = Math.max(mostTogether,traces.size);
    },
    read() {
      return { ...furthest, events, peakVertices:mostTogether,longestHoldTicks:longest };
    },
  };
}

interface Point {
  tick:number;
  gapMm:number;
  vertex:number;
}

function record(segment:Contact) {
  const {part,from,to} = segment;
  const samples:Point[] = [];
  return {
    add(t:number,g:Ground) {
      if (t>=from && t<=to) samples.push({ tick:t,gapMm:mm(g.gap[part]),vertex:g.lowest[part] });
    },
    read() {
      const lowest = samples.reduce((a,b)=>a.gapMm<b.gapMm ? a : b);
      const highest = samples.reduce((a,b)=>a.gapMm>b.gapMm ? a : b);
      return {part,from,to,measurements:samples.length,lowest,highest,
        pass:lowest.gapMm>=-10 && highest.gapMm<=20};
    },
  };
}

/** Contact windows check declared holds. Independently test the
 * converse against the moving surface, including every hand-off.
 * The height spline's acceleration is linear between adjacent knots. */
export function loadAudit(loads:readonly number[]) {
  const support = new Set(dressedContacts.map(c=>c.part));
  support.add('fingers.l');
  support.add('fingers.r');
  let loaded = 0, unsupported = 0, peak = -Infinity, tick = 0;
  let part = '', peakLoadWithoutSupport = 0;
  return {
    add(t:number,gap:Record<string,number>) {
      const i = Math.min(loads.length-2,Math.floor(t)), b = t-i;
      const load = (1-b)*loads[i]+b*loads[i+1];
      if (load<=1e-8) return;
      loaded++;
      let distance = Infinity, here = '';
      for (const name of support) {
        if (gap[name]<distance) {
          distance = gap[name];
          here = name;
        }
      }
      if (distance>peak) {
        peak = distance;
        tick = t;
        part = here;
      }
      if (distance>0.010) {
        unsupported++;
        peakLoadWithoutSupport = Math.max(peakLoadWithoutSupport,load);
      }
    },
    read() {
      return {
        boundMaxGapMm:10,maxGapMm:mm(peak),tick,part,loaded,unsupported,peakLoadWithoutSupport,
        pass:loaded>0 && unsupported===0,
        method:'Whenever apparent load exceeds 1e-8 body weights, find the nearest legal support patch, regardless of declared timing. Additional 10 mm check at the ground sampling rate.',
      };
    },
  };
}

// A catch starts at first approach within a centimetre of the plane.
// Scan the full action to find separate landings of the same foot.
interface Interval { from:number; to:number }
export function supportAudit(g:Garment) {
  const sequence = dressedContacts.map(record);
  const landings = plants.filter(p=>p.end>=0 && p.start<=LAST).map(p=>{
    const from = Math.max(p.start,0), to = Math.min(p.end,LAST);
    const part = 'foot.'+p.side;
    const tracker = grip(g.patches.find(r=>r.name===part)!.indices);
    return {tracker,from,to,part,contact:record({part,from,to})};
  });
  const grips = dressedContacts.filter(c=>c.part.startsWith('palm')).map(c=>({
    ...c, tracker:grip(g.patches.find(r=>r.name===c.part)!.indices),
  }));
  // Track each patch across the *whole* clip as well. A boot can
  // graze the floor before a declared catch or drag on release.
  const continuous = g.patches.filter(p=>/^(foot|palm|fingers)\./.test(p.name))
    .map(p=>({part:p.name,tracker:grip(p.indices)}));
  const rolling = g.patches.filter(p=>/^(guard\.r|blade\.r|back\.|seat\.l)/.test(p.name))
    .map(p=>({part:p.name,tracker:grip(p.indices)}));
  const regions = Object.fromEntries(g.patches.map(r=>[r.name,{
    minMm:Infinity, tick:-1, vertex:-1, intervals:[] as Interval[], near:false,
  }]));
  let throatMm = Infinity, scarfMm = Infinity;
  const throat = g.mesh.groups.findIndex(h=>h.name==='neck');
  const collar = g.patches.find(r=>r.name==='neck')!;
  return {
    add(t:number,h:Ground,pos:PointArray) {
      for (const c of sequence) c.add(t,h);
      for (const c of landings) {
        c.contact.add(t,h);
        if (t>=c.from && t<=c.to) c.tracker.add(t,pos);
      }
      for (const c of grips) if (t>=c.from && t<=c.to) c.tracker.add(t,pos);
      for (const c of continuous) c.tracker.add(t,pos);
      for (const c of rolling) c.tracker.add(t,pos);
      for (const [k,d] of Object.entries(h.gap)) {
        const r = regions[k];
        if (mm(d)<r.minMm) {
          r.minMm = mm(d);
          r.tick = t;
          r.vertex = h.lowest[k];
        }
        if (d<=.010) {
          if (!r.near) r.intervals.push({from:t,to:t});
          r.intervals[r.intervals.length-1].to = t;
        }
        r.near = d<=.010;
      }
      for (const v of collar.indices) {
        const d = mm(pos[3*v+1]);
        if (g.mesh.labels[v]===throat) throatMm = Math.min(throatMm,d);
        else scarfMm = Math.min(scarfMm,d);
      }
    },
    read() {
      const expected = new Set(dressedContacts.map(c=>c.part));
      expected.add('fingers.l');
      expected.add('fingers.r');
      const byRegion = Object.entries(regions).map(([name,{ minMm,tick,vertex,intervals }])=>
        ({name,minMm,tick,vertex,intervals}));
      const forbidden = byRegion.filter(r=>!expected.has(r.name));
      const minClearance = Math.min(...forbidden.map(r=>r.minMm));
      const deepest = Math.min(...byRegion.map(r=>r.minMm));
      const fingers = Math.min(regions['fingers.l'].minMm,regions['fingers.r'].minMm);
      const measured = sequence.map(track=>{
        const c = track.read();
        const interval = regions[c.part].intervals.find(k=>k.to>=c.from && k.from<=c.to);
        // Bind-space location tells which side of the back carries the load
        // even while the whole trunk is rotating in world space.
        const bindMm = xyz(g.mesh.positions,c.lowest.vertex).map(mm);
        return {...c, firstWithin10mm:interval?.from ?? -1, bindMm};
      });
      const order = measured.every((c,i,a)=>c.firstWithin10mm>=0 &&
        (i===0 || c.firstWithin10mm>a[i-1].firstWithin10mm));
      const back = measured.filter(c=>/^(blade|back|seat)/.test(c.part));
      const diagonal = back[0].bindMm[0]<0 && back[back.length-1].bindMm[0]>0 &&
        back.every((c,i,a)=>i===0 || c.bindMm[1]<a[i-1].bindMm[1]);
      const full = continuous.map(c=>({part:c.part,...c.tracker.read()}));
      const longest = Math.max(...full.map(c=>c.distanceMm));
      const cloth = rolling.map(c=>({part:c.part,...c.tracker.read()}));
      const skid = Math.max(...cloth.map(c=>c.distanceMm));
      const shoes = landings.map(p=>({...p.contact.read(),slip:p.tracker.read()}));
      const maxSlip = Math.max(...shoes.map(s=>s.slip.distanceMm));
      const maxGap = Math.max(...[...measured,...shoes].map(c=>c.highest.gapMm));
      const slip = shoes.every(s=>s.slip.longestHoldTicks>0 && s.slip.distanceMm<=20);
      return {
        contactOrder: {
          bound:'Each patch reaches 10 mm in order, from the right foot via both palms and right shoulder to the left seat, then feet',
          measured, pass:order,
        },
        diagonal: {
          bound:'Right to left across the back, descending in bind space',
          bindMm:back.map(c=>c.bindMm), pass:diagonal,
        },
        clearance: {
          boundMinExclusiveMm:0, minMm:minClearance, measured:forbidden, throatMm, scarfMm,
          pass:minClearance>0,
        },
        ground: {
          boundMinMm:-10, minMm:deepest, boundMaxDuringContactMm:20, maxDuringContactMm:maxGap,
          pass:deepest>=-10 && maxGap<=20,
        },
        fingers: {boundMinMm:0, minMm:fingers, pass:fingers>=0},
        plantedFeet: {
          boundMaxMm:20, maxMm:maxSlip, pass:slip, measured:shoes,
          method:'Maximum horizontal chord per decoded sole vertex while continuously within 10 mm during the plant. Includes heel strike and toe roll.',
        },
        nearGroundSlip: {
          boundMaxMm:20, maxMm:longest, measured:full,
          pass:longest<=20 && full.every(c=>c.longestHoldTicks>0),
          method:'Additional check over the full clip. Track horizontal chords on both boots, palms and fingers during every continuous interval within 10 mm of the floor, including approach and release.',
        },
        rollingSlip: {
          boundMaxMm:20, maxMm:skid, measured:cloth,
          pass:skid<=20 && cloth.every(c=>c.longestHoldTicks>0),
          method:'Additional local target. Limit each material point on the guard, blade, back and seat to 20 mm of travel per uninterrupted interval within 10 mm of the floor. The contact patch itself moves.',
        },
        palms: grips.map(({tracker,...c})=>({...c,slip:tracker.read()})),
        patches:byRegion,
      };
    },
  };
}
