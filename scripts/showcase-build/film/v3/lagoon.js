'use strict'
// A distinct paper model finishes the tow started in the game capture.
// The foreground pier advances in depth while the vessel slows to a halt.
function chop(t,y,amp,col,phase,lines,travel,reflect){
  const offset=phase*17
  const p=[]
  for(let i=0;i<139;i++){
    const x=i*16-101
    p.push([x,y+amp*(sin(x*.023+t*5+offset)*.61+cos(x*.042-t*5+phase)*.31)+3*hash(i+phase)])
  }
  poly([...p,[2140,1270],[-100,1270]],col,black,7);clip()
  if(reflect)reflect()
  dots(0,y-amp-19,W,H-y+amp+61,'#0e334a48',10,2.1)
  poly(p,null,cream,16,false)
  seq(lines,i=>{
    const f=hash(81*i+offset)
    const x=-347+2624*fract(hash(i*19+phase)+travel*.21)
    const base=y+12+f*(H-y)
    const w=30+126*hash(i*28+phase)**3
    const color=i%4?cream:'#143240'
    at(x,base+8*cos(t*6+i))
    poly([[-w,0],[.22*w,-5],[.82*w,1],[w,0],[.04*w,7]],color)
    end()
  })
  end()
}
// A broken print under each hull. The dark contact stays under the
// keel. Short coloured strokes on the next five crests trail aft.
function wash(t,x,y,width,wood,speed){
  at(x,y,0,width/616,1)
  ellipse(0,6,327,19,'#123549aa')
  const palette=wood?['#492f25','#c7975e','#f3d09a','#e3cda5','#846134']:
    ['#1b2435','#702f21','#ff5422','#ff8a46','#fbefd6']
  for(let i=0;i<5;i++){
    const swell=sin(t*5-i*1.7)
    const z=19+i*23+6*swell
    const stretch=.96-i*.107
    const shift=12*cos(i*2.7+t*2)+i*31*speed
    at(shift,z,0,stretch,1)
    fade(.76-.11*i)
    const q=palette[i]
    for(let j=0;j<4;j++){
      const n=i*193+j*11
      const u=-290+j*154+30*sin(t*4+n*1.3)
      const w=170+hash(n+71)*65
      const a=6+14*hash(n+51)
      poly([[u,0],[u+w*.6,-.5*a],[u+w,a*.18],[u+w*.75,a*.52],[u+w*1.14,a*.79],[u+w*.31,a*.82]],q)
      line(u+46,-a*.52,u+w*.72,-a*.57,j%2?'#233346':cream,2.1)
    }
    end();end()
  }
  end()
}
// Foam curls from the leading edge and thins to a line at the water.
function crest(t,x,y,k,power){
  if(power<=0)return
  at(x,y,-4,k*power,k*power*(.93+.09*sin(t*17)))
  curve('M-108 -119 Q-42 -117 5 -87 Q-9 -119 -53 -138 Q-5 -148 39 -102 Q28 -136 15 -150 Q87 -116 93 -41 Q119 -14 229 4 L-29 12 Q-89 -2 -92 -38 Q-72 -24 -42 -33 Q-55 -103 -108 -119Z','#209abd',black,5)
  curve('M-108 -119 Q-42 -117 5 -87 Q-9 -119 -53 -138 Q-5 -148 39 -102 Q28 -136 15 -150 Q87 -116 93 -41 Q119 -14 229 4 Q57 -4 57 -62 Q25 -90 46 -29 Q-2 -98 -27 -83 Q-60 -103 -108 -119Z',cream)
  curve('M-6 7 Q-36 -19 -45 -59 Q-10 -25 44 -18 Q-7 -16 140 7Z','#94e3ed')
  for(let i=0;i<8;i++){
    const p=fract(t*1.36+i/8)
    at(11+223*p,5-sinpi(p)*27-7*sin(15*t+i),14,sinpi(p))
    ellipse(0,0,6+hash(i+152)*12,6,cream)
    end()
  }
  end()
}
// Work from fittings in the original cutouts. A line stays on its
// cleat while the hull pitches around its own waterline.
function fitting(x,y,angle,z){
  const u=z*cos(angle*rad),v=z*sin(angle*rad)
  return (dx,dy)=>[x+dx*u-dy*v,y+dx*v+dy*u]
}
// The straight section runs under tension until the captain cuts
// power. Then solve the sag that spends the same length of line.
// Measure the quadratic by the midpoint rule over 16 intervals.
function slackFor(dx,dy,length){
  let a=0,b=length
  for(let i=0;i<13;i++){
    const h=(a+b)*.5
    let arc=0
    for(let j=0;j<16;j++)arc+=hypot(dx,dy+h*(2-(j+.5)/4))/16
    if(arc>length)b=h
    else a=h
  }
  return (a+b)*.5
}
function towLine(ax,ay,bx,by,sag,width=9,count=51){
  const dx=bx-ax,dy=by-ay,cx=ax+dx*.5,cy=ay+dy*.5+sag
  const path='M'+ax+' '+ay+' Q'+cx+' '+cy+' '+bx+' '+by
  curve(path,null,black,width+6)
  curve(path,null,'#925026',width)
  // Follow the slope of the catenary approximation with the hemp twist.
  for(let i=0;i<count;i++){
    const p=(i+.5)/count
    const theta=atan2(dy+2*sag*(1-2*p),dx)/rad
    at(ax+p*dx,ay+p*dy+2*p*(1-p)*sag,theta,width/10)
    poly([[-6,3],[-1,-5],[6,-4],[1,4]],'#deac61')
    line(-1,-3,3,-3,cream,2.4)
    end()
  }
}
function hitch(x,y,s,age){
  const q=back(age,-.04,.105)
  if(q<=0)return
  at(x,y,0,s*q,q)
  // Cross two turns around the post, meeting the long line under the knot.
  for(const z of [-1,1]){
    at(0,0,17*z)
    curve('M-42 -3 Q-7 11 42 -3',null,black,17)
    curve('M-42 -3 Q-7 11 42 -3',null,'#ad682e',11)
    for(let i=-40;i<=40;i+=8){
      const offset=3-i*i*.004
      line(i-2,offset+3,i+2,offset-4,'#ffe3ab',4.6)
    }
    end()
  }
  ellipse(0,0,11,12,'#99532b',black,3.8)
  for(const i of [-5,1,7])line(i-2,3,i+1,-6,'#ffe6af',3)
  end()
}
function curl(x,y,t,k,seed){
  const fr=fract(t)
  const w=k*sinpi(fr**.68)
  if(w>1)smallPrint('puff'+(1+seed%6),x+272*fr,y-134*fr-73*fr**.7,w,seed*33-60*fr)
}
function bowWake(x,y,t,scale,amount,flip=1){
  if(amount<=0)return
  at(x,y,0,scale*flip,scale)
  for(let i=0;i<28;i++){
    const u=fract(t*(1.4+1.6*hash(i+36))+hash(i+11))
    const dx=u*(127+135*hash(i+7))-176*sinpi(u)*amount
    const dy=(22+hash(i+105)*156)*sinpi(u)*amount
    at(dx,-dy,-40+u*200,sinpi(u**.74)*amount)
    ellipse(0,0,4+10*hash(i+33),6+18*hash(i+3),cream,black,2.6)
    end()
  }
  end()
}
function lagoon(t){
  const age=t-cue.drift
  const hidden=smooth(t,54.87,55.374)
  const titleExit=smooth(t,55,55.32)
  if(hidden<1){
    cover(clips[0],0,0,W,H,1,.75,1.164-.058*smooth(t,53.35,55.25))
    const panel=ease(t,cue.drift,hitTime(52965))
    at(895*(1-panel)+768*titleExit,0)
    poly([[1281,-26],[1988,-26],[1988,805],[1255,523]],'#0d4153',black,9)
    clip()
    sunburst(1530,398,t,'#196177')
    dots(1156,-29,856,835,'#0e334a66',14,3.8)
    end();end()
    filmEdges(t)
    at(0,-259*titleExit)
    filmTitle('DRIFTMARKET',t,hitTime(53125)-.12,411,162,560,-3)
    end()
    at(765*titleExit,0)
    stopwatch(t,1557,275,.82,'WORST FRAME','104','51',hitTime(52965),hitTime(53125),hitTime(53580))
    tag('OVERNIGHT',1544,459,395,76,cream,{size:52,age:t-hitTime(54030)+.119,r:-2})
    end()
  }
  if(t<54.45)return
  const dock=hitTime(56735)
  const land=t-dock
  const decel=smooth(t,54.59,dock)
  const pull=1-decel
  const dash=1-smooth(t,56.28,dock+.25)
  const bump=pulse(land,0,.47)
  const millX=1424+1672*pull-19*bump+428*(1-smooth(t,54.45,55.31))
  const rise=369*(1-smooth(t,54.64,55.27))
  const millY=906+rise+11*sin(t*8.6)+21*bump
  const ty=917+rise+12*sin(t*9.5)
  const bob=-3+2.6*cos(9.4*t)+3.6*bump
  const pitch=-1.7+1.94*sin(8*t-.5)+3*bump
  const mill=fitting(millX,millY,pitch,1.27)
  const [bittX,bittY]=mill(-266,-108)
  const [cleatX,cleatY]=fitting(0,ty,bob,.889)(321,-166)
  const length=452
  const distance=length-.46-.29*sin(t*11)
  const taut=bittX-cleatX-sqrt(distance**2-(bittY-cleatY)**2)
  const drift=404+1696*(1-smooth(t,54.453,dock-.04))-18*pulse(land,-.15,.42)
  const tx=mix(taut,drift,smooth(t,56.355,dock+.176))
  const tug=fitting(tx,ty,bob,.889)
  const sag=slackFor(bittX-tx-cleatX,bittY-cleatY,length)
  if(hidden>0){
    // Roll the blue paper upward from the foreground to the sky.
    at(0,1260*(1-hidden))
    poly([[-23,-169],[2001,-15],[2001,1297],[-23,1297]],'#a6e2eb',black,9);clip()
    sunburst(1222+pull*320,635,t,'#c7f5ee',21)
    dots(0,-36,W,H+44,'#1b57772b',14,3.8)
    circle(1400+166*pull,589,467,yellow,black,7)
    for(let i=0;i<5;i++)sprite('cloud',524*i-181+241*pull-18*age,613-48*cos(i*4.77),395,-3)
    for(let i=0;i<4;i++){
      const flying=sin(9*t+2*i)
      at(1446+i*94-73*age,83+15*i-12*flying,10*flying,.64+.21*cos(i))
      const lift=-36-28*flying
      curve('M0 9Q-41 '+lift+' -72 '+(lift+14)+'Q-43 '+(lift-25)+' 0 -7Q33 '+(lift-25)+' 62 '+lift+'Q31 '+(lift-5)+' 0 9Z',black)
      end()
    }
    end();end()
  }
  const seaTop=1213-560*smooth(t,54.46,55.4)
  const settle=unit(t,56.21,56.91)
  const travel=age-.82*(.7*settle**3*(1-.5*settle)+max(0,t-56.91))
  chop(age,seaTop+7,8,'#24b1ba',1,41,travel)
  towLine(...tug(321,-166),bittX,bittY,sag)
  // The seven soft notes bring the tug alongside the pier.
  if(millX<2520){
    at(millX,millY,pitch,1.27)
    sprite('mill',0,0,636,0,.5,1)
    sprite('rotor',-3,-328,595,-14-135*age-47*decel,.495,.485)
    end()
    bowWake(...mill(-269,-40),t,.77,dash)
  }
  for(let i=0;i<6;i++){
    const q=.65*age+i/6
    curl(...tug(120,-428),q,95+53*hash(i),i)
  }
  at(tx,ty,bob,.889)
  sprite('tug',0,0,742,0,.5,1)
  glint(-42,-251,34*pulse(t,55.83,.41),cream,25)
  end()
  const surface=881+rise
  const bow=tug(-308,-49)
  const foam=dash*smooth(t,54.81,55.26)
  bowWake(...bow,t,1.2,foam)
  chop(age,surface,16,'#168aa9',2,27,travel,()=>{
    if(t>54.88)wash(t,tx,surface,575,false,dash)
    if(millX<2390)wash(t+.4,millX,surface,686,true,dash)
  })
  crest(t,bow[0],surface,.93,foam)
  crest(t+.4,millX-326,surface,.56,dash)
  const pierX=1377+1720*(1-smooth(t,55.72,dock))
  const pierY=965+6*bump
  if(pierX<2660){
    sprite('wharf',pierX,pierY,1133,0,.5,.38)
    const q=smooth(land,-.235,0)
    if(q>0){
      // A loose loop whips over each pile and draws tight at the knock.
      const left=mill(-266,-86),right=mill(260,-86)
      for(const [a,b,x,s] of [[...left,-411,-1],[...right,418,1]]){
        const px=pierX+x,py=pierY-17
        const rise=sinpi(q)
        const slack=13-9*bump
        towLine(a,b,mix(a,px,q),mix(b,py,q)-105*rise,slack*q-104*rise,12,s<0?17:14)
        hitch(px,py,s,land)
        sparks(px,py,land,.56,yellow,14)
      }
    }
  }
  const press=hitTime(55380)
  word('RENT A BUILDING.',521,152,105,cream,{age:t-press+.15,r:-3,track:9,weight:11,width:879,rate:.014})
  word('TOW IT HOME.',519,305,146,yellow,{age:t-hitTime(55835)+.12,r:-4,width:905,weight:10,rate:.016})
  swash(526,425,848,52,t-55.99,scarlet,-4)
  if(land>0){
    tag('DOCKED!',1383,957,371,96,yellow,{size:69,r:-4,age:land})
  }
}
