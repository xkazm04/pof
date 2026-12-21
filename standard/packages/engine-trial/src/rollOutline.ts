import { jointPosition, worldJoints, type Pose } from '@pof-std/engine-motion';
import { DEG, rig } from './rollScore.ts';
import { follow } from './rollStage.ts';
import type { Garment, Ground, PointArray } from './rollSurface.ts';

/** Count horizontal and vertical scanlines touched by an anatomical
 * region at either *outside* edge of the side silhouette. Holes, inner
 * contours and the ponytail earn no head points. This geometry measure
 * supplements the actual mask sheet, which still needs a viewer. */
export function outlineAudit(g:Garment) {
  const {mesh} = g;
  const n = mesh.labels.length;
  const region = new Uint8Array(n);
  for (const {name,indices} of g.patches) {
    const id = name==='head'?1:name==='guard.r'?2:name==='cap.l'?3:0;
    for (const k of indices) region[k] = id;
  }
  const axes = [new Float64Array(n),new Float64Array(n)];
  const low = new Float64Array(1920), high = low.slice();
  const left = new Uint8Array(1920), right = left.slice();

  function scan(u:Float64Array,v:Float64Array) {
    low.fill(Infinity);
    high.fill(-Infinity);
    left.fill(0);
    right.fill(0);
    const edge = (a:number,b:number) => {
      if (u[a]>u[b]) { const c=a; a=b; b=c; }
      const start = Math.ceil(u[a]-.5), end = Math.ceil(u[b]-.5);
      if (start===end) return;
      const slope = (v[b]-v[a])/(u[b]-u[a]);
      for (let k=start;k<end;k++) {
        const d = v[a]+(k+.5-u[a])*slope;
        if (d<low[k]) { low[k]=d; left[k]=region[a]; }
        if (d>high[k]) { high[k]=d; right[k]=region[a]; }
      }
    };
    for (let j=0;j<mesh.indices.length;j+=3) {
      const a = mesh.indices[j], b = mesh.indices[j+1], c = mesh.indices[j+2];
      edge(a,b); edge(b,c); edge(c,a);
    }
    const total = [0,0,0,0];
    for (let k=0;k<left.length;k++) {
      total[left[k]]++;
      if (right[k]!==left[k]) total[right[k]]++;
    }
    return total;
  }

  const trace:{ tick:number; head:number; guard:number; cap:number; shoulderLeadMm:number;
    torsoLean:number; headHeight:number; stride:number; frameMarginPx:number }[] = [];
  return {
    add(t:number,pose:Pose,p:PointArray,gaps:Ground) {
      const {centre,elevation,span} = follow('side',t);
      const c = Math.cos(elevation*DEG), s = Math.sin(elevation*DEG);
      let margin = 1080;
      for (let i=0;i<n;i++) {
        const u = 960+(p[3*i+2]-centre[2])*1080/span;
        const v = 540-((p[3*i+1]-centre[1])*c+(p[3*i]-centre[0])*s)*1080/span;
        axes[0][i] = u; axes[1][i] = v;
        margin = Math.min(margin,u,1920-u,v,1080-v);
      }
      const a = scan(axes[0],axes[1]), b = scan(axes[1],axes[0]);
      const w = worldJoints(pose,rig);
      const chest = jointPosition(w,'chest'), pelvis = jointPosition(w,'pelvis');
      const torsoLean = Math.atan2(chest[2]-pelvis[2],chest[1]-pelvis[1])/DEG;
      const headHeight = jointPosition(w,'head')[1];
      const stride = Math.abs(jointPosition(w,'foot.r')[2]-jointPosition(w,'foot.l')[2]);
      trace.push({
        tick:t, head:Math.max(a[1],b[1]), guard:Math.max(a[2],b[2]), cap:Math.max(a[3],b[3]),
        shoulderLeadMm:(gaps.gap['cap.l']-gaps.gap['guard.r'])*1000,
        torsoLean, headHeight, stride, frameMarginPx:margin,
      });
    },
    read() {
      const transfer = trace.filter(r=>r.tick>=47 && r.tick<=55);
      const contact = transfer.filter(r=>r.tick<=48);
      const minHead = Math.min(...transfer.map(r=>r.head));
      const minGuard = Math.min(...contact.map(r=>r.guard));
      const lead = Math.min(...contact.map(r=>r.shoulderLeadMm));
      const minFrameMargin = Math.min(...trace.map(r=>r.frameMarginPx));
      const ready = trace.find(r=>r.tick>=60 && r.headHeight>1.35 && r.stride>.35 && Math.abs(r.torsoLean)<28);
      return {
        method:'Side view at 1080p. Count distinct scanlines with the part on the outer edge, taking the stronger of the two axes. Engineering proxies for visual review.',
        boundHeadMinLines:15, minHeadLines47to55:minHead,
        boundGuardMinLines:15, minRightGuardLines47to48:minGuard,
        boundShoulderLeadMm:100, minShoulderLeadMm:lead,
        readyTest:'After heel catch, head joint above 1.35 m, stride opening above 0.35 m and torso within 28 degrees of vertical.',
        readyByTick:75, readyTick:ready?.tick ?? -1, minFrameMargin,
        pass:transfer.length===9 && minHead>=15 && minGuard>=15 && lead>=100 &&
          !!ready && ready.tick<=75 && minFrameMargin>0,
        trace,
      };
    },
  };
}
