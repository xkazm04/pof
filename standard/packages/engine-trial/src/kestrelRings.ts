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

function geometry(row: number[], a: number, arm: boolean) {
  const d = row[0]/1000, outer = row[1]/1000, inner = row[2]/1000;
  const r = arm ? 0.043 : 0.063;
  const k = Math.abs(d)/r, half = a/2;
  const sin = Math.sin(half), cos = Math.cos(half);
  const t = Math.max(0,1-k/1.76)**1.53;
  const q = half*t;
  const l = Math.abs(d)*(1-0.29*sin*sin*t);
  let zo = outer*Math.cos(q)+l*Math.sin(q);
  let yo = -outer*Math.sin(q)+l*Math.cos(q);
  let yi = Math.abs(d)+r*sin*Math.max(0,1-k/3.6)**1.45;
  const limit = yi*cos/Math.max(0.001,sin)-0.006*Math.min(1,k);
  let zi = -Math.min(inner*(1-(1-cos)*t),limit);
  if (d===0) {
    zi = -inner*cos;
    yi = inner*sin;
  } else if (d<0) {
    const c = Math.cos(a), s = Math.sin(a);
    [zo,yo] = [zo*c-yo*s,-zo*s-yo*c];
    [zi,yi] = [zi*c-yi*s,-zi*s-yi*c];
    if (!arm && d< -0.206) {
      const squeeze = (d> -0.28 ? 0.021 : 0.022)*Math.max(0,Math.min(1,(a/deg-133)/13))**1.39;
      zi += squeeze*c;
      yi -= squeeze*s;
    }
  }
  const sign = arm ? -1 : 1;
  return {
    z:sign*(zo+zi)/2, y:(yo+yi)/2, rotation:sign*Math.atan2(yi-yo,zo-zi),
    radius:Math.hypot(zo-zi,yo-yi)/2,
  };
}

function joint(arm: boolean) {
  return (arm ? elbow : knee).map((row,i)=>{
    const neutral = geometry(row,(arm ? 13 : 4)*deg,arm).radius;
    const name = (arm ? 'Elbow.' : 'Knee.')+String(arm ? i+1 : i).padStart(2,'0');
    function profile(angle: number, tall: boolean) {
      const { z,y,rotation,radius } = geometry(row,angle,arm);
      const scale = radius/neutral;
      if (!tall) return { z,y,rotation,scale };
      if (arm) return { z:1.1*z,y:1.1*y,rotation,scale };
      // Apply the 12% longitudinal stretch in the parent's frame.
      // The half below the knee is parented to the rotating shin.
      const a = row[0]<0 ? angle : 0;
      const c = Math.cos(a), s = Math.sin(a);
      const extra = 0.02*(c*y+s*z);
      return { z:1.1*z+extra*s,y:1.1*y+extra*c,rotation,scale };
    }
    return { name,profile };
  });
}
export const kneeRings = joint(false);
export const elbowRings = joint(true);
