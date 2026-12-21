// Prototype colours in sRGB. Used to generate the unpainted guide.
const washes: [number,number,number][] = [
  [167,87,51], [124,61,44], [85,42,38],
  [38,139,133], [61,53,75], [190,58,32],
  [136,59,39], [223,153,59], [212,137,94],
];

export function paintGuide(side = 1152) {
  const rgba = new Uint8Array(side*side*4);
  for (let y=0; y<side; y++) for (let x=0; x<side; x++) {
    const row = Math.floor(y*3/side), col = Math.floor(x*3/side);
    const tile = row*3+col, wash = washes[tile];
    const u = x*3/side-col, v = y*3/side-row;
    let gain = 1;
    const seam = (d: number) => Math.abs(d)<0.004;
    if (tile===0) {
      // The centre of the vest opens at the chest. Let two seams follow the ribs.
      const dart = Math.abs(u-0.5)-0.165-0.028*Math.cos(v*5.2);
      if (seam(dart)) gain = 0.63;
      if (seam(dart-0.014)) gain = 1.24;
    }
    if (tile===2 || tile===3 || tile===5) {
      const centre = tile===3 ? 0.797 : tile===5 ? 0.26 : 0.84;
      const d = Math.abs(v-centre);
      if (seam(d-0.039)) gain = 1.4;
      if (seam(d-0.052)) gain = 0.65;
      const tooth = Math.abs((u*15)%1-0.5);
      if (d<0.03 && Math.abs(0.026-0.112*tooth+v-centre)<0.005) gain = 1.23;
    }
    if (tile===6) gain = 1+0.12*Math.sin(16*Math.PI*u+Math.sin((u+v)*5));
    const i = (y*side+x)*4;
    for (let k=0;k<3;k++) rgba[i+k] = Math.min(255,Math.round(wash[k]*gain));
    rgba[i+3] = 255;
  }
  return {width:side,height:side,rgba};
}
