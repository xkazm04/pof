/* Paper stage: a small WebGL2 renderer written for this page.
   It knows six things: the printed grounds, the folding crate, standing paper cut-outs, boards that flip, cables, and halftone shadows.
   Lifted from the Crate prototype's engine.js; behaviour unchanged. The only edits: types, the four house colours read from
   @m/tokens instead of literals, and dispose() so the page can release the context on unmount. */
import { COLORS, rgba01 } from '@m/tokens';
import { GL_ATTRS } from './deviceSplit';
import type { Bg, Cable, Fold, Frame, Mat, Sprite } from './types';

/* ---------- matrices, column major ---------- */
export const M = {
  id: (): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a: Mat, b: Mat): Mat {
    const o: Mat = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  t: (x: number, y: number, z: number): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  s: (x: number, y: number, z: number): Mat => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rx(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  ry(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rz(a: number): Mat { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  persp(fov: number, asp: number, n: number, f: number, sx: number, sy: number): Mat {
    const k = 1 / Math.tan(fov / 2);
    return [k / asp, 0, 0, 0, 0, k, 0, 0, -sx, -sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
  },
  look(e: number[], t: number[], roll: number): Mat {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = zz;
    const xy = 0;
    let xz = -zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const v = [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
    return roll ? M.mul(M.rz(roll), v) : v;
  },
  inv(m: Mat): Mat {
    const [a, b, c, d, e, f, g, h, i, j, k, l, n, o, p, q] = m;
    const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g,
      G = i * o - j * n, H = i * p - k * n, I = i * q - l * n, J = j * p - k * o, K = j * q - l * o, L = k * q - l * p;
    const t = 1 / (A * L - B * K + C * J + D * I - E * H + F * G);
    return [(f * L - g * K + h * J) * t, (c * K - b * L - d * J) * t, (o * F - p * E + q * D) * t, (k * E - j * F - l * D) * t,
      (g * I - e * L - h * H) * t, (a * L - c * I + d * H) * t, (p * C - n * F - q * B) * t, (i * F - k * C + l * B) * t,
      (e * K - f * I + h * G) * t, (b * I - a * K - d * G) * t, (n * E - o * C + q * A) * t, (j * C - i * E - l * A) * t,
      (f * H - e * J - g * G) * t, (a * J - b * H + c * G) * t, (o * B - n * D - p * A) * t, (i * D - j * B + k * A) * t];
  },
  pt(m: Mat, x: number, y: number, z: number): number[] {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w];
  },
};

/* ---------- crate geometry, in world units ---------- */
export const W = 2, D = 1.6, H = 1.2, TH = 0.045;
export const NET = { w: 2 * W + 2 * H, d: D + 2 * H }; // 6.4 x 4.0: the crate, laid flat

export type PanelId = 'cast' | 'ship' | 'lore' | 'art' | 'sound' | 'vision' | 'systems';
type Out = 'lid' | 'front' | 'back' | 'left' | 'right' | 'lidL' | 'lidR';
export interface Panel { readonly id: PanelId; readonly r: readonly [number, number, number, number]; readonly out: Out }
/* Every panel is authored where it lies when the crate is open, so one drawing covers all seven. */
export const PANELS: readonly Panel[] = [
  { id: 'cast', r: [-W / 2, -D / 2, W / 2, D / 2], out: 'lid' },
  { id: 'ship', r: [-W / 2, D / 2, W / 2, D / 2 + H], out: 'front' },
  { id: 'lore', r: [-W / 2, -D / 2 - H, W / 2, -D / 2], out: 'back' },
  { id: 'art', r: [-W / 2 - H, -D / 2, -W / 2, D / 2], out: 'left' },
  { id: 'sound', r: [W / 2, -D / 2, W / 2 + H, D / 2], out: 'right' },
  { id: 'vision', r: [-W / 2 - H - W / 2, -D / 2, -W / 2 - H, D / 2], out: 'lidL' },
  { id: 'systems', r: [W / 2 + H, -D / 2, W / 2 + H + W / 2, D / 2], out: 'lidR' },
];

/** A house colour as a GLSL vec3 literal (sRGB 0..1), from @m/tokens. */
const vec3 = (hex: string) => `vec3(${rgba01(hex).slice(0, 3).map((v) => v.toFixed(4)).join(',')})`;
/** A house colour as an RGB triple for uniforms and sprite tints. */
export const rgb = (hex: string): number[] => rgba01(hex).slice(0, 3);

const HALF = `
  float dotField(vec2 p,float cell){p=mat2(.7071,-.7071,.7071,.7071)*p/cell;vec2 q=fract(p)-.5;return length(q)*1.4142;}
  float ht(float cov,vec2 p,float cell){float d=dotField(p,cell);float r=sqrt(clamp(cov,0.,1.))*1.07;float aa=1.1/cell;return cov<=.002?0.:smoothstep(r+aa,r-aa,d);}
  float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  const vec3 PAPER=${vec3(COLORS.paper)},INK=${vec3(COLORS.ink)},RED=${vec3(COLORS.red)},YEL=${vec3(COLORS.yellow)};`;

const SH: Record<string, [string, string]> = {
  bg: [`#version 300 es
    in vec2 aP;void main(){gl_Position=vec4(aP,0.,1.);}`,
  `#version 300 es
    precision highp float;uniform mat4 uIVP;uniform vec3 uEye,uO;uniform vec2 uRes,uC;uniform float uPx,uT,uA,uB,uW,uBurst,uGrid,uRay,uLite;out vec4 o;${HALF}
    float gridLine(vec2 p,float s,float w){vec2 q=p/s;vec2 f=abs(fract(q-.5)-.5)/fwidth(q);return 1.-smoothstep(w-.5,w+.7,min(f.x,f.y));}
    float ring(vec2 p,float r,float w){float d=abs(length(p)-r)/fwidth(length(p));return 1.-smoothstep(w-.5,w+.7,d);}
    vec2 px,n;bool gnd;vec3 g;float gd,r,a,up;
    /* 0: signal red, speed lines, an impact flash behind the crate */
    vec3 red(float burst,float arena){vec3 z=RED;float N=150.;float id=floor((a/6.2831853+.5)*N);float h=hash(vec2(id,3.));float ph=fract((a/6.2831853+.5)*N)-.5;
      float r0=.22+.34*h+.012*sin(uT*3.+h*40.);float wd=smoothstep(r0,r0+.6,r)*(.2+.7*h);float line=h>.46?smoothstep(wd,wd-.06,abs(ph)):0.;if(gnd)line=0.;
      float fl=ht(smoothstep(.40,.12,r+.02*sin(a*9.))*burst,px,15.*uPx);z=mix(z,YEL,gnd?0.:fl);z=mix(z,INK,line);
      if(gnd){float s=ht(smoothstep(2.,16.,gd)*.85,px,9.*uPx);z=mix(z,INK,s);
        float k=(atan(g.z,g.x)/6.2831853+.5)*22.;float cr=abs(fract(k)-.5);float cl=smoothstep(.035,.0,cr*gd*.22)*smoothstep(1.4,1.9,gd)*smoothstep(4.6,2.2,gd+hash(vec2(floor(k),1.))*1.6);z=mix(z,INK,cl*uBurst*(1.-arena));
        if(arena>.5){float w=ring(g.xz,5.2,1.6)+ring(g.xz,5.5,.7)+ring(g.xz,6.6+.06*sin(uT*2.),.7);z=mix(z,YEL,clamp(w,0.,1.)*.95);}}
      return z;}
    /* 1: the drafting table, ink with construction lines */
    vec3 table(){vec3 z=INK;if(gnd){float fade=smoothstep(13.,2.,gd)*uGrid;float l=gridLine(g.xz,.4,.5)*.17+gridLine(g.xz,2.,.9)*.26;
        l=max(l,ring(g.xz,3.9,1.)*.65);l=max(l,ring(g.xz,4.25,.6)*.35);
        float an=atan(g.z,g.x);float tick=step(.86,fract(an*57.2958/5.))*step(3.9,length(g.xz))*step(length(g.xz),4.06);l=max(l,tick*.6);return mix(z,PAPER,l*fade);}
      return mix(INK,PAPER,ht(.05*(1.-up),px,9.*uPx)*.5);}
    /* 2: the canvas, paper with a blueprint grid */
    vec3 sheet(){vec3 z=PAPER;if(gnd){float fade=smoothstep(26.,7.,gd);float l=gridLine(g.xz,.5,.5)*.16+gridLine(g.xz,2.5,.9)*.34;z=mix(z,INK,l*fade);
        vec2 q=fract(g.xz/2.5-.5)-.5;float x=step(max(abs(q.x),abs(q.y)),.05)*step(min(abs(q.x),abs(q.y)),.007);z=mix(z,RED,x*fade);
        return mix(z,INK,ht(smoothstep(8.,26.,gd)*.22,px,9.*uPx));}
      return mix(z,INK,ht(.24-.22*up,px,9.*uPx));}
    /* 4: acid yellow daylight, turning rays, ink ground */
    vec3 day(){float rr=fract((a+uT*.035)/6.2831853*11.);float ry=smoothstep(.5,.49,abs(rr-.5)*2.);float cov=ry*smoothstep(.10,.75,r)*.55*uRay;
      vec3 z=mix(YEL,PAPER,ry*uRay);z=mix(z,INK,ht(cov*.16+smoothstep(.15,1.,up)*.2,px,12.*uPx));
      if(gnd){float e=smoothstep(26.,5.,gd);z=mix(YEL,INK,ht(e*1.2,px,12.*uPx));
        float w=ring(g.xz,2.+mod(uT*.18,.9),.8)+ring(g.xz,3.3+mod(uT*.18,.9),.8)+ring(g.xz,4.8+mod(uT*.18,.9),.8);z=mix(z,RED,clamp(w,0.,1.)*.8*uRay*smoothstep(8.,3.,gd));}
      return z;}
    /* 5: night, a printed moon over an ink floor */
    vec3 night(){vec3 z=INK;float R=min(.39*uRes.y,.46*uRes.x);vec2 m=(px-uC-vec2(0.,.15*uRes.y))/R;float d=length(m),e=fwidth(d);
      if(!gnd){z=mix(z,PAPER,ht(smoothstep(1.75,1.,d)*.34,px,11.*uPx));
        float st=hash(floor(px/(46.*uPx)));vec2 c=fract(px/(46.*uPx))-.5;float tw=.10+.05*sin(uT*2.+st*50.);if(st>.90&&d>1.1)z=mix(z,PAPER,step(abs(c.x)+abs(c.y),tw)+step(abs(c.x)*abs(c.y),.0016)*step(max(abs(c.x),abs(c.y)),.26));
        vec3 k=mix(YEL,INK,ht(smoothstep(.35,1.25,length(m-vec2(.35,.30)))*.42,px,9.*uPx));float cr=min(min(length(m-vec2(-.55,.28))-.16,length(m-vec2(-.30,-.10))-.10),length(m-vec2(-.72,-.12))-.07);k=mix(k,INK,(1.-smoothstep(.012,.02,abs(cr)))*.9);
        z=mix(z,k,smoothstep(1.+e,1.-e,d));z=mix(z,INK,1.-smoothstep(.012,.02,abs(d-1.02)));z=mix(z,PAPER,1.-smoothstep(.010,.018,abs(d-1.05)));}
      else{float l=1.-smoothstep(0.,1.1,abs(fract(g.z*1.6)-.5)/fwidth(g.z*1.6));z=mix(z,PAPER,l*.16*smoothstep(12.,2.,gd));z=mix(z,YEL,ht(smoothstep(4.2,.4,gd)*.34,px,9.*uPx));}
      return z;}
    /* 6: the last ground, bright and still */
    vec3 dawn(){return gnd?mix(YEL,INK,ht(smoothstep(3.,22.,gd)*.13,px,9.*uPx)):mix(YEL,PAPER,ht(smoothstep(.44,.08,r),px,15.*uPx));}
    vec3 ground(float k){return k<.5?red(uBurst,0.):k<1.5?table():k<2.5?sheet():k<3.5?red(0.,1.):k<4.5?day():k<5.5?night():dawn();}
    void main(){
      px=gl_FragCoord.xy;n=px/uRes*2.-1.;vec4 f=uIVP*vec4(n,1.,1.);vec3 dir=normalize(f.xyz/f.w-uEye);
      float tg=(-.05-uEye.y)/dir.y;gnd=dir.y<-.0005;g=uEye+dir*tg-uO;gd=gnd?length(g.xz):99.;
      vec2 v=px-uC;r=length(v)/length(uRes);a=atan(v.y,v.x);up=clamp((px.y-uC.y)/uRes.y,-1.,1.);
      vec3 c=ground(uA);
      /* the printed wipe: dots swell outward from the thing that causes it */
      if(uW>0.){float nn=noise(px/uPx/90.)*.07;c=mix(c,ground(uB),ht(smoothstep(0.,.24,uW*1.34-r-nn),px,17.*uPx));}
      /* grade: ink gathers in the corners, paper grain everywhere */
      /* fidelity tiers: 1 drops the paper grain, 2 also drops the ink gathered in the corners */
      if(uLite<1.5){vec2 q=abs(n);float cn=smoothstep(.95,1.75,q.x*q.x+q.y*q.y*.9);c=mix(c,INK,ht(cn*.5,px,7.*uPx));}
      if(uLite<.5)c*=.965+.05*noise(px/uPx*.9);
      o=vec4(c,1.);}`],

  panel: [`#version 300 es
    in vec3 aPos;in vec3 aN;in vec2 aUv;in float aK;uniform mat4 uVP,uMd;out vec2 vUv;out vec3 vN;flat out float vK;
    void main(){vUv=aUv;vK=aK;vN=mat3(uMd)*aN;gl_Position=uVP*uMd*vec4(aPos,1.);}`,
  `#version 300 es
    precision highp float;in vec2 vUv;in vec3 vN;flat in float vK;uniform sampler2D uPlan,uOut;uniform float uSt,uPx,uHot,uWait,uT,uDraw,uLite;out vec4 o;${HALF}
    void main(){
      vec2 px=gl_FragCoord.xy;vec3 n=normalize(vN);vec3 c;
      if(vK<.5){
        vec4 p=texture(uPlan,vUv);
        float wob=noise(vUv*vec2(90.,56.));float wp=fract(vUv.x*2.2+vUv.y*.9)*.0+noise(vUv*vec2(9.,6.)+3.)*.8;
        float m1=smoothstep(0.,.1,uDraw*1.2-wp*1.1);            /* construction lines arrive */
        float m2=smoothstep(0.,.1,uSt-wp*.9);                   /* pencil */
        float m3=smoothstep(0.,.1,uSt-1.-wp*.9);                /* ink */
        float m4=smoothstep(0.,.1,uSt-2.-wp*.9);                /* spot colour */
        c=mix(PAPER,YEL,uHot);
        c=mix(c,INK,ht(uWait*.11,px,6.*uPx));
        c=mix(c,mix(YEL,PAPER,uHot),p.b*m4);
        c=mix(c,mix(RED,INK,uHot*.8),p.r*m1*mix(.95,.38,m3));
        float pen=p.g*(.42+.3*step(.42,wob));
        c=mix(c,INK,max(pen*m2*(1.-m3),p.g*m3));
        if(uLite<.5)c*=.97+.04*noise(vUv*vec2(900.,560.));
        float sh=clamp(.62-n.y*.62,0.,.6);c=mix(c,INK,ht(sh,px,6.*uPx));
      }else if(vK<1.5){
        c=texture(uOut,vUv).rgb;
        float sh=n.z>.5?0.:(abs(n.x)>.5?.30:.16);c=mix(c,INK,ht(sh,px,6.*uPx));
      }else c=INK;
      o=vec4(c,1.);}`],

  sprite: [`#version 300 es
    in vec2 aP;uniform mat4 uVP,uMd;out vec2 vUv;out float vY;void main(){vUv=vec2(aP.x+.5,1.-aP.y);vec4 w=uMd*vec4(aP,0.,1.);vY=w.y;gl_Position=uVP*w;}`,
  `#version 300 es
    precision highp float;in vec2 vUv;in float vY;uniform sampler2D uTex;uniform float uInk,uA,uPx,uShade,uSh0,uFlat,uClip;uniform vec3 uTint;out vec4 o;${HALF}
    void main(){
      vec2 px=gl_FragCoord.xy;if(vY<uClip)discard;          /* things rise out of the floor */
      vec4 s=texture(uTex,vUv,-.35);
      if(uFlat>.5){if(s.a<.02)discard;o=vec4(INK*s.a,s.a)*uA;return;}
      if(s.a<.004)discard;
      vec3 c=s.rgb/max(s.a,.003);float al=s.a;
      if(uInk<2.999){
        vec4 b=texture(uTex,vUv,2.6);vec3 bc=b.rgb/max(b.a,.003);
        float L=dot(c,vec3(.3,.59,.11)),LB=dot(bc,vec3(.3,.59,.11));
        float sat=max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b);
        float wp=noise(vUv*7.+2.)*.45+vUv.y*.45;
        float m1=smoothstep(0.,.07,uInk-wp),m2=smoothstep(0.,.07,uInk-1.-wp),m3=smoothstep(0.,.07,uInk-2.-wp);
        float rim=smoothstep(.96,.75,b.a);
        float line=smoothstep(.06,.26,LB-L)*.8;line=max(line,step(L,.2)*.55);
        float hat=step(.45,noise((vUv.x*vec2(1.,-1.)+vUv.y)*vec2(260.,9.)));
        vec3 k1=mix(PAPER,INK,clamp(line*(.40+.22*hat)+rim*.5*s.a,0.,.72));
        float g=sat>.35?(c.g>.6?.96:.42):L;                      /* spot colour printed as tone before the colour plate lands */
        vec3 k2=sat>.35?mix(PAPER,INK,ht(c.g>.6?.10:.42,px,4.5*uPx)):vec3(L)*vec3(1.,.992,.95);
        float a0=rim*s.a*step(.35,fract((vUv.x+vUv.y)*26.))*.85;
        vec3 col=mix(RED,k1,m1);float aa=mix(a0,s.a,m1);
        col=mix(col,k2,m2);col=mix(col,c,m3);c=col;al=aa;
      }
      c=mix(c,uTint,ht(uShade*(.35+.65*vUv.y)+uSh0,px,7.*uPx));
      o=vec4(c*al,al)*uA;}`],

  shadow: [`#version 300 es
    in vec2 aP;uniform mat4 uVP,uMd;out vec2 vUv;void main(){vUv=vec2(aP.x+.5,1.-aP.y);gl_Position=uVP*uMd*vec4(aP,0.,1.);}`,
  `#version 300 es
    precision highp float;in vec2 vUv;uniform sampler2D uTex;uniform float uA,uPx;out vec4 o;${HALF}
    void main(){float a=texture(uTex,vUv,1.5).a;float k=ht(.52*uA*smoothstep(.3,.7,a),gl_FragCoord.xy,6.*uPx);if(k<.02)discard;o=vec4(INK*k,k);}`],

  cable: [`#version 300 es
    in vec3 aPos;in vec3 aN;uniform mat4 uVP;out vec2 vK;void main(){vK=aN.xy;gl_Position=uVP*vec4(aPos,1.);}`,
  `#version 300 es
    precision highp float;in vec2 vK;uniform float uLen,uT,uLive,uPx;out vec4 o;${HALF}
    void main(){if(vK.x>uLen)discard;float a=abs(vK.y);float w=fwidth(vK.y);vec3 c=PAPER;c=mix(c,INK,smoothstep(.86+w,.86-w,a));
      float p=fract(vK.x*.9-uT);vec3 k=mix(YEL,RED,step(.72,p)*uLive);c=mix(c,k,smoothstep(.52+w,.52-w,a));c=mix(c,INK,ht(smoothstep(-.1,.5,vK.y)*.30,gl_FragCoord.xy,4.5*uPx)*step(a,.52));
      o=vec4(c,1.);}`],

  pshadow: [`#version 300 es
    in vec3 aPos;uniform mat4 uVP,uMd;void main(){gl_Position=uVP*uMd*vec4(aPos,1.);}`,
  `#version 300 es
    precision highp float;uniform float uPx,uA;out vec4 o;${HALF}
    void main(){float k=ht(.6*uA,gl_FragCoord.xy,6.*uPx);if(k<.02)discard;o=vec4(INK*k,k);}`],
};

/** The default sprite tint (ink), and the two tints the scenes use (paper, yellow). */
export const TINT = { ink: rgb(COLORS.ink), paper: rgb(COLORS.paper), yellow: rgb(COLORS.yellow) };

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program { p: WebGLProgram; u: Uniforms }
export interface Tex { t: WebGLTexture; w: number; h: number; asp: number }
interface PanelMesh { id: PanelId; out: Out; vao: WebGLVertexArrayObject; n: number }
/** Anything texImage2D takes that also knows its size. */
export type TexSource = TexImageSource & { readonly width: number; readonly height: number };

export class Stage {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  readonly tex: Record<string, Tex> = {};
  private readonly prog: Record<string, Program> = {};
  private readonly aniso: EXT_texture_filter_anisotropic | null;
  private readonly quad: WebGLVertexArrayObject;
  private readonly full: WebGLVertexArrayObject;
  private readonly panels: PanelMesh[];
  private VP: Mat = M.id();
  px = 1;
  /** Background and floor shader detail for the fidelity tier: 0 full, 1 no paper grain, 2 also no corner ink. */
  lite = 0;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', GL_ATTRS) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.canvas = canvas;
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const k in SH) this.prog[k] = this.compile(SH[k][0], SH[k][1]);
    const q = this.quad = gl.createVertexArray(); gl.bindVertexArray(q);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, -.5, 1, .5, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const f = this.full = gl.createVertexArray(); gl.bindVertexArray(f);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.panels = PANELS.map((p) => this.panelMesh(p));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
  }
  private compile(vs: string, fs: string): Program {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const h = gl.createShader(t);
      if (!h) throw new Error('no shader');
      gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) ?? 'shader');
      gl.attachShader(p, h);
    }
    ['aPos', 'aN', 'aUv', 'aK'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
    gl.bindAttribLocation(p, 0, vs.includes('aPos') ? 'aPos' : 'aP');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
    const u: Uniforms = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); if (a) u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  texture(name: string, src: TexSource, o: { raw?: boolean } = {}): void {
    const gl = this.gl, t = this.tex[name] ? this.tex[name].t : gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !o.raw);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.tex[name] = { t, w: src.width, h: src.height, asp: src.width / src.height };
  }
  private panelMesh(p: Panel): PanelMesh {
    const gl = this.gl, [x0, z0, x1, z1] = p.r, v: number[] = [];
    const uv = (x: number, z: number) => [(x + NET.w / 2) / NET.w, (z + NET.d / 2) / NET.d];
    /* outside texture coordinates, upright when the crate is closed */
    const ou = (x: number, z: number) => {
      if (p.out === 'front') return [(x + W / 2) / W, 1 - (z - D / 2) / H];
      if (p.out === 'back') return [1 - (x + W / 2) / W, 1 - (-D / 2 - z) / H];
      if (p.out === 'left') return [(z + D / 2) / D, 1 - (-W / 2 - x) / H];
      if (p.out === 'right') return [(D / 2 - z) / D, 1 - (x - W / 2) / H];
      if (p.out === 'lidL') return [(z + D / 2) / D, (x - x0) / (x1 - x0)];
      if (p.out === 'lidR') return [(D / 2 - z) / D, 1 - (x - x0) / (x1 - x0)];
      return [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)];
    };
    const quad = (pts: number[][], n: number[], uvs: number[][], k: number) => { for (const i of [0, 1, 2, 0, 2, 3]) v.push(...pts[i], ...n, ...uvs[i], k); };
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    quad(c.map(([x, z]) => [x, 0, z]), [0, 1, 0], c.map(([x, z]) => uv(x, z)), 0);
    quad(c.map(([x, z]) => [x, -TH, z]), [0, -1, 0], c.map(([x, z]) => ou(x, z)), 1);
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      quad([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -TH, b[1]], [a[0], -TH, a[1]]], [0, 0, 1], [[0, 0], [0, 0], [0, 0], [0, 0]], 2);
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    ([[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]] as const).forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); });
    return { id: p.id, out: p.out, vao, n: v.length / 9 };
  }
  /* a cable: a smooth ribbon through points on the table */
  cableMesh(c: Cable): Cable {
    const gl = this.gl, q: number[][] = [], p = c.pts, N = 18, at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
    for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < N; k++) {
      const t = k / N, a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
      q.push([0, 1].map((j) => .5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t)));
    }
    q.push(p[p.length - 1]);
    let s = 0; const L: number[][][] = [], w = c.w || .075;
    q.forEach((b, i) => { const a = q[Math.max(0, i - 1)], d = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1; if (i) s += Math.hypot(b[0] - a[0], b[1] - a[1]); const nx = -(d[1] - a[1]) / l * w, nz = (d[0] - a[0]) / l * w; L.push([[b[0] - nx, c.y, b[1] - nz, s, -1, 0], [b[0] + nx, c.y, b[1] + nz, s, 1, 0]]); });
    const v: number[] = []; for (let i = 0; i < L.length - 1; i++) { const [a, b] = L[i], [d, e] = L[i + 1]; v.push(...a, ...b, ...d, ...d, ...b, ...e); }
    c.mesh = gl.createVertexArray(); gl.bindVertexArray(c.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    c.n = v.length / 6; c.total = s; c.path = q; return c;
  }
  /* hinge matrices: fold 0 = flat on the floor, 1 = closed */
  private foldMatrices(f: Fold): Record<PanelId, Mat> {
    const R = Math.PI / 2, T = M.t, hinge = (x: number, z: number, rot: Mat) => M.mul(M.mul(T(x, 0, z), rot), T(-x, 0, -z));
    const left = hinge(-W / 2, 0, M.rz(-R * f.left)), right = hinge(W / 2, 0, M.rz(R * f.right));
    return {
      cast: M.id(),
      ship: hinge(0, D / 2, M.rx(-R * f.front)),
      lore: hinge(0, -D / 2, M.rx(R * f.back)),
      art: left, sound: right,
      vision: M.mul(left, hinge(-W / 2 - H, 0, M.rz(-R * f.lidL))),
      systems: M.mul(right, hinge(W / 2 + H, 0, M.rz(R * f.lidR))),
    };
  }
  private use(k: string): Uniforms { const p = this.prog[k]; this.gl.useProgram(p.p); return p.u; }
  private bind(unit: number, name: string): Tex { const gl = this.gl, t = this.tex[name]; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); return t; }

  private spriteMatrix(s: Sprite): Mat {
    const t = this.tex[s.img], h = s.h, w = h * t.asp;
    if (s.board) { let b = M.t(s.x, s.y || 0, s.z); if (s.yaw) b = M.mul(b, M.ry(s.yaw)); return M.mul(M.mul(M.mul(b, M.rx(-Math.PI / 2 + (s.tilt || 0))), M.t(0, -h / 2, 0)), M.s(w * (s.sx === undefined ? 1 : s.sx), h, 1)); }
    let m = M.t(s.x, s.y || 0, s.z);
    if (s.yaw) m = M.mul(m, M.ry(s.yaw));
    const fold = s.fold === undefined ? 1 : s.fold;
    if (fold !== 1) m = M.mul(m, M.rx(-(1 - fold) * Math.PI / 2));
    if (s.roll) { const c = s.pivot === undefined ? .5 : s.pivot; m = M.mul(m, M.mul(M.mul(M.t(0, h * c, 0), M.rz(s.roll)), M.t(0, -h * c, 0))); }
    return M.mul(m, M.s(w * (s.sx === undefined ? 1 : s.sx), h * (s.sy === undefined ? 1 : s.sy), 1));
  }

  /* f: one frame description, built by the story */
  draw(f: Frame): void {
    const gl = this.gl, rw = this.canvas.width, rh = this.canvas.height;
    gl.viewport(0, 0, rw, rh);
    const P = M.persp(f.cam.fov, rw / rh, .1, 60, f.cam.sx, f.cam.sy), V = M.look(f.cam.eye, f.cam.at, f.cam.roll || 0), VP = M.mul(P, V);
    this.VP = VP; this.px = f.px;
    gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    /* background */
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    let u = this.use('bg'); const b: Bg = f.bg, c = M.pt(VP, b.c[0], b.c[1], b.c[2]);
    gl.uniformMatrix4fv(u.uIVP, false, M.inv(VP)); gl.uniform3fv(u.uEye, f.cam.eye); gl.uniform2f(u.uRes, rw, rh);
    gl.uniform2f(u.uC, (c[0] * .5 + .5) * rw, (c[1] * .5 + .5) * rh);
    gl.uniform3f(u.uO, b.o, 0, 0); gl.uniform1f(u.uLite, this.lite);
    const bgU: Record<string, number> = { uT: b.uT, uA: b.uA, uB: b.uB, uW: b.uW, uBurst: b.uBurst, uGrid: b.uGrid, uRay: b.uRay };
    for (const k of ['uPx', 'uT', 'uA', 'uB', 'uW', 'uBurst', 'uGrid', 'uRay']) gl.uniform1f(u[k], k === 'uPx' ? f.px : bgU[k] || 0);
    gl.bindVertexArray(this.full); gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    const L = [.5, -1, -.42], shadowM = (y0: number): Mat => [1, 0, 0, 0, -L[0] / L[1], 0, -L[2] / L[1], 0, 0, 0, 1, 0, y0 * L[0] / L[1], y0, y0 * L[2] / L[1], 1];
    /* crate */
    if (f.crate.on && f.crate.fold && f.crate.m) {
      const fm = this.foldMatrices(f.crate.fold), G = f.crate.m, cs = f.crate.shadow || 0;
      if (cs > .01) {
        gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
        u = this.use('pshadow'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1f(u.uA, cs);
        const sm = shadowM(-.05);
        for (const p of this.panels) { gl.uniformMatrix4fv(u.uMd, false, M.mul(sm, M.mul(G, fm[p.id]))); gl.bindVertexArray(p.vao); gl.drawArrays(gl.TRIANGLES, 0, 6); }
        gl.enable(gl.DEPTH_TEST);
      }
      gl.depthMask(true);
      u = this.use('panel'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1f(u.uT, b.uT || 0); gl.uniform1f(u.uLite, this.lite);
      this.bind(0, 'plan'); gl.uniform1i(u.uPlan, 0); gl.uniform1i(u.uOut, 1);
      for (const p of this.panels) {
        const r = f.rooms[p.id];
        this.bind(1, p.out === 'front' ? 'crateFront' : p.out === 'left' || p.out === 'right' || p.out === 'back' ? 'crateSide' : 'crate');
        gl.uniformMatrix4fv(u.uMd, false, M.mul(G, fm[p.id]));
        gl.uniform1f(u.uSt, r.st); gl.uniform1f(u.uHot, r.hot); gl.uniform1f(u.uWait, r.wait); gl.uniform1f(u.uDraw, r.draw);
        gl.bindVertexArray(p.vao); gl.drawArrays(gl.TRIANGLES, 0, p.n);
      }
    }
    /* cables */
    if (f.cables && f.cables.length) {
      for (const c of f.cables) if (!c.mesh) this.cableMesh(c);
      gl.depthMask(false); u = this.use('pshadow'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1f(u.uA, .9); gl.uniformMatrix4fv(u.uMd, false, M.t(.07, -.012, .06));
      for (const c of f.cables) { const n = c.n || 0, k = Math.floor(Math.max(0, Math.min(1, (c.len || 0) / (c.total || 1))) * (n / 6)) * 6; if (k) { gl.bindVertexArray(c.mesh || null); gl.drawArrays(gl.TRIANGLES, 0, k); } }
      gl.depthMask(true); u = this.use('cable'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1f(u.uT, b.uT || 0);
      for (const c of f.cables) { if ((c.len || 0) <= 0) continue; gl.uniform1f(u.uLen, c.len || 0); gl.uniform1f(u.uLive, c.live || 0); gl.bindVertexArray(c.mesh || null); gl.drawArrays(gl.TRIANGLES, 0, c.n || 0); }
    }
    /* cut-outs: back to front */
    const list: { s: Sprite; m: Mat; fold: number; d: number }[] = [];
    for (const s of f.sprites) {
      if (!this.tex[s.img] || s.h <= .012 || (s.alpha !== undefined && s.alpha <= .004)) continue;
      const m = this.spriteMatrix(s), fold = s.board ? (Math.abs(s.tilt || 0) < .02 ? 0 : .5) : s.fold === undefined ? 1 : s.fold, e = f.cam.eye;
      const dx = s.x - e[0], dy = (s.y || 0) + (fold > .3 ? s.h * .4 : 0) - e[1], dz = s.z - e[2];
      list.push({ s, m, fold, d: Math.hypot(dx, dy, dz) - (s.bias || 0) + (fold < .04 ? 40 : 0) });
    }
    list.sort((a, b2) => b2.d - a.d);
    gl.depthMask(false); gl.bindVertexArray(this.quad);
    u = this.use('shadow'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1i(u.uTex, 0);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
    for (const { s, m, fold } of list) {
      if (s.shadow === 0 || (fold < .04 && !(s.board && (s.y || 0) > .03))) continue;
      this.bind(0, s.img); gl.uniform1f(u.uA, (s.shadow === undefined ? 1 : s.shadow) * (s.alpha === undefined ? 1 : s.alpha) * (s.board ? 1 : Math.min(1, fold * 3)));
      gl.uniformMatrix4fv(u.uMd, false, M.mul(shadowM(s.sy0 === undefined ? .006 : s.sy0), m)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    u = this.use('sprite'); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPx, f.px); gl.uniform1i(u.uTex, 0);
    for (const { s, m, fold } of list) {
      this.bind(0, s.img);
      gl.polygonOffset(fold < .04 ? -3 : 0, fold < .04 ? -8 : 0);
      gl.uniform1f(u.uA, s.alpha === undefined ? 1 : s.alpha); gl.uniform1f(u.uInk, s.ink === undefined ? 3 : s.ink);
      gl.uniform1f(u.uClip, s.over ? -99 : -.058); gl.uniform1f(u.uShade, s.shade || 0); gl.uniform1f(u.uSh0, s.haze || 0); gl.uniform3fv(u.uTint, s.tint || TINT.ink);
      const ex = s.edge === undefined ? (fold < .04 && !s.board ? 0 : 1) : s.edge;
      if (ex) {
        gl.uniform1f(u.uFlat, 1); const n = s.deep || 1;
        for (let i = n; i > 0; i--) { gl.uniformMatrix4fv(u.uMd, false, M.mul(s.board ? M.t(0, -.013 * i, .006 * i) : M.t(.011 * i, -.006 * i, -.02 * i), m)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      }
      gl.uniform1f(u.uFlat, 0); gl.uniformMatrix4fv(u.uMd, false, m); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
  }
  /* world point to CSS pixels */
  project(x: number, y: number, z: number, cw: number, ch: number): number[] { const p = M.pt(this.VP, x, y, z); return [(p[0] * .5 + .5) * cw, (.5 - p[1] * .5) * ch, p[3]]; }
  /* CSS pixel to the floor plane */
  floor(cx: number, cy: number, cw: number, ch: number): number[] | null {
    const iv = M.inv(this.VP), a = M.pt(iv, cx / cw * 2 - 1, 1 - cy / ch * 2, -1), b = M.pt(iv, cx / cw * 2 - 1, 1 - cy / ch * 2, 1);
    const k = a[1] / (a[1] - b[1]); return k > 0 ? [a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k] : null;
  }
  /** Port addition: release the GPU context (the page calls it on unmount). */
  dispose(): void {
    const lose = this.gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  }
}
