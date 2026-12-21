import { jointPosition, jointRotation, quatConjugate, quatRotate, quatMultiply, type Vec3 } from '@pof-std/engine-motion';
import { buildBody } from './body.ts';
import { refine } from './refine.ts';
import { hingeSkin } from './bendSkin.ts';
import { blend, type Pattern, type Skin } from './dressMesh.ts';
import { add, mix, ramp, scale, slot, TAU, type Side, type DressRig } from './dressRig.ts';
import type { BodyMeasurements } from './measurements.ts';
import { LABELS } from './topology.ts';

function knee(pattern: Pattern, side: Side) {
  return hingeSkin(pattern.rig, `thigh.${side}`, `shin.${side}`, 0.098, [0,0.07,0.16,0.25,0.36], 0.09, 0.010);
}
export type LegSkin = Record<Side, ReturnType<typeof knee>>;

export const cuffSize = 32;

/** The tilted inner hem of the boot. Both cuts use its exact positions
 * and evaluate the same shin support at each point. */
export function bootEdge(rig: DressRig, s: Side, i: number): Vec3 {
  const x = rig.at(`foot.${s}`)[0];
  const a = TAU*((i%cuffSize)/cuffSize-0.5);
  return [x+0.057*Math.sin(a),0.349+0.016*Math.cos(a)+0.003*Math.sin(2*a),-0.017+0.060*Math.cos(a)];
}

/** Use the body's joined crotch, seat and knee panels as the fitted trouser surface.
 * Stitch the trousers to the turned boot rims and the linen waist wrap. */
export function trousers(pattern: Pattern, measurements: BodyMeasurements, cut = 1.06): LegSkin {
  const mesh = buildBody(measurements, pattern.rig.rig);
  const legs = { l: knee(pattern, 'l'), r: knee(pattern, 'r') };
  const seats = {
    l: pattern.rig.bend('seat.l','pelvis','thigh.l',0.42),
    r: pattern.rig.bend('seat.r','pelvis','thigh.r',0.42),
  };
  const hip = (s: Side) => pattern.rig.hinge('rise.'+s,'pelvis',`thigh.${s}`,1,0.075,0.075);
  const rise = { l: hip('l'), r: hip('r') };
  // A high knee can turn in across the seam when the other foot is
  // still trailing. Give the panel room to turn past the pelvis. Both
  // thighs use the ordinary swing when raised together.
  const brace = (s: Side) => pattern.rig.helper('gusset.'+s,w=>{
    const sign = s==='l' ? 1 : -1;
    const h = jointPosition(w,`thigh.${s}`), q = jointRotation(w,`thigh.${s}`);
    const parent = jointRotation(w,'pelvis');
    const relative = quatConjugate(parent);
    const knee = quatRotate(quatMultiply(relative,q),[0,-1,0]);
    const other = jointRotation(w,s==='l' ? 'thigh.r' : 'thigh.l');
    const opposite = quatRotate(quatMultiply(relative,other),[0,-1,0]);
    const closed = ramp(.31,.67,knee[1])*ramp(.052,-.060,knee[0]*sign);
    const load = closed*ramp(.15,.80,knee[1]-opposite[1]);
    const offset = scale([sign*.020,-.025,.020],load);
    return {p:add(h,quatRotate(parent,offset)),q};
  });
  const braces = [brace('r'),brace('l')];
  const kneeAt = pattern.rig.at('shin.l');
  const map = new Map<number, number>();
  const point = (index: number): Vec3 => [mesh.positions[3*index],mesh.positions[3*index+1],mesh.positions[3*index+2]];
  const sew = (index: number) => {
    const found = map.get(index);
    if (found !== undefined) return found;
    const pos = point(index), [x,y,z] = pos, s = x > 0 ? 'l' : 'r';
    const normal: Vec3 = [mesh.normals[3*index],mesh.normals[3*index+1],mesh.normals[3*index+2]];
    const d = y-kneeAt[1];
    const a = Math.atan2(Math.abs(x)-kneeAt[0],z);
    const puff = ramp(0.325,0.398,y) * ramp(0.478,0.385,y);
    const fold = Math.cos(72*y+1.6*Math.sin(a)-Math.cos(3*a));
    const ease = 0.004 + puff*0.012 + fold*0.0025*ramp(0.22,0.03,Math.abs(d));
    const p = add(pos,scale(normal,ease));
    // Give the first fold above the cuff room as it rises over the shin.
    if (y>0.35 && y<0.42) p[1] += 0.010*ramp(-0.02,0.036,z)*ramp(0.42,0.37,y);
    const base: [number,number][] = [];
    for (let k = index*4; k < index*4+4; k++) if (mesh.weights[k]) base.push([mesh.joints[k],mesh.weights[k]]);
    // A small gusset keeps its own thigh when one hip flexes against a
    // straight leg. Leave the centreline shared and the seat continuous.
    const other = slot(s==='l' ? 'thigh.r' : 'thigh.l');
    const share = ramp(0,0.017+ramp(0,0.03,z)*0.011,Math.abs(x))*ramp(0.919,0.844,y)*0.56;
    for (const pair of base) if (pair[0]===other) {
      base.push([slot(`thigh.${s}`),share*pair[1]]);
      pair[1] *= 1-share;
    }
    let w: Skin = blend(legs[s](d,-p[2]),base.map(([j,v]) => [j,v/255]),ramp(0.21+0.010*ramp(0,-0.08,z),0.32,d));
    const side = ramp(0.005,0.047,Math.abs(x));
    w = blend(w,seats[s],0.64*side*ramp(0.022,-0.090,z)*ramp(0.708,0.828,y)*ramp(0.958,0.858,y));
    w = blend(w,rise[s],0.27*side*ramp(-0.02,0.08,z)*ramp(0.746,0.86,y)*ramp(1.002,0.884,y));

    const wear = 0.13 + ramp(-0.2,1,normal[2])*0.49 + 0.17 * fold * ramp(0.25,0,Math.abs(d));
    const ink = mix([49,38,53],[97,89,101],wear);
    const c = scale(ink, 0.85 + 0.15*ramp(0.01,0.09,Math.abs(x)));
    const id = pattern.vertex({ p,c,w,uv: [a/TAU+0.5,y] });
    map.set(index,id);
    return id;
  };
  pattern.part('trousers', () => {
    const start = pattern.indices.length, first = pattern.vertices.length;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const corners = mesh.indices.subarray(i,i+3);
      if (corners.every(v => /^(pelvis|abdomen|thigh|knee|shin)/.test(LABELS[mesh.labels[v]]) &&
        point(v)[1] > 0.32 && point(v)[1] < cut)) {
        for (const v of corners) pattern.indices.push(sew(v));
      }
    }
    for (const s of ['l','r'] as const) {
      const centre = pattern.rig.at(`foot.${s}`)[0];
      const edge = pattern.vertices.slice(first).filter(({p})=>p[1]<0.351 && p[0]*centre>0);
      if (edge.length!==cuffSize) throw new RangeError('Unexpected trouser cuff');
      // Keep the vertex nearest the rear midline at the start of the row.
      const order = (p: Vec3) => (Math.atan2(p[0]-centre,p[2]+0.017)/TAU+1.5+0.5/cuffSize)%1;
      edge.sort((a,b)=>order(a.p)-order(b.p));
      edge.forEach((v,i)=>{
        v.p = bootEdge(pattern.rig,s,i);
        v.uv = [i/cuffSize,v.p[1]];
        v.c = scale(v.c,0.70);
      });
    }
    // The rear at full hip flexion and both knees need a finer contour.
    // Keep the original lattice through the shared inner-thigh gusset.
    refine(pattern,start,([x,y,z])=>y>0.72 && z>-0.064 && (Math.abs(x)<.049 || y>.79 || z<.015));
    // Re-evaluate the analytic hinges at each new elevation. Averaging
    // supports from opposite sides of the crease would compete for slots.
    for (let i=first; i<pattern.vertices.length; i++) {
      const v = pattern.vertices[i], [x,y,z] = v.p, s = x>0 ? 'l' : 'r';
      const d = y-kneeAt[1];
      // Pool the cloth just above the boot. The two angled creases
      // taper away before the hinge and leave the shared rim intact.
      if (y>.366 && y<.458) {
        const u = Math.abs(x)-kneeAt[0];
        const a = Math.atan2(u,z+.010);
        const fold = Math.cos(124*(y-.395)+1.35*Math.cos(a)+1.68*Math.sin(2*a));
        const pool = ramp(.366,.391,y)*ramp(.458,.418,y);
        const puff = pool*(.0034+.0043*fold)*(.28+.72*ramp(-.046,.012,z));
        v.p = [x+Math.sign(x)*Math.sin(a)*puff,y,z+Math.cos(a)*puff];
        v.c = scale(v.c,1+pool*(.095*fold-.045));
      }
      // Raise the reinforced front over the patella. A softer ridge
      // follows the shin down into the gathers at the top of the boot.
      if (y>.368 && Math.abs(d)<.145 && z>-.01) {
        const u = Math.abs(x)-kneeAt[0];
        const side = ramp(.024,.058,z);
        const rise = ramp(.116,.018,Math.abs(d-.009));
        const bone = ramp(.066,.012,Math.abs(u-.005));
        const tendon = ramp(-.132,-.092,d)*ramp(.02,-.037,d);
        const plate = (.002+.003*bone)*rise+.009*bone*tendon;
        const pad = .0026*rise*ramp(.027,.056,z);
        v.p = [x+Math.sign(x)*pad*u/.055,v.p[1],v.p[2]+plate*side];
        v.c = scale(v.c,1+.092*rise*side-.09*tendon*side);
      }
      if (Math.abs(d)<0.216) v.w = legs[s](d,-z);
      // Round the transition where the swinging thigh leaves the pelvis.
      if (y>.64 && y<.766) {
        const front = ramp(.005,.058,z)*ramp(.028,.074,Math.abs(x));
        const weight = ramp(.64,.712,y)*ramp(.766,.709,y);
        v.w = blend(v.w,rise[s],.125*weight*front);
      }
      // Fade the gusset down each leg, keeping the kneecap's support.
      if (y>.723 && typeof v.w==='object') {
        const f = ramp(.723,.821,y);
        v.w = v.w.flatMap(([bone,b]):[number,number][]=>{
          const j = typeof bone==='number' ? bone : slot(bone);
          const k = j===slot('thigh.r') ? braces[0] : j===slot('thigh.l') ? braces[1] : j;
          return k===j ? [[j,b]] : [[j,b*(1-f)],[k,b*f]];
        });
      }
    }
  });
  return legs;
}
