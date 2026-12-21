import { bronze, gold, shine } from './dyes.ts';
import { type Ink, type Pattern } from './dressMesh.ts';
import { add, scale, sides, TAU, type Side } from './dressRig.ts';
import { mm } from './face.ts';

function ear(pattern: Pattern, side: Side) {
  const sign = side==='l' ? 1 : -1;
  const point = (wide: number,height: number,h: number) =>
    mm(sign*(80+0.65*wide+0.76*h),height-14,6-0.76*wide+0.65*h);
  const concha: [number,number,number,Ink][] = [
    [0.09,0,0.3,[115,48,38]],[0.35,0,1.1,[147,69,55]],
    [0.5,-1,5.1,[217,123,86]],[0.58,-1,4.7,[180,79,63]],
    [0.71,0,2.1,[179,81,62]],[0.82,0,5.6,[220,132,90]],
    [0.93,0,6.1,[232,155,104]],[1,0,3.8,[203,110,79]],
    [1,0,-0.5,[188,90,68]],[0.82,0,-4,[172,79,57]],
    [0.12,0,-6,[165,75,55]],
  ];
  pattern.part('ear.'+side, () => {
    const n = 20;
    const start = pattern.grid(n,concha.length-1, (u,_v,_i,j) => {
      const [r,offset,depth,c] = concha[j];
      const s = sign*Math.sin(u*TAU), t = Math.cos(u*TAU);
      const y = r*(29*t+2*s);
      const x = r*(15.6*s*(1+0.28*t)+5*t)+offset;
      return { p:point(x,y,depth+1.6*(1-t)),w:'head',c };
    },{loop:true});
    const centre = pattern.vertex({ p:point(0,0,2),c:concha[0][3],w:'head' });
    const tail = start+(concha.length-1)*(n+1);
    const back = pattern.vertex({ p:point(0,0,-6),c:concha.at(-1)![3],w:'head' });
    for (let i=0; i<n; i++) pattern.indices.push(centre,start+i+1,start+i,back,tail+i,tail+i+1);
    pattern.oval(point(-1,-18,9),[0.0043,0.0046,0.0045],gold,'head',10,6);
    if (side==='r') {
      // Close the hoop in the same radial frame on both sides of the stud.
      const centre = point(-1,-28,7);
      pattern.grid(22,8,(u,v)=>{
        const a = u*TAU, b = v*TAU;
        const ring = scale([0.60*Math.sin(a),Math.cos(a),0.8*Math.sin(a)],.0105+.0019*Math.cos(b));
        const p = add(centre,add(ring,scale([.8,0,-.6],.0019*Math.sin(b))));
        return {p,w:'head',c:Math.sin(a)>0 ? gold : bronze};
      },{loop:true});
      pattern.oval(add(centre,[0,-.0105,0]),[0.0032,0.0032,0.0032],shine,'head',8,5);
    }
  });
}

export function ears(pattern: Pattern) {
  for (const side of sides) ear(pattern,side);
}
