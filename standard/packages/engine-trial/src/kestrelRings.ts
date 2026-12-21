/**
 * Profile dimensions and pressure model from the Kestrel hand-off v1,
 * author/kestrel/flexure.py. Evaluate in Poof's sagittal plane, +Z
 * forward, +Y up, +X left. Angles in radians. Profiles in millimetres.
 */
const knee = [
  [316,107,89], [243,102,83], [188,94,83], [136,89,79], [93,82,76], [58,79,73],
  [30,77,69], [14,76,65], [0,75,63], [-14,74,62], [-30,71,61], [-59,66,65],
  [-96,65,74], [-137,65,82], [-188,64,85], [-242,59,80], [-304,54,67],
];
const elbow = [
  [107,57,62], [68,53,58], [43,51,54], [21,51,49], [10,51,45], [0,50,43],
  [-10,49,44], [-22,49,47], [-45,51,53], [-73,52,54], [-109,49,48],
];
const deg = Math.PI/180;

// Share the full and half angle terms across every ring on a hinge.
export function bend(angle: number) {
  return {
    angle, sin:Math.sin(angle/2), cos:Math.cos(angle/2),
    c:Math.cos(angle), s:Math.sin(angle),
  };
}
type Bend = ReturnType<typeof bend>;

function joint(arm: boolean) {
  return (arm ? elbow : knee).map(([mm,front,back],i)=>{
    const d = mm/1000, outer = front/1000, inner = back/1000;
    const r = arm ? 0.043 : 0.063, sign = arm ? -1 : 1;
    const k = Math.abs(d)/r;
    const t = Math.max(0,1-k/1.76)**1.53;
    const rise = r*Math.max(0,1-k/3.6)**1.45;
    const seam = 0.006*Math.min(1,k);

    function geometry({ angle,sin,cos,c,s }: Bend) {
      const q = angle/2*t;
      const l = Math.abs(d)*(1-0.29*sin*sin*t);
      const cq = Math.cos(q), sq = Math.sin(q);
      let zo = outer*cq+l*sq;
      let yo = -outer*sq+l*cq;
      let yi = Math.abs(d)+rise*sin;
      const limit = yi*cos/Math.max(0.001,sin)-seam;
      let zi = -Math.min(inner*(1-(1-cos)*t),limit);
      if (d===0) {
        zi = -inner*cos;
        yi = inner*sin;
      } else if (d<0) {
        [zo,yo] = [zo*c-yo*s,-zo*s-yo*c];
        [zi,yi] = [zi*c-yi*s,-zi*s-yi*c];
        if (!arm && d< -0.206) {
          const squeeze = (d> -0.28 ? 0.021 : 0.022)*Math.max(0,Math.min(1,(angle/deg-133)/13))**1.39;
          zi += squeeze*c;
          yi -= squeeze*s;
        }
      }
      // The line from the inner seam to the outer gives the ring's
      // forward axis directly. Scale by its width relative to the neutral pose.
      const dz = zo-zi, dy = yi-yo, width = Math.sqrt(dz*dz+dy*dy);
      return {
        z:sign*(zo+zi)/2, y:(yo+yi)/2, c:dz/width, s:sign*dy/width,
        scale:width,
      };
    }

    const neutral = geometry(bend((arm ? 13 : 4)*deg)).scale;
    const name = (arm ? 'Elbow.' : 'Knee.')+String(arm ? i+1 : i).padStart(2,'0');
    function profile(b: Bend, tall: boolean) {
      const p = geometry(b);
      p.scale /= neutral;
      if (tall) {
        // Apply the 12% longitudinal stretch in the parent's frame.
        // The half below the knee is parented to the rotating shin.
        const c = d<0 ? b.c : 1, s = d<0 ? b.s : 0;
        const extra = arm ? 0 : 0.02*(c*p.y+s*p.z);
        p.z = 1.1*p.z+extra*s;
        p.y = 1.1*p.y+extra*c;
      }
      return p;
    }
    return { name,profile };
  });
}
export const kneeRings = joint(false);
export const elbowRings = joint(true);
