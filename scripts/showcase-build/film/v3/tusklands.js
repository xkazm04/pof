'use strict'
// A swallow-tailed standard passes right across the lens on the last
// soft note of the harbour. The same crest is mounted on the caravan.
function standard(t){
  const u=t-cue.tower
  if(u<-.51||u>.46)return
  const p=smooth(u,-.495,.459)
  at(-2100+p*5960,506,4-7*p)
  const points=[[-2600,-932],[-1560,-800],[-1047,-931],[-432,-743],[288,-828],[824,-898],[1633,-855],[1633,860],
    [815,821],[235,752],[-626,882],[-1412,813],[-2511,980],[-973,71]]
  poly(points,scarlet,black,31)
  clip()
  dots(-2400,-1000,4600,2100,'#2d061b3a',17,5)
  for(let i=0;i<148;i++){
    const y=hash(i)*1640-820,x=hash(i*15+721)*4580-2330
    poly([[x,y],[x-677,y-12],[x+127,y-hash(i*4+33)*7]],i%4?'#420d1299':cream)
  }
  // A hard-edged eight-point star cut into the cloth.
  const star=Array.from({length:16},(_,i)=>{
    const a=PI*i/8,r=i%2?174:i%4?376:591
    return [r*cos(a),r*sin(a)]
  })
  at(-76,1,-9+12*p)
  poly(star,yellow,black,23)
  poly(star,null,cream,6)
  end()
  for(let j=0;j<4;j++){
    const x=(j-2)*1084+363*p
    at(x,0,9)
    rect(-598,-1283,1101,2528,grad(-598,0,503,0,'#21050c00','#2802084a','#fff3bf40','#440b0c00'))
    end()
  }
  end()
  rect(1604,-923,123,1850,grad(1604,0,1727,0,black,'#9b4d21',cream,'#de8624',black))
  end()
}
// A regular four-beat lateral gait. Quantise the plant times to real
// kicks, and solve two links to put the ankle over the planted sole.
const strides=timing([58535,58990,59440,59890,60340,60790,61240,61690].map((ms,i)=>[hitTime(ms),i*.5]))
const legShade={}
function footPlate(name,far){
  if(!far)return art[name]
  if(!legShade[name]){
    const src=art[name],out=surface(src.width,src.height)
    out.drawImage(src,0,0)
    out.globalCompositeOperation='source-atop'
    out.fillStyle='#190c09a6'
    out.fillRect(0,0,src.width,src.height)
    legShade[name]=out.canvas
  }
  return legShade[name]
}
// The knee of the hind leg sits well forward of the cuff in the
// source drawing. Register each bone by both ends, keeping the long
// tufts over the bend and the whole armoured boot on one plate.
const legParts=[{
  image:'hindleg',hip:[169,99],knee:[230,236],ankle:[136,368],toe:542,
  thigh:new Path2D('M0 0H366V254L312 240L293 288L294 256L251 311L257 275L199 306L211 281L158 303L168 276L99 277L73 244L0 226Z'),
  calf:new Path2D('M-3 337L81 285L139 254L215 182L253 168L292 183L335 216L352 290L294 329L211 354L178 347L156 347L126 352L95 364L75 382L56 401L23 396Z'),
  boot:new Path2D('M0 386Q42 339 81 331L69 355L107 334L91 357L139 327L120 349L175 322L157 343L204 330L238 380L364 470V558H0Z')
},{
  image:'foreleg',hip:[144,95],knee:[134,242],ankle:[136,368],toe:544,
  thigh:new Path2D('M0 0H290V294L220 251L232 278L192 263L161 304L162 276L125 321L134 281L79 312L89 287L48 303L0 315Z'),
  calf:new Path2D('M7 324L36 260L84 219L148 167L190 157L223 169L277 265L231 337L199 356L144 343L97 353L65 368L43 385L6 358Z'),
  boot:new Path2D('M0 381L76 337L71 355L101 327L94 346L135 336L145 316L179 340L172 320L212 349L211 330L291 390V558H0Z')
}]
function segment(image,mask,a,b,dx,dy,width){
  const u=b[0]-a[0],v=b[1]-a[1]
  at(0,0,-atan2(dx,dy)/rad,width,hypot(dx,dy)/hypot(u,v))
  c.rotate(atan2(u,v))
  c.translate(-a[0],-a[1])
  c.clip(mask)
  c.drawImage(image,0,0)
  end()
}
function hoofPose(gait,front,far){
  const phase=fract(gait-(front?.25:0)-(far?.5:0)),step=.56
  const swing=unit(phase,step,1)
  const hip=(front?236:-211)+(far?32:-12)
  const ground=far?-37:0
  // The foot is level and travels at ground speed through the stance.
  const pad=(step/2-phase+smooth(swing))*256
  return {phase,swing,hip,ground,pad,lift:sinpi(swing)}
}
function footShadows(gait){
  // The soft shadow from the belly sits behind the four contact marks.
  at(-17,-18+3*sin(gait*TAU),-1)
  ellipse(0,0,373,51,'#25140cb2')
  poly([[-450,9],[-121,-42],[472,-4],[137,11],[379,23],[121,21],[-89,31]],'#24150dca')
  for(let i=0;i<24;i++){
    const x=-362+hash(43+i)*714,y=hash(i)*98-49
    poly([[x-110,y+8],[x+49,y-3],[x+32,y+4]],'#26160fab')
  }
  end()
  for(const far of [false,true])for(const front of [true,false]){
    const {hip,pad,lift,ground}=hoofPose(gait,front,far)
    at(hip+pad,ground-1,0,1-.21*lift)
    fade(1-.71*lift)
    ellipse(1,1,131,19,'#110e0bcf')
    ellipse(0,-4,102,17,black)
    poly([[-177,11],[-54,-5],[188,4],[114,6],[129,11],[-43,7]],black)
    end();end()
  }
}
function footfall(gait,front,far){
  const {hip,phase,pad,ground}=hoofPose(gait,front,far)
  if(phase>=.515)return
  const seed=(front?78:372)+(far?389:28)
  at(hip+pad,ground,0,far?.75:1)
  for(const side of [-1,1]){
    at(side*78,2,0,side,1)
    const p=unit(phase,0,.4)
    if(p<1){
      at(94*ease(p),-47*p+5*sin(TAU*p),-7*p,sinpi(p**.65))
      fade(.87*(1-smooth(p,.1,.84)))
      curve('M-65 -3Q-24 -11 -15 -19Q-20 -37 6 -29C13 -57 63 -48 43 -20Q64 -25 80 -5L-65 -3Z','#f1c48c','#4f2d13',3)
      curve('M-4 -21Q5 -41 18 -25Q29 -50 44 -30Q22 -29 34 -20L-35 -7Z','#ffedba')
      end();end()
    }
    for(let i=0;i<11;i++){
      const n=seed+17*i+side
      const u=unit(phase,hash(n)*.055,.15+.354*hash(n+83))
      const lift=sinpi(u)
      if(!lift)continue
      const x=ease(u)*(63+hash(n+5)*110)
      at(x,-lift*(22+hash(n+57)*77),360*(hash(n)+u),sinpi(u**.69))
      const r=4+hash(n+117)*11
      poly([[-r,0],[-r*.37,-r*.51],[r*.71,-r*.72],[r,r*.28],[0,r*.66]],
        i%3?'#d8a85e':cream,'#46260d',2.4)
      end()
    }
    end()
  }
  end()
}
function stridingFoot(gait,front,far,bob){
  const {hip:hx,swing,lift,ground,pad:padX}=hoofPose(gait,front,far)
  const scale=far?.847:.934
  const leg=legParts[Number(front)],limb=footPlate(leg.image,far)
  const hy=-404+bob+(far?-17:0)
  const padY=ground-79*lift
  const pitch=17*lift*sin(TAU*swing)
  const height=(leg.toe-leg.ankle[1])*scale
  const ax=padX+sin(pitch*rad)*height,ay=padY-hy-cos(pitch*rad)*height
  const dist=hypot(ax,ay)
  const shin=far?124:135,thigh=far?131:146
  const d=(thigh*thigh-shin*shin+dist*dist)/(2*dist)
  const flex=(front?-1:1)*min(93,sqrt(max(0,thigh*thigh-d*d)))
  const kx=(ax*d+ay*flex)/dist,ky=(ay*d-ax*flex)/dist
  at(hx,hy)
  // Underfur covers the hinge when the forward leg reaches out.
  at(ax,ay,pitch,scale)
  curve('M-86 11 Q-57 -82 -9 -107 Q43 -99 61 -55 L56 -70 Q81 -46 78 -24 L83 -34 L79 14Z',far?'#100b07':'#1c130e',black,4)
  for(const s of [-1,1]){
    at(0,0,0,s,1)
    curve('M25 -86 Q52 -67 63 -31 L54 -47 L60 -25 L43 -55 L43 -45Z M61 -56 Q72 -47 73 -23 L70 -30 L69 -18Z',far?'#473529':'#9d7747')
    end()
  }
  end()
  at(kx,ky)
  segment(limb,leg.calf,leg.knee,leg.ankle,ax-kx,ay-ky,scale)
  end()
  segment(limb,leg.thigh,leg.hip,leg.knee,kx,ky,scale)
  at(ax,ay,pitch,scale)
  c.translate(-leg.ankle[0],-leg.ankle[1])
  c.clip(leg.boot)
  c.drawImage(limb,0,0)
  end();end()
}
function blessing(x,y,t){
  if(t<0||t>1.3)return
  const u=ease(t,0,.81)
  fade(1-smooth(t,.31,1.3))
  at(x,y+128*u,0,u)
  const glow=c.createRadialGradient(0,0,69,0,0,594)
  glow.addColorStop(0,'#fffac7a9');glow.addColorStop(1,'#fffa8a00')
  circle(0,0,594,glow)
  circle(0,0,504,null,cream,9)
  circle(0,0,533,null,yellow,6)
  end()
  seq(16,i=>{
    const f=unit(t-hash(i)*.27,0,.91)
    const a=i/16*TAU
    const px=x+(193+270*ease(f))*cos(a),py=y+605-659*f+266*sin(a)
    const s=sinpi(f**.72)
    if(s<=0)return
    if(i%2)glint(px,py,43*s,cream)
    else{
      at(px,py,6*sin(i+t*5),s)
      curve('M-14 -43 H14 V-14 H43 V14 H14 V43 H-14 V14 H-43 V-14 H-14Z',yellow,black,6)
      end()
    }
  })
  end()
}
// The pivot and the bow guide share a transform. Once released, the
// point follows its own arc and the whole carriage kicks back beneath it.
const quarrel='M252 116L338 118L369 140H681L677 121L798 154L677 188L685 168H369L338 187H252L274 166L241 156L272 143Z'
function saddle(t,gait){
  const step=sin(TAU*gait*2+.37)
  const sway=-2*cos(TAU*gait)-.65*sin(TAU*gait*2)
  const bob=14*step+6*contactAt(t,'kick',.31)
  const shoot=t-hitTime(59890)
  const jolt=24*pulse(shoot,0,.41)
  const gun=14-12*pulse(shoot,0,.35)-5*smooth(shoot,.35,.76)
  return {sway,bob,shoot,jolt,gun}
}
function bowMount(jolt,gun){
  // The pedestal stays square to the crenellations. Only the carriage
  // above the bronze bearing slides back and tilts on firing.
  at(155,-450,0,.447)
  c.translate(-400,-448)
  box(145,423,353,58,8,grad(0,421,0,476,'#ac782b','#2c160c','#140f0b'),black,7)
  c.drawImage(art.ballista,130,319,410,149,130,319,410,149)
  circle(318,310,76,black,'#bf8738',9)
  circle(318,310,46,'#793f16','#f5cd7a',6)
  line(258,310,382,310,'#cea759',6)
  end()
  const m=carriage(jolt,gun)
  c.save()
  c.transform(m.a,m.b,m.c,m.d,m.e,m.f)
  c.clip(new Path2D('M0 0 H810 V320 H135 V360 H0Z'))
}
function carriage(jolt,gun){
  return new DOMMatrix()
    .translate(155,-450).scale(.447)
    .translate(-82,-138).rotate(gun)
    .translate(-318-2.24*jolt,-310)
}
function firedBolt(t){
  const start=hitTime(59890),mark=hitTime(60175)
  const u=(t-start)/(mark-start)
  if(u<=0||u>1.92)return
  const gait=strides(start),{bob,sway,gun}=saddle(start,gait)
  const aim=new DOMMatrix()
    .translate(404+(gait-1.34)*35,974).scale(.738)
    .translate(0,-442+bob).rotate(sway)
    .multiply(carriage(0,gun))
  const {x:x0,y:y0}=aim.transformPoint({x:788,y:154})
  // Velocity at the guide follows the bow. Reach the red underline
  // on the next snare, accelerating vertically until the bolt exits.
  const dx=1846-x0,vy=dx*aim.b/aim.a,gravity=628-y0-vy
  const x=x0+dx*u,y=y0+vy*u+gravity*u*u
  const angle=atan2(vy+2*gravity*u,dx)
  const size=.738*.447+.448*u
  const tail=x-510*size*cos(angle),len=clamp(tail-x0,0,500)
  if(len>0){
    const height=y-510*size*sin(angle)
    const point=(sx,width)=>{
      const p=(sx-x0)/dx
      return [sx,y0+vy*p+gravity*p*p+width]
    }
    const b=point(tail-len,0)
    const tip=tail-len*.5
    const spine=point(tip,0)[1]-gravity*.25*(len/dx)**2
    for(const [w,col] of [[15,black],[12,scarlet],[6,yellow]]){
      const h=w*clamp(len/120)
      c.beginPath()
      c.moveTo(...b)
      c.quadraticCurveTo(tip,spine-h*.5,tail,height-h)
      c.lineTo(tail,height+h)
      c.quadraticCurveTo(tip,spine+h*.5,...b)
      finish(col)
    }
  }
  at(x,y,angle/rad,size)
  c.translate(-788,-154)
  c.clip(new Path2D(quarrel))
  c.drawImage(art.ballista,0,0)
  box(486,144,157,20,0,cream,black,4)
  end()
}
function warMammoth(t,gait){
  const {sway,bob,shoot,jolt,gun}=saddle(t,gait)
  const heal=t-hitTime(60790)
  footShadows(gait)
  stridingFoot(gait,false,true,bob)
  stridingFoot(gait,true,true,bob)
  footfall(gait,false,true)
  footfall(gait,true,true)
  stridingFoot(gait,false,false,bob)
  stridingFoot(gait,true,false,bob)
  footfall(gait,false,false)
  footfall(gait,true,false)
  at(-jolt,-442+bob,sway+.102*jolt)
  // The saddle carries the whole structure. A bell swings in the arch.
  sprite('haunch',-16,-9,897)
  line(-308,-742,-308,-165,'#4d2717',14)
  line(-307,-741,-307,-165,'#edc354',5)
  sprite('pennant',-308,-733,368+23*cos(t*16),0,.894,.061,252+27*sin(t*19))
  at(-163,-192,0,.691)
  c.translate(-286,-554)
  fixedPlate('chapel','M251 72H319V154H251Z')
  joint('chapel','M250 72H320V157H250Z',285,74,19*sin(14*t))
  glint(286,316,148*pulse(heal,-.05,.74),yellow,12)
  end()
  sprite('tower',154,-193,352,0,.5,1)
  bowMount(jolt,gun)
  // Extract the fletching and the point. Keep the bronze sight and
  // winch on the weapon when the bolt leaves the track.
  fixedPlate('ballista',quarrel)
  box(218,119,373,66,2,'#43220f',black,7)
  line(241,137,603,137,'#bf7b37',5)
  line(241,163,603,163,black,4)
  if(shoot<=0){
    c.save()
    c.clip(new Path2D(quarrel))
    c.drawImage(art.ballista,0,0)
    end()
  }
  c.drawImage(art.ballista,531,108,77,88,531,108,77,88)
  const wind=68*smooth(shoot,-.51,-.14)-154*ease(shoot,0,.22)
  at(161,208,wind)
  circle(0,0,63);clip()
  c.drawImage(art.ballista,-161,-208)
  end();end();end()
  sparks(253,-541,shoot,.66,yellow)
  // The armour, head and trunk sit on a moving neck joint.
  at(239,-38,3.8*sin(TAU*gait+.3)-15*pulse(shoot,-.14,.6),.971)
  c.translate(-124,-229)
  const trunk='M530 0H712V103L677 123L632 179L623 255L566 262L543 186L491 112Z'
  fixedPlate('tusks',trunk)
  joint('tusks','M520 0H712V104L680 128L636 185L623 258L558 266L540 186L486 114Z',
    597,208,7.7*cos(TAU*gait-.61)-7*pulse(heal,0,.65))
  end()
  blessing(-160,-384,heal)
  end()
}
function tusklands(t){
  const start=hitTime(58990),heal=hitTime(60790)
  cover(clips[3],0,0,W,H)
  filmEdges(t)
  const page=smooth(t,start-.08,59.94)
  const gate=smooth(t,58.773,59.79)
  const gait=strides(t)
  if(page>0){
    at(-2290*(1-page),0)
    poly([[-200,-221],[2070,-42],[2400,1218],[-300,1273]],'#ebc271',black,14)
    clip()
    sunburst(701,567,t,'#fdf1c8',23)
    dots(-6,-46,2260,1171,'#8e3c1a45',14,4)
    fan(756,632,757,1992,t,black,192,.94,.88)
    rect(0,914,2313,264,grad(0,937,0,1132,'#c28552','#593427'))
    for(let i=0;i<214;i++){
      const x=2300*fract(hash(i+48)-gait*(256*.738-35)/2300)
      const y=917+hash(i+79)*169
      const w=19+hash(i+327)*98
      poly([[x-w,y+7],[x+w,y-4],[x,y+1]],i%3?black:cream)
    }
    end();end()
  }
  if(gate>0){
    const x=404+(gait-1.34)*35-1158*(1-gate)
    at(x,974,0,.738)
    warMammoth(t,gait)
    end()
  }
  firedBolt(t)
  filmTitle('TOWERS OF THE TUSKLANDS',t,hitTime(58080)-.13,1338,155,1002,1.3)
  const push=contactAt(t,'kick',.22)
  if(t>59.15){
    tag('THE TOWER',1506,317,506,91,cream,{age:t-hitTime(59440)+.1,size:64,r:-2})
    word('SHOOTS.',1486,496,147,yellow,{age:t-hitTime(60175)+.083,rate:.011,edge:cream,weight:11,r:-3,width:706})
    swash(1523,608,643,61,t-hitTime(60175)+.02,scarlet,-3)
    tag('THE CHAPEL',1492,719,523,91,cream,{age:t-hitTime(60340)+.1,size:62,r:-2})
    word('HEALS.',1478,881,152+5*push,scarlet,{age:t-heal+.163,rate:.012,edge:cream,weight:10,r:-4,width:656})
  }
}
