'use strict'
// Compute the unit position from the hand-drawn glyph advances.
function timingUnit(n,scale=1){
  const w=min(n.length===3?320:213,1.52*typeWidth(n,n.length===3?12:11))
  at(w*.5+72,31,0,scale)
  c.font='80px Press'
  c.lineWidth=14
  c.strokeStyle=black
  c.textAlign='center'
  c.letterSpacing='3.52px'
  c.textBaseline='alphabetic'
  const y=c.measureText('H').actualBoundingBoxAscent*.5
  c.strokeText('ms',2,y)
  c.fillStyle=cream;c.fillText('ms',2,y)
  end()
}
// The unit travels with the earlier time until the arrow replaces it.
function stopwatch(t,x,y,size,name,before,after,heading,first,last,accent=yellow){
  if(t<heading-.1)return
  const p=1-ease(t,heading-.1,heading)
  const q=smooth(t,last-.175,last-.072)
  const u=ease(t,last-.071,last)
  const a=ease(t,first-.12,first)
  const b=1-ease(t,last,last+.24)
  at(x-641*p,y+23*p,-3-9*p,size)
  splash(-100,8,1.3,black,4)
  swash(-32,62,754,162,t-heading+.14,black,-3)
  swash(-38,126,644,58,t-first+.12,scarlet,-3)
  tag(name,-36,-129,Math.min(729,Math.max(474,name.length*33)),89,cream,{r:0,size:58})
  if(a>0){
    at(-49-173*q,26,0,a*(1-q*.34))
    word(before,0,0,149,cream,{width:320,r:0,depth:8,weight:12,track:12})
    if(q<.75)timingUnit(before,1-smooth(q,.28,.75))
    end()
  }
  if(u>0){
    at(-53,21,0,u)
    curve('M-51 -19 L5 -18 L-1 -44 L63 -3 L-1 48 L3 18 L-53 20 Z',scarlet,black,9)
    end()
  }
  if(t>=last-.013){
    at(121,29,-1,1+b*.145)
    word(after,0,0,155,accent,{width:213,r:0,weight:12,track:11})
    timingUnit(after)
    end()
    glint(219,-28,39*pulse(t,last+.06,.52),cream,30)
  }
  end()
}
// The paths occupy three lanes above the running game. Aim a nose at
// each third of the grille, with the first contact on the 52.225 s kick.
const flightPaths=[
  [[-496,601],[375,670],[863,215],[1276,565],.947,0],
  [[-562,268],[612,411],[1224,52],[1474,499],.891,.065],
  [[-566,103],[737,152],[1682,45],[1701,520],.845,.121]
]
function bank(p,i){
  const u=1-p
  const [[ax,ay],[bx,by],[cx,cy],[dx,dy]]=flightPaths[i]
  return [
    ax*u**3+3*u*u*p*bx+3*u*p*p*cx+dx*p**3,
    ay*u**3+3*u*u*p*by+3*u*p*p*cy+dy*p**3
  ]
}
function heatseeker(t,i,impact){
  const [,,,,flight,delay]=flightPaths[i]
  const q=1+(t-impact-delay)/flight
  if(q<0||q>1.82)return
  // Each billow stays where it was emitted and rises at its own rate.
  for(let j=0;j<57;j++){
    const seed=304+i*221+j*7
    const u=j/57,age=(q-u)*flight
    if(age<.02||age>.69)continue
    const [x,y]=bank(u,i)
    const p=(age-.02)/.67
    const w=sinpi(p**.77)*(.51+.49*u)*(47+91*hash(seed))
    const dx=p*(67*hash(seed+1)-61),dy=p*(47*hash(seed+2)-116)
    if(w>3)smallPrint('puff'+(1+(j+i*3)%6),x+dx,y+dy,w,157*i+j*29+p*77)
  }
  if(q>1.028)return
  const [x,y]=bank(q,i),[nx,ny]=bank(q+.002,i)
  const rot=atan2(ny-y,nx-x)/rad,k=.51+.55*q
  at(x,y,rot,k)
  const stretch=1+.22*sin(t*53+i)
  at(-131,0,0,stretch,1)
  poly([[0,-32],[-178,-13],[-102,-4],[-227,4],[-19,31]],scarlet,black,5)
  poly([[16,-22],[-144,-9],[-82,-1],[-198,4],[12,21]],yellow)
  poly([[2,-13],[-120,2],[5,11]],cream)
  end()
  sprite('missile',0,0,361,0,.49,.5)
  end()
}
// A hot highlight rolls across the fins on each of the two decoy
// pulses. The register follows the rotation of the physical cutout.
function decoy(t,x,y,angle){
  at(x,y,angle)
  sprite('sink',0,0,495)
  for(const ms of [51325,51775]){
    const age=t-hitTime(ms)
    if(age<-.03||age>.47)continue
    const u=unit(age,-.03,.47)
    const power=sinpi(u**.68)
    const cx=mix(-185,175,u),cy=-42
    const glow=c.createRadialGradient(cx,cy,6,cx,cy,111)
    glow.addColorStop(0,'#fff78baa');glow.addColorStop(.4,'#ffb10e97');glow.addColorStop(1,'#ff751000')
    poly([[-34,-97],[131,-81],[64,17],[-119,-3]],glow)
    glint(cx,cy-5,26*power,cream,15)
    for(let i=0;i<3;i++){
      const p=unit(u,.062*i,.82+.073*i)
      if(!p||p===1)continue
      const k=sinpi(p**.87)
      at(-49+66*i,-97-116*p-21*(i%2),-7+13*sin(PI*p+i),k,k)
      curve('M0 10 Q28 -19 0 -43 Q-19 -58 2 -88 Q-7 -61 14 -48 Q47 -21 0 10Z',i===1?cream:yellow,black,4)
      end()
    }
  }
  end()
}
function switchbackAces(t){
  cover(clips[1],0,0,W,H)
  const kick=contactAt(t,'kick',.31)
  filmEdges(t)
  const e=smooth(t,51.25,51.71)
  at(-1185*e,0)
  filmTitle('SWITCHBACK ACES',t,hitTime(48615)-.12,483,157,722,-2.5)
  stopwatch(t,359,422,.85,'WORST STALL','228','41',hitTime(48910),hitTime(49065),hitTime(49505))
  end()
  if(t>=50.875){
    const show=smooth(t,50.875,51.38)
    const drift=ease(t,50.875,51.84)
    const impact=hitTime(52225)
    const sx=2280-742*drift,sy=908-117*drift-108*sinpi(drift)+kick*10
    at(2000-821*show,0)
    poly([[411,-20],[1492,-20],[1492,1120],[-208,1120]],scarlet,black,16)
    clip()
    sunburst(359,770,t,'#c13218')
    dots(-327,-2,1492,1111,'#23112152',12,3.8)
    fan(368,798,296,1560,t,cream,136,.86,.97)
    end();end()
    // A looping sight locks onto the ejected heat sink.
    at(sx,sy,t*27,1-.28*kick)
    circle(0,0,288,null,'#ffff9a99',5)
    circle(0,0,258,null,'#ffff9a88',2)
    for(let i=0;i<4;i++){
      c.rotate(PI*.5)
      poly([[-17,-371],[14,-371],[2,-269]],yellow,black,5)
    }
    end()
    decoy(t,sx,sy,-121*(1-drift)+7+7*kick)
    if(t<impact){
      at(0,0)
      tag('HEAT SINK',sx+3,sy+177,393,83,cream,{age:t-51.2,size:57,r:3})
      end()
    }
    for(let i=0;i<3;i++)heatseeker(t,i,impact)
  }
}
function detonation(t){
  const a=t-hitTime(52225)
  if(a<0||a>1.23)return
  const hit=back(a,0,.19)
  const drive=smooth(a,.278,.475)
  const clear=smooth(a,.46,.812)
  const px=1534-156*ease(a,0,.149)-471*drive,py=731-93*ease(a,0,.184)-108*drive
  const k=hit*(1+4.03*drive)*(1-clear)
  sparks(1531,767,a,2.4,yellow,39)
  if(k>0){
    at(px,py,-6*drive,k)
    burst(0,0,1094,941,yellow,7,18,67,.63)
    word('BOOM!',-15,0,188,scarlet,{r:-2,width:753,track:11,weight:9,edge:cream,age:a+.028,rate:.013})
    end()
  }
  // Clear the upper corners for the title and first measurement.
  // The smoke trail after that comes from the tug's stack.
  const wind=a-.31+1.58*max(0,a-.46)
  for(let i=0;i<4;i++)puffs(410+i*447,576,wind-.021*abs(i-1),2.02,6+i*7,9)
  flash(a,0,.108,.41)
}
