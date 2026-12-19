'use strict'
// A short strip of yellow film leader heads each shot. The spool threads
// the label through, a few frames ahead of its printed stop.
function filmTitle(title,t,start,x,y,w,rotation=-2){
  const u=t-start
  if(u<0)return
  const stop=back(u,0,.24)
  at(x-143*(1-stop),y+9*(1-stop),rotation+9*(1-stop),1)
  at(0,0,0,1,.48+.52*stop)
  const l=-w*.5,r=w*.5,limit=w*ease(u,-.04,.21)
  box(l-90,-128,limit+122,256,0);clip()
  const corners=[[l-4,-56],[r+9,-58],[r-4,56],[l+5,58]]
  at(8,10);poly(corners,black,black,8);end()
  poly(corners,yellow,black,8)
  for(const s of [-1,1])line(l+42,s*48,r-(s>0?13:0),s*48,black,1.8)
  label(title,29,1,71,black,'Press',.059,w-122)
  end();end()
  smallPrint('reel',l+3,0,151,stop*63+t*33)
  glint(l-24,-38,43*pulse(u,.20,.38),cream,30)
  end()
}
// A chipped ice shelf carries the number of commits beside the race.
function icePlane(mirror,seed,span=1520,deep=1630){
  at(0,0,0,1,mirror)
  const rim=[]
  for(let i=0;i<32;i++){
    const x=-span+i*(2*span/31)
    rim.push([x,(hash(i+seed)-.5)*83])
    if(i===14)rim.push([x+31,-94])
  }
  const face=[...rim,[span,deep],[-span,deep]]
  poly(face,grad(0,-29,0,392,cream,'#bee9f5','#69a8ce'),black,10);clip()
  dots(-span,-97,span*2,deep,'#17395839',12,3.8)
  for(let i=0;i<31;i++){
    const [x,y]=rim[i],p=rim[i+1],h=hash(seed+310+i*31)
    const v=[p[0]-h*116,p[1]+57+h*164]
    poly([[x,y],p,v],h>.59?'#fffdf2bd':'#dff6ff73','#273745c0',2)
    if(i%3===0)poly([[x,y],[x+66,272+h*deep],[x+218,290+h*deep]],'#fbfaff44')
    line(x,y,x-13,y+68*h,black,3)
    line(x-7,y+6,p[0]-3,p[1]+7,cream,6)
    if(i%2)continue
    for(let j=0;j<13;j++){
      const n=hash(i+seed+j)*78
      line(x+n-14,y+38+j*4,x+7+n,y+6+j*4,'#102e5099',1+hash(i+j))
    }
  }
  poly(rim,null,black,9,false)
  end();end()
}
function splinters(x,y,t,k,seed=17){
  if(t<0||t>1.3)return
  at(x,y,0,k)
  seq(36,i=>{
    const a=hash(seed+i)*TAU,f=unit(t,hash(i+44)*.12,.52+hash(seed+i*14)*.72)
    const r=(160+hash(i+seed*3)*516)*ease(f)
    const size=(.26+hash(i+24)*1.8)*sinpi(f**.59)
    if(size<.02)return
    at(cos(a)*r,sin(a)*r+576*f*f-122*f,hash(i+414)*180+f*145,size)
    poly([[-17,-15],[13,-11],[23,14],[-16,22]],'#89cbe6',black,2.4)
    poly([[-14,-13],[11,-10],[-14,19]],cream)
    line(-8,9,10,-10,black,1)
    end()
  })
  end()
}
function floeRace(t){
  const exit=smooth(t,47.26,47.85)
  const rise=back(t,43.972,hitTime(44090)+.17)
  const slam=hitTime(44555),sub=hitTime(45010)
  const hit=contactAt(t,'kick',.34)
  cover(clips[4],0,0,W,H)
  if(t>45.7&&t<47.6){
    fade(.75*pulse(t,45.7,1.9))
    fan(1337,446,708,2050,t,cream,155,1,1.03)
    end()
  }
  filmEdges(t)
  at(-853*exit,0)
  filmTitle('SPLIT THE FLOE',t,cue.split,419,136,605,-2.1)
  if(rise>0){
    const punch=1-ease(t,slam,slam+.23)
    at(293,784+627*(1-rise)+10*hit,-5)
    at(0,-151,55)
    icePlane(1,63,730,810)
    end()
    at(-152,-79,-3)
    splash(75,77,1.35,black,54)
    end()
    if(t>=slam-.085){
      const size=1+.22*punch
      at(0,-84-128*(1-ease(t,slam-.085,slam)),0,size)
      word('193',0,0,194,yellow,{width:440,r:0,depth:7,edge:cream,track:13})
      end()
      word('COMMITS',-3,78,82,cream,{r:0,width:440,weight:11,track:12,age:t-slam+.02,rate:.012})
      swash(-11,146,538,58,t-slam-.06,scarlet,-2)
    }
    tag('MOST OF THE TEN',12,184,488,85,cream,{age:t-sub+.115,r:3,size:58})
    end()
  }
  end()
  splinters(278,696,t-slam,.75)
  glint(465-853*exit,547,43*pulse(t,45.29,.49),cream,32)
  if(t>=45.7&&t<47.27){
    // Leave the actual break, car and falling slab in clear view.
    const u=ease(t,45.725,hitTime(45895)),v=smooth(t,46.84,47.27)
    at(1431+288*(1-u)+690*v,163,3,1+.11*hit)
    word('KRRK!',0,0,108,cream,{age:t-45.725,rate:.017,r:1,width:433,edge:black,weight:11})
    end()
  }
}
// The forward pivot is on the blade. Keep the rear bearing on the
// carriage below the picture as it travels right. The rear link flexes
// towards vertical when the saw rises above the next shot.
function bladeRig(a,run,y,sweep){
  const angle=-37+11*sweep
  const bladeY=534+run*sin(-21*rad)+y*cos(-21*rad)
  const elbowY=bladeY-714*sin(angle*rad)
  const level=1256-elbowY, reach=-684*sin((-67+40*sweep)*rad)
  const drop=.5*(reach+level+hypot(reach-level,70))
  const lower=-Math.asin(clamp(drop/684))/rad
  at(run,y,21+angle)
  // The two bearing centres are (146,162) and (773,166) on the cutout.
  // Lay the lower bearing behind the larger gold cap.
  sprite('boom',-714,-4,957,lower-angle,.8834,.509)
  sprite('boom',0,0,998,0,.8834,.509)
  circle(0,0,179,black)
  sprite('saw',0,0,722,-834*a-angle-21,.502,.49)
  glint(8,-21,68*pulse(a,-.52,.34),cream,-45*a)
  end()
}
// Both shelves are made from the same jagged edge. Only the surface
// print changes from side to side. A fracture grows out from a corner
// as the teeth reach it, with a second branch a little later.
const rift=Array.from({length:38},(_,i)=>[
  -1730+94*i+67*hash(444+i),
  108*(hash(100+i*9)-.5)+16*sin(i*1.52)
])
function iceCrack(x,y,dist,seed,side){
  if(dist<=0)return
  const p=ease(dist,0,490)
  const k=.48+hash(seed)*.82,tilt=(hash(seed+14)-.5)*83
  at(x,y,tilt,k*(hash(seed+19)>.5?1:-1),.68+.74*hash(seed-5))
  // The travelling clip reveals each branch in sequence.
  box(-689,-1,1423,634*p,0)
  clip()
  const vertices=[[0,0],[27,93],[-7,168],[88,336],[56,391],[131,611]]
  const body=[...vertices,[49,390],[73,337],[-24,170],[7,93],[-12,0]]
  poly(body,'#164963')
  poly(vertices,null,cream,6,false)
  poly([[-15,170],[-91,241],[-128,238],[-313,402],[-126,244],[-85,249],[-3,178]],'#21475c')
  poly([[-98,243],[-140,271],[-181,283],[-178,271]],'#effbffba')
  poly([[80,338],[190,415],[252,529],[185,422],[79,349]],'#102c42')
  if(side<0){
    poly([[69,329],[56,389],[-143,478]],'#dcf9ff55')
    poly([[6,82],[-15,158],[-61,167]],'#fffaf3ae')
  }
  end()
  end()
}
function splitShelf(side,front){
  const rim=rift.map(([x,y])=>[x,y*side])
  const seed=side>0?633:195
  at(0,0,0,1,side)
  const shape=[...rim,[1850,2100],[-1830,2100]]
  poly(shape,grad(0,8,0,822,'#fbfff4','#bee5ee','#69abd5','#3684bd','#28608d'),black,9)
  clip()
  dots(-1740,-100,3520,1405,'#08255444',10,3.1)
  for(let i=0;i<rim.length-1;i++){
    const [x,y]=rim[i],p=rim[i+1],h=hash(seed+11*i),dry=hash(seed+411+i)
    const v=[p[0]-h*138,p[1]+57+h*150]
    if(i%3===0){
      // Broad facets behind the line work, each at a different pitch.
      const offset=241-811*dry
      poly([[x,y],[p[0],p[1]],[x+offset+194,854],[x+offset,1051]],'#e5fcff45')
      poly([[x+offset+219,834],[x+78,y+18],[x+offset+139,724]],'#f6ffff39')
    }
    poly([[x,y],p,v],h>.59?'#fffdf2bd':'#dff6ff73','#1a394eb3',2)
    if(i%3===1)poly([v,[x-13,242+h*652],[x+156,210+h*338]],'#5ca0c94a')
    if(i%2===0)continue
    for(let j=0;j<12;j++){
      const n=hash(seed+i+j)*62
      line(x+n-14,y+38+j*4,x+7+n,y+6+j*4,'#102e5099',1+hash(i+j))
    }
  }
  // The cut grows darker just behind the blade and leaves a lip of snow.
  for(let i=0;i<rim.length-1;i++){
    const [x,y]=rim[i],p=rim[i+1]
    const dist=front-x
    if(dist>0&&i%4===(side>0?2:0))iceCrack(x,y,dist,seed+i,side)
    const dark=smooth(dist,0,238)
    const d=9+dark*(24+hash(i+seed)*40)
    poly([[x,y],p,[x+d*.75,y+d*.92]],'#174964')
    line(x-4,y+11,p[0]-4,p[1]+9,cream,6)
    if(dist>-230&&dist<461){
      glint(x+13,y+24,(21+hash(i+201)*44)*sinpi((dist+230)/691),cream,30)
    }
  }
  poly(rim,null,black,8,false)
  end();end()
}
// Chips leave along the tangent of the turning teeth. Keep their
// birth positions fixed on the ice as the hub sweeps on.
function shavings(age){
  const count=140
  for(let i=0;i<count;i++){
    const seed=751+13*i
    const birth=-.383+.54*(i+hash(seed))/count
    const life=.278+.328*hash(seed+1)
    const t=age-birth
    if(t<0||t>life)continue
    const progress=t/life
    const foot=-1020+2570*smooth(birth,-.52,.40)
    const vx=-360-1270*hash(seed+2)
    const vy=-335-1267*hash(seed+3)
    const x=foot-206+t*vx
    const y=-78+vy*t+1912*t*t
    const w=sinpi(progress**.61)*(.23+hash(seed+4)**2*1.83)
    const a=hash(seed+5)*218+t*(396+246*hash(seed-5))
    at(x,y,a,w)
    if(i%5===1)glint(0,0,18,cream)
    else {
      const fx=10+16*hash(seed+7)
      poly([[-17,-15],[fx,-11],[17,9],[-12,23]],'#9cd9f1',black,2.4)
      poly([[-16,-13],[fx-2,-10],[-12,19]],cream)
      line(-10,16,fx-6,-6,'#36759e',1)
    }
    end()
  }
}
// The blade comes up through the paper just where the last slab broke.
// It traces a single diagonal across two shots, opening on the boost.
function sawCut(t){
  const a=t-cue.switchback
  if(a<-.91||a>.97)return
  const sweep=smooth(a,-.52,.40)
  const close=smooth(a,-.59,-.068),apart=smooth(a,.011,.43)
  const beat=contactAt(t,'kick',.2)
  const run=-1020+2570*sweep
  at(960,534,-21)
  const gap=1370*(1-close+apart)-1
  if(gap<1320){
    for(const s of [-1,1]){
      at(-264*apart*s,(gap-4*beat)*s,6*apart*s)
      splitShelf(s,run+292+264*apart*s)
      end()
    }
    if(a>=0&&a<.32){
      fade(1-smooth(a,.04,.32))
      fan(0,0,368,2012,a,cream,170,.93,1.09)
      end()
    }
  }
  const y=147+840*(1-ease(a,-.89,-.365))+1260*smooth(a,.13,.61)
  bladeRig(a,run,y,sweep)
  shavings(a)
  end()
  flash(a,0,.12,.43)
}
