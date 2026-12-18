'use strict'
// A page peels off the pad and goes across the lens, printed side down.
function pageTurn(t){
  if(t<-.54||t>.46)return
  // Briefly slow down when the flying agent is centered on the beat.
  const u=smooth(t,-.46,.46)-.5
  const p=.5+u*(.42+2.32*u*u)
  const x=mix(2320,-2830,p)
  at(x,0,7-13*p)
  rect(0,-510,2480,2280,cream)
  dots(0,-510,2480,2280,'#651d1217',10,1.9)
  for(let i=0;i<42;i++)line(0,i*41-311,2480,i*41-311,'#5590a947',2)
  line(168,-140,168,1550,'#f751318f',3);line(160,-140,160,1550,'#f751318f',3)
  for(let i=-3;i<19;i++){
    const y=i*81
    circle(89,y,18,black)
    box(-34,y-10,134,17,9,'#827765',black,5)
    line(-20,y-5,88,y-5,cream,3)
  }
  rect(0,-350,253,2170,grad(0,0,253,0,'#150c0733','#fffdf684','#fffdf600'))
  line(-1,-350,-1,1870,black,8)
  splash(1230,620,3.8,scarlet,51)
  at(1230,612,-10+11*p)
  c.save()
  c.rotate((10-11*p)*rad)
  box(-1230,-900,2480,1950,0);c.clip()
  c.rotate((-10+11*p)*rad)
  fan(0,0,594,1480,t,black,177,.65,.56)
  c.restore()
  at(0,0,11*sin(5*t),1460/714)
  c.translate(-357,-173)
  const fist=pulse(t,-.224,.29)
  fixedPlate('fly','M0 68H111L118 145 135 164 129 220H0ZM399 17H711V221H491L423 197 353 179 378 114Z')
  joint('fly','M0 68H113L118 144 142 166 144 218 55 223H0Z',132,181,9*sin(10*t),1+.23*fist)
  joint('fly','M356 17H711V221H472L420 200 330 185 359 107Z',368,165,-5*sin(15*t))
  glint(20,119,38*fist,yellow,-24)
  end()
  end()
  const sw=360*sinpi(p)
  if(sw>1){
    const fill=grad(2480-sw,0,2480,0,black,'#ceb795',cream)
    poly([[2480-sw-80,-400],[2485,-400],[2485,1670],[2480-sw+70,1670]],fill,black,5)
  }
  end()
}
const cells=[
  // index, left edge at top, right edge at top, row, entrance time
  // Follow the curling edge from right to left.
  [0,0,539,0,.61],[4,539,865,0,.47],[1,865,1212,0,.30],
  [6,1212,1497,0,.16],[3,1497,1840,0,.03],
  [7,-40,347,1,.84],[2,347,721,1,.68],[5,721,1100,1,.56],
  [8,1100,1471,1,.40],[9,1471,1843,1,.25]
]
const pans=[.51,.51,.47,.42,.49,.5,.3,.46,.39,.45]
const offsets=[5.7,6.6,4.2,5.9,10.6,8.2,3.8,11.1,31/30,9.3]
function cell([id,l,r,row,delay],t){
  const u=back(t,delay,delay+.52)
  if(u<=0)return
  const y=row?419:4
  const x0=max(0,l),x1=min(1800,r)
  const x2=max(0,l-43),x3=min(1800,r-43)
  const path=[[x0,y],[x1,y],[x3,y+413],[x2,y+413]]
  at((u-1)*131,(u-1)*(row?657:-680),0)
  poly(path,black);clip()
  cover(clips[id],x2,y,x1-x2,415,pans[id])
  if(t-delay<.43){
    fade(1-smooth(t-delay,.22,.46))
    rect(x2,y,x1-x2,419,id%3===0?scarlet:yellow)
    dots(x2,y,x1-x2,419,'#140c0a55',10,2.1)
    sprite(['read','wrench','draw','scope','plug','watch','flip','cheer','point','pen'][id],
     (x1+x2)/2,y+214,min(290,(x1-x2)*.79),-10*(1-u))
    end()
  }
  end()
  poly(path,null,black,19)
  poly(path,null,paper,8)
  end()
}
function machine(t){
  const pull=smooth(t,2.53,4.68),drop=smooth(t,6.29,6.84)
  rect(0,0,W,H,yellow)
  sunburst(701,378,t,'#fff5b0',16)
  dots(0,0,W,H,'#49251535',12,2.3)
  fan(674,390,603,2222,t,black,188,.83,.62)
  const z=mix(1.091-.047*ease(t,.33,2.52),.45,pull)
  const tilt=mix(-1.6,-4.32,pull)+.7*sin(t*2.7)
  const cx=mix(960,642,pull),cy=mix(537,394,pull)+5*sin(t*3)
  // Keyboard and bevel are one of Ink's props. Their opening is 504 × 236
  // in the 840-wide drawing. Lay out all the panels on that plane.
  at(cx,cy+731*drop,tilt,z)
  ellipse(0,1241,1413,137,'#151006dc')
  sprite('laptop',0,0,3000,0,.5,.326)
  box(-907,-425,1814,850,3,black)
  clip()
  rect(-907,-425,1814,850,paper)
  dots(-907,-425,1814,850,'#41110035',12,2.8)
  at(-900,-417)
  // Pale pencil guides receive each cutout. The trim marks disappear
  // under the printed borders as the live frames come into register.
  if(t<1.46)for(const [,l,r,row] of cells){
    const y=row?419:4
    const x=max(0,l-43),w=r-max(0,l)-28
    const lead='#66573b5e'
    poly([[l+12,y+15],[r-14,y+12],[r-57,y+396],[x+14,y+401]],null,lead,2.1)
    line(l+12,y+15,r-57,y+396,lead,1.3)
    line(r-14,y+12,x+14,y+401,lead,1.3)
    for(const [a,b] of [[l,y],[r-42,y+413],[l+w*.46,y+207]]){
      line(a-28,b,a+28,b,lead,3)
      line(a,b-29,a,b+31,lead,3)
      circle(a,b,13,null,lead,1.7)
    }
  }
  for(const entry of cells)cell(entry,t+.06)
  end();end()
  end()
  const age=t-1.68
  if(age>0){
    const k=back(age,0,.26)
    const q=smooth(t,2.55,3.78)
    at(mix(919,1513,q)+drop*958,mix(805,238,q),-4,k)
    if(q<1){
      fade(1-q);swash(0,36,1497,240,age,black,-1);end()
    }
    // Lift one word before closing the horizontal gap, so no letters collide.
    const reflow=smooth(q,.63,1),stack=smooth(q,0,.60)
    word('YOUR',mix(-369,0,reflow),mix(6,-60,stack),mix(144,105,q),cream,{r:0,width:mix(506,420,q),weight:11})
    word('AGENTS.',mix(233,0,reflow),mix(0,111,stack),mix(142,113,q),mixColor(yellow,cream,q),
     {age:age-.17,r:-1,width:mix(694,602,q),weight:11,track:10})
    end()
  }
  if(t>=3.84){
    at(1518+1000*drop,615,-5)
    splash(1,88,.95*ease(t,3.83,4.28),black,108)
    word('YOUR',0,-48,105,cream,{age:t-3.85,width:420,r:0,weight:11})
    word('MACHINE.',0,111,115,scarlet,{age:t-4.1,width:611,r:-1,track:11,weight:10})
    swash(-9,234,593,76,t-4.41,black,-2)
    end()
    glint(1241,672,49*pulse(t,4.83,1.02),cream,t*60)
  }
  if(pull>.6){
    puffs(482,794,t-4.35,1.03,4,7)
    sparks(211,261,t-4.62,1.06,scarlet)
    const show=back(t,4.37,4.88)
    at(228-470*(1-show),835+9*sin(t*6)+drop*721,9+4*sin(t*4.2),331/453)
    c.translate(-226.5,-239)
    const point=pulse(t,4.68,.7)
    const arm='M368 0H453V164L378 182 359 158 374 128 375 86Z'
    const scarf='M0 130L159 165 207 204 232 219 199 300 58 392H0Z'
    curve('M232 208L181 218 188 295 247 232Z','#c2120a',black,5)
    fixedPlate('point',arm+scarf)
    joint('point','M0 130L159 165 205 201 238 213 222 289 58 392H0Z',205,230,6*sin(t*12)-8*(1-show))
    // Raise the arm toward the display. The sparkle shares the finger pivot.
    at(379,148,19*(1-show)-15*point)
    c.translate(-379,-148)
    c.save()
    c.clip(new Path2D('M368 0H453V164L374 184 352 176 369 132 375 83Z'))
    c.drawImage(art.point,0,0)
    end()
    glint(415,4,43*pulse(t,4.83,.41),yellow,13)
    glint(416,4,27*pulse(t,4.83,.41),cream,48)
    end();end()
  }
}
function mixColor(a,b,t){
  const channel=(str,i)=>parseInt(str.slice(i,i+2),16)
  return 'rgb('+[1,3,5].map(i=>round(mix(channel(a,i),channel(b,i),t))).join(',')+')'
}
