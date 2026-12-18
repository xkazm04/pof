'use strict'
// A black chassis rolls past the camera. Each tube has a brief phosphor
// line, a pair of eyes, then its own 30 Hz source. Centre-bottom is the Abbey.
const fireAt=[5.88,6.03,6.18,6.33,6.48,6.63,6.78,7.23,7.08,6.93]
// Source frames at the 8-second beat. The dock crossing, mammoth charge,
// turn across the table and chess takedown all happen in the wide shot.
const wallFrames=[530,339,369,203,279,339,285,15,135,435]
const rackTime=(i,t)=>wallFrames[i]/30+t-8
function cable(x,y,endX,endY,sag,color,w=18){
  c.beginPath()
  c.moveTo(x,y);c.bezierCurveTo(x,y+sag,endX,endY+sag,endX,endY)
  finish(null,black,w+6);finish(null,color,w);finish(null,'#ffffff3c',w*.25)
}
// A face holds for ten frames between phosphor line and moving picture.
// The left-to-right pass ends in a wink, the second ends on the opening smile.
function personality(id,age){
  const k=back(age,.12,.27)
  at(426,223,0,1.3,1.3*k)
  const blink=pulse(age,.30,.15)
  for(const s of [-1,1]){
    at(96*s,0,4*s)
    if(id===1||id===8){
      at(0,0,(id===1?-19:22)*s,1,1-.12*blink)
      ellipse(0,0,25,48,yellow)
      if(id===8)glint(-7,-16,11,black)
      end()
    }else if(id===2){
      at(0,-6,0,s,1)
      curve('M-29 -2L53 -54 22 -21 Q22 48 -7 45 Q-30 38 -29 -2Z',yellow)
      end()
    }else if(id===5){
      at(0,-2,-6*s+blink*17,1+.12*blink)
      curve('M0 -63L17 -17 62 -16 26 12 38 59 0 34 -38 59 -25 12 -62 -16 -17 -17Z',yellow)
      end()
    }else if(id===6){
      at(0,0,0,s,1)
      curve('M32 -46 -26 -4 40 31',null,yellow,19)
      end()
    }else if(id===3){
      circle(0,-3,50,null,yellow,12)
      ellipse(9-9*blink,0,12,22,yellow)
    }else if(id===9){
      rect(-27,-43,53,78,yellow)
      rect(-17,-34,19,23,black)
    }else if(id===4&&s===1){
      at(0,0,-12)
      curve('M-44 4L46 -12 32 9 -44 20Z',yellow)
      end()
    }else{
      curve('M-54 21 Q0 -88 54 21',null,yellow,19)
    }
    end()
  }
  if(id===3)curve('M-43 -4Q0 -18 43 -4',null,yellow,10)
  curve('M-25 43 Q-15 64 0 49 Q15 64 25 43',null,yellow,11)
  end()
}
// The hot contact follows the same cubic curve as its wire.
function contact(x,y,ex,ey,sag,age){
  const k=unit(age,-.48,.12)
  if(k<=0||k>=1)return
  const point=f=>{
    const d=smooth(f)
    return [mix(x,ex,d),mix(y,ey,d)+3*f*(1-f)*sag]
  }
  const path=[]
  for(let n=0;n<19;n++)path.push(point(max(0,k-n*.008)))
  poly(path,null,yellow,16,false)
  poly(path,null,cream,6,false)
  const [u,v]=point(k)
  glint(u,v,49,cream,-7)
  glint(u,v,26,yellow,43)
}
function tube(i,t,z){
  const age=t-fireAt[i]
  sprite('monitor',0,0,845,0,0,0)
  const x=94,y=70,w=664,h=316
  box(x,y,w,h,24,black);clip()
  if(age>0){
    const q=smooth(age,0,.155)
    const ht=6+q*q*(h-6),wd=w*ease(q,0,.65)
    const px=x+(w-wd)*.5,py=y+(h-ht)*.5
    rect(px,py,wd,ht,age<.13?cream:yellow)
    box(px,py,wd,ht,0);clip()
    if(age>=.13&&age<.47){
      rect(x,y,w,h,black)
      personality(i,age)
    }
    if(age>=.47){
      c.drawImage(clips[i],x,y,w,h)
      fade(1-smooth(age,.47,.68));rect(x,y,w,h,cream);end()
    }
    end()
    fade(1-unit(z,1.3,3.8))
    seq(45,n=>rect(x,y+n*7,w,2,'#1f15234b'))
    poly([[x+61,y],[x+139,y],[x+14,y+h],[x-11,y+h],[x-20,y+h-142]],'#fffcf421')
    poly([[x+165,y],[x+192,y],[x+74,y+h],[x+41,y+h]],'#fffcf421')
    end()
  } else {
    rect(x,y,w,h,grad(0,y,0,y+h,'#383337','#15151a'))
    poly([[x,y],[x+w,y],[x,y+198]],'#fff9e50b')
    label('P O O F',427,222,72,'#71634f')
  }
  end()
  circle(378,435,14,age>=0?yellow:'#600c10',black,4)
  if(age>=0)glint(376,433,24+sin(7*t)*5,cream)
}
function monitorRack(t){
  const enter=smooth(t,5.35,6.05)
  const punch=unit(t,8.75,9.6),q=punch*punch
  const z=1+.09*(1-smooth(t,5.7,7.73))+.33*q+6.6*q*q
  // Lens is centred on the live screen, not on the bottom bezel.
  at(960+(1-enter)*2210,540+mix(18,0,q),mix(-2.1,0,q)-7*(1-enter),z)
  c.translate(-960,-mix(540,505,q))
  rect(-120,-164,2150,1548,black)
  rect(-102,-137,2108,1470,'#26262a')
  dots(-102,-137,2108,1470,'#00000085',10,3.3)
  for(const x of [-55,1933]){
    box(x,-155,40,1532,7,'#645f54',black,7)
    seq(24,j=>box(x+10,-127+62*j,19,32,8,black))
  }
  for(const y of [64,341,619]){
    rect(0,y-7,W,16,black)
    rect(0,y-6,W,2,cream)
    rect(0,y+7,W,7,scarlet)
    seq(5,i=>box(159+372*i,y-130,116,275,14,'#413933',black,8))
  }
  seq(15,i=>{
    const x=30+(i%5)*365
    cable(x,-200,x+121+hash(i+92)*393,-125,350+90*hash(i+27),[scarlet,'#cec5ad','#292620'][i%3],14)
    cable(x,455,x+236+hash(i+282)*273,473,300+hash(i+78)*345,['#caa882',scarlet,'#652e18'][i%3],15)
  })
  ;[5,6,2,3,14].forEach((i,j)=>{
    const x=30+j*365
    contact(x,-200,x+121+hash(i+92)*393,-125,350+90*hash(i+27),t-fireAt[j])
  })
  ;[10,1,12,8,4].forEach((i,j)=>{
    const x=30+j*365
    contact(x,455,x+236+hash(i+282)*273,473,300+hash(i+78)*345,t-fireAt[j+5])
  })
  for(let i=0;i<10;i++){
    const age=t-fireAt[i]
    const x=218+(i%5)*371,y=220+floor(i/5)*285
    if(z>5.6&&i!==7)continue
    at(x,y-6*pulse(age,0,.23),i===7?0:(hash(i+19)-.5)*5,.426*(1+.055*pulse(age,0,.23)),.507*(1+.081*pulse(age,0,.23)))
    c.translate(-426,-228)
    tube(i,t,z)
    end()
    if(i!==7)sparks(x+23,y,age-.45,.45,yellow,12)
  }
  end()
  // Printing plate and ink come closer than the screens, then fall out of frame.
  at(956+(1-enter)*2630,846+smooth(t,8.53,9.11)*630,-2)
  splash(-202,0,1.34*ease(t,6.48,6.75),black,51)
  splash(309,0,1.23*ease(t,6.78,7.01),black,10)
  const age=t-6.58
  if(age>0){
    at(0,0,-1,1+.11*pulse(age,0,.24))
    word('10',-460,-58,221,yellow,{age,r:-3,track:9,edge:cream,weight:11})
    word('GAMES!',153,-53,186,cream,{age:age-.29,r:-3,width:875,track:9,edge:black,weight:11})
    swash(49,80,1292,68,age-.51,scarlet,-3)
    end()
    tag('1,303 COMMITS OVERNIGHT',55,117,766,94,yellow,{age:age-.71,size:62,track:.074,r:.4})
    glint(582,-182,54*pulse(age,.65,.76),yellow,t*55)
  }
  end()
  if(punch>0)fan(960,540,1210-punch*660,2220,t,'#fff3d4b8',192,.68,1.5)
}
