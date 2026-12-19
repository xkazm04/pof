'use strict'
// A continuous camera move from the visor to the whole desk. Poses are relative
// to the robot's collar. The two hands land on different rows of the keyboard.
function helmet(t,smile=0,look=1,awake=1){
  sprite('head',0,0,560,0,0,0)
  at(361,351,3)
  // Scanning highlights in the glass.
  ellipse(0,-4,154,116);clip()
  at(500*fract(.34*t+.78)-243,0,24)
  rect(-22,-200,12,400,'#fff9d019');rect(-3,-200,52,400,'#fffae312')
  end();end()
  const blink=(1-pulse(t,1.39,.14))*(1-pulse(t,2.50,.14))*(1-pulse(t,4.59,.18))
  const open=awake*blink
  const gaze=look*16+3*sin(7*t)
  for(const s of [-1,1]){
    at(gaze+76*s,6+look*9+5*sin(5*t),-s*13,1,.08+.92*open)
    const shape=1-smile
    c.scale(s===1?.93:1,1)
    if(smile>.03){
      fade(smile)
      curve('M-34 11 Q-4 -64 34 9 Q37 18 28 17 Q0 -18 -27 19 Q-36 22 -34 11',yellow)
      end()
    }
    if(shape>.03){
      fade(shape)
      ellipse(0,0,19+7*(1-open),40,yellow)
      ellipse(-5,-19,5.6,8,cream)
      end()
    }
    end()
  }
  at(gaze,56+look*6,0,.81,.74)
  curve('M-23 -1 Q-16 20 0 1 Q15 19 24 -3',null,yellow,6)
  end()
  end()
}
function piston(x1,y1,x2,y2,weight){
  const w=hypot(x2-x1,y2-y1)
  at(x1,y1,atan2(y2-y1,x2-x1)/rad,w/360,weight)
  sprite('link',-87,-120,510,0,0,0)
  end()
}
// The last stroke is Return. Native key centres are projected from the
// keyboard drawing into the shoulder rig, including the keyboard's cant.
const rows=[[298,256,342,216,298,256],[476,436,516,476,516,436]]
function keyPose(t,far){
  const phase=typeCycle(t)+(far?.5:0)
  const beat=fract(phase),tap=cos(phase*TAU)
  const key=i=>{
    const enter=i>=18&&far
    return enter?[491,101]:[rows[+far][i%6],far?34:99]
  }
  const i=floor(phase),[ax,ay]=key(i),[bx,by]=key(i+1)
  const q=smooth(beat,.105,.87)
  const x=mix(ax,bx,q),y=mix(ay,by,q)
  const press=max(0,tap)**1.85*(far&&i>=18?10:6)
  const dx=(x-304)*636/608,dy=(y+press-133)*636/608
  return {beat:fract(phase+.014),tap,x:350+cos(-2*rad)*dx-sin(-2*rad)*dy,
    y:381+sin(-2*rad)*dx+cos(-2*rad)*dy,keyX:x,keyY:y,press,enter:far&&phase>=17.78}
}
function keybed(t){
  at(350,381,-2,636/608)
  c.translate(-304,-133)
  sprite('keyboard',0,0,608,0,0,0)
  for(const far of [false,true]){
    const {tap,press,keyX:x,keyY:y,enter}=keyPose(t,far)
    at(x,y)
    // Compress the shadow-side of the cap into its well.
    if(press>.1){
      at(0,0,0,enter?1.86:1,1)
      poly([[-24,14],[-15,-13],[19,-13],[23,11],[17,20],[-22,19]],black)
      const cap=[[-20,10],[-13,-11],[17,-11],[12,10]]
      at(0,press)
      poly(cap,enter?scarlet:cream,black,2)
      line(-11,-9,12,-9,enter?yellow:'#fff',1.8)
      end();end()
    }
    ellipse(-29,4,36+14*tap,11+3*tap,'#160d093d')
    end()
  }
  end()
  if(t>5.225&&t<5.68){
    const u=ease(t,5.225,5.68)
    fade(1-u)
    circle(544,342,79+273*u,null,scarlet,23*(1-u))
    circle(544,342,60+216*u,null,yellow,19*(1-u))
    end()
  }
}
function typingArm(t,far,breath){
  const pose=keyPose(t,far),{beat,tap}=pose,s=far?.439:.533
  const sx=far?84:-161,sy=(far?56:96)+breath
  const x=pose.x-324*s,y=pose.y-180*s-26*(1-tap)
  // Two-link elbow. Solve the circle intersection so the shoulder and wrist
  // stay attached even as the index finger moves to another key.
  const a=far?207:226,b=far?188:222,d=hypot(x-sx,y-sy)
  const along=(a*a-b*b+d*d)/(2*d),across=sqrt(max(0,a*a-along*along))
  const ex=sx+((x-sx)*along-(y-sy)*across)/d
  const ey=sy+((y-sy)*along+(x-sx)*across)/d
  piston(sx,sy,ex,ey,far?.43:.61);piston(ex,ey,x,y,far?.41:.52)
  circle(ex,ey,far?20:30,black,black,5)
  circle(ex,ey,far?14:23,scarlet,cream,3)
  line(ex-10,ey+5,ex+10,ey-5,black,4)
  sprite('hand',x,y,416*s,(tap-1)*4,.16,.37)
  if(beat<.38&&!pose.enter){
    const q=beat/.38
    at(x+347*s,y+179*s,-2,1)
    for(let i=0;i<4;i++){
      at(0,0,-13+i*35)
      poly([[0,-10-31*q],[6*(1-q),-51-56*q],[-6*(1-q),-45-37*q]],yellow,black,2)
      end()
    }
    end()
  }
  if(far&&t>5.225){
    sparks(pose.x,pose.y,t-5.225,.94,yellow,26)
    glint(pose.x,pose.y,42*pulse(t,5.225,.29),cream,30)
  }
}
function pilot(t){
  const cycle=typeCycle(t)
  const breath=11*sin(t*5)+6*cos(PI*cycle)
  const headBob=9*sin(6*t)+5*cos(TAU*cycle)-14*pulse(t,4.87,.36)+21*pulse(t,5.23,.28)
  const happy=1-smooth(t,1.38,1.56)+smooth(t,4.62,4.9)
  const look=smooth(t,1.2,2.6)-.4*pulse(t,3.8,.7)
  const incline=mix(6,-6,happy)+2*sin(t*4.7)+3*sin(10*t)+5*pulse(t,5.19,.28)
  sprite('scarf',-135,-39+breath,585,-7+8*sin(t*5),.94,.45,290+36*sin(t*8))
  at(0,0)
  typingArm(t,true,breath);end()
  sprite('torso',-39,326,399,.7*sin(t*4),.5,1,423-breath)
  at(19+12*sin(t*3.1),-13+breath+headBob,incline,1.10)
  c.translate(-299,-488)
  helmet(t,happy,look,back(t,.06,.36))
  end()
  typingArm(t,false,breath)
}
// Local wall-clock bounds from run/run.log and run/night1/run.log.
const readClock=t=>mix(19*60+8,24*60+8*60+4,smooth(t,3.27,5.03))
function timepiece(t,frame){
  const minutes=readClock(t)
  sprite('clock',0,0,615,0,289/615,.5)
  seq(60,i=>{
    at(0,0,i*6)
    line(0,-178,0,i%5?-169:-151,black,i%5?2.8:8)
    end()
  })
  circle(0,0,141,null,'#5e3a2844',1.8)
  for(let i=8;i>=1;i--){
    const past=readClock(t-i/420)
    if(past===minutes)continue
    at(0,0,past*6)
    line(0,0,0,-134,'#ed331b23',11)
    end()
  }
  for(const [a,d,w,col] of [[minutes*.5,93,13,black],[minutes*6,142,8,scarlet]]){
    at(0,0,a)
    poly([[0,-d],[w*.67,-d+18],[w,0],[w*.5,21],[-w*.5,21],[-w,0],[-w*.67,-d+18]],col)
    end()
  }
  circle(0,0,17,scarlet,black,5);circle(0,0,5,cream)
  // The digital clock changes once a frame. Only the hands leave a trail.
  const readout=readClock(frame)
  const hh=String(floor(readout/60)%24).padStart(2,'0'), mm=String(floor(readout)%60).padStart(2,'0')
  at(0,192,-4)
  box(-158,-53,324,113,6,black,black,9)
  box(-163,-57,320,108,5,black,cream,4)
  label(hh+':'+mm,-2,-4,87,yellow,'Press',.13)
  end()
}
function steam(t,x,y,size){
  at(x,y,0,size)
  for(let i=0;i<3;i++){
    const u=fract(t*.68+i/3)
    fade(sinpi(u)*.88)
    at(18*sin(u*7)+3*i,-u*170,5+u*40,1+.3*u)
    curve('M-8 20C-24 -22 27 -12 -3 -59 Q34 -31 7 -8 Q-9 5 -8 20',cream)
    end();end()
  }
  end()
}
function city(t,dawn=0,pan=0){
  rect(0,0,W,H,'#15141a')
  dots(0,0,W,H,'#fff8ed0e',9,2.4)
  seq(105,i=>{
    const x=hash(i+3)*2180-110-pan*.065,y=hash(i+36)*750
    const a=sin(t*3.6+43*i)*.5+.5
    if(i%4)circle(x,y,.8+1.6*a,cream)
    else glint(x,y,(.25+a**3)*12,cream)
  })
  const sy=689-530*dawn
  if(dawn>0){
    fade(dawn)
    rect(0,0,W,H,grad(0,0,0,740,scarlet,'#ff8728',yellow))
    sunburst(1220-pan*.18,sy,t,'#fff8c738',23)
    dots(0,0,W,H,'#30020635',11,2.4)
    circle(1220-pan*.18,sy,280,cream)
    end()
  }
  if(dawn<1){
    const mx=1070-50*t-pan*.18,my=202+sin(t*.6)*48+dawn*610
    at(mx,my,-26)
    circle(0,0,144,yellow)
    clip();dots(-150,-150,300,300,'#442e0944',8,1.6)
    circle(-111,44,44,null,'#110e0d88',2);circle(-38,114,21,null,'#110e0d88',3)
    end();circle(0,0,154,null,cream,1.5)
    end()
  }
  fade(.88)
  sprite('cloud',480+45*t-pan*.26,406+sin(t)*19,1050)
  sprite('cloud',1810-50*t-pan*.26,274,900)
  end()
  sprite('skyline',920-24*t-pan*.38,1000,2640,0,.5,1)
  // Window mullions and ceiling cables cross faster than the rail line.
  for(let i=-1;i<5;i++){
    const x=i*790+165-pan*.64-42*t
    rect(x,0,23,930,black);line(x+22,0,x+22,930,'#a78155',3)
  }
  at(-pan*.42,0)
  for(const [idx,d] of [190,256,312].entries()){
    c.beginPath();c.moveTo(-60,-200);c.quadraticCurveTo(700,d,1690+idx*231,-136)
    finish(null,black,19);finish(null,[scarlet,cream,black][idx],5)
  }
  end()
}
function desk(t,frame=t){
  const pan=smooth(t,1.98,2.68),leave=smooth(t,5.37,6.12)
  const travel=pan*1000+leave*1760
  city(t,smooth(t,4.31,5.06),travel)
  // The moon and the clock cross on separate planes.
  at(1485+(1-pan)*1110-leave*1970,535+3*sin(t*2),1.1*sin(2*t),.868)
  timepiece(t,frame);end()
  const zoom=mix(2.13-.46*ease(t,0,1.24),.96,pan)
  at(mix(1351+89*ease(t,0,.92),430+24*(t-3),pan)-leave*1930,mix(890-23*ease(t,0,1.24),554,pan),mix(-6,0,pan),zoom)
  rect(-1810,228,4800,360,black)
  rect(-1810,228,4800,15,cream)
  rect(-1810,243,4800,276,'#b89368')
  seq(100,i=>{
    const x=hash(i)*2280-736,y=246+hash(i+312)*306
    line(x,y,x+14+hash(i+40)*320,y-4,'#291e16a8',hash(i+130)*4)
  })
  dots(-1540,245,4490,290,'#33130734',9,1.8)
  ellipse(-34,314,178,27,black)
  ellipse(348,438,355,50,black)
  keybed(t)
  pilot(t)
  end()
  if(pan>0){
    at((1-pan)*1750-leave*2240,0)
    sprite('books',1761,967,530,5)
    ellipse(1277,1012,164,34,black)
    sprite('mug',1289,901,228)
    steam(t,1250,808,1.3)
    sprite('pencil',1518,1010,349,-37)
    end()
  }
  // Lettered panels cross the lens, independently of the camera.
  if(pan<1){
    at(-pan*1180,pan*40,-pan*8)
    rect(0,0,970,H,grad(0,0,970,0,'#100f0eef','#100f0e70','#100f0e00'))
    tag('BEHIND THE BUILD',423,201,620,109,cream,{r:-5,size:77,track:.085})
    splash(362,574,2.17,black,88,103)
    word('10 AI',406,438,241,yellow,{age:t-.22,width:674,r:-7,edge:cream,track:10,rate:.039})
    word('AGENTS!',477,717,197,cream,{age:t-.52,width:764,r:-6,track:11,weight:10})
    swash(478,905,802,145,t-.845,black,-6)
    swash(460,892,746,90,t-.84,yellow,-6)
    if(t>1.18)glint(740,262,53*pulse(t,1.18,.73),cream,t*60)
    sparks(173,660,t-.61,.82,scarlet,15)
    end()
  }
  if(t>2.25){
    at(0,-300*leave)
    splash(1408,164,.91*ease(t,2.29,2.6),black,94,49)
    word('ONE NIGHT.',1431,169,152,yellow,{age:t-2.32,width:820,r:-5,edge:cream,track:10})
    swash(1488,293,702,51,t-2.64,scarlet,-4)
    end()
    if(t<5.4){
      const age=t-keyBeats[1]
      // White and yellow answer the far and near hand respectively.
      if(age>-.17){
        const spring=i=>pulse(t,keyBeats[i]-.073,.146)
        const first=spring(3)+spring(5),second=spring(4)
        const settle=back(age,-.17,.085)*(1-smooth(t,keyBeats[5]+.02,keyBeats[6]-.14))
        at(922,527-8*cos(age*10),-12,settle)
        at(0,-5*first,0,1+.08*first)
        word('TAP!',0,0,74,cream,{width:246,r:-3,depth:7,edge:black})
        end()
        at(59,97+4*second,0,1+.08*second)
        word('TAP!',0,0,83,yellow,{age:t-keyBeats[2]+.156,width:261,r:3,depth:7,edge:black})
        end();end()
      }
    }
  }
}
