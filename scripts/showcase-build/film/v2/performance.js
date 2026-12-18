'use strict'
// Retain both actual readings throughout the comparison. The arrow extends,
// but the numerals never interpolate through invented measurements.
function fps(t){
  cover(clips[7],0,0,W,H)
  const leave=smooth(t,5.08,5.77)
  // Land on the downbeat at frame 576, including binary roundoff from 19.2 minus 16.8.
  const burstAge=Math.abs(t-2.4)<1e-8?0:t-2.4
  if(burstAge>=0&&burstAge<.93){
    fade(.75*(1-unit(burstAge,0,.91)))
    fan(1331,364,420+burstAge*540,2220,t,cream,198,.65,1.08)
    end()
    sparks(1438,258,burstAge,1.6,yellow,42)
    flash(burstAge,0,.1,.38)
  }
  at(0,333*leave)
  tag('BELLS OF CINDER ABBEY',504,859,795,106,cream,{age:t-.22,size:74,r:-3.3})
  tag('Same game, one night later.',513,959,801,97,yellow,{age:t-.55,face:'Grotesk',size:54,track:.006,r:-1.6})
  end()
  const k=back(t,.67,1),shift=smooth(t,2.04,2.31)
  if(k<=0)return
  at(1405+970*leave,326-120*leave+4*sin(4*t),-6+3*leave,k)
  if(burstAge>=0){
    const punch=1+.031*pulse(burstAge,0,.24)
    at(0,0,0,punch)
    burst(-16,0,962,606,yellow,0,19,4,.677)
    end()
  }
  at(-193*shift,-31*shift,0,1-.35*shift)
  if(burstAge<0){
    burst(-15,0,679,429,cream,0,17)
  }
  word('137',-4,-31,131,cream,{r:0,depth:8,weight:11,track:15})
  if(burstAge<0)word('FPS',0,84,54,black,{r:0,depth:0,weight:0})
  end()
  if(burstAge>-.088){
    const a=ease(burstAge,-.088,0)
    at(-112+37*a,-48,-2,a*.735)
    curve('M-28 -11 19 -11 12 -35 67 0 11 35 18 11 -33 11Z',scarlet,black,7)
    end()
  }
  if(burstAge>=0){
    at(116,-44,-1,1+.065*(1-ease(burstAge,0,.23)))
    word('298',0,-7,135,scarlet,{r:-1,width:254,track:17,depth:8,weight:10})
    end()
    word('FPS',-4,96,68,black,{r:-1,depth:0,weight:0,track:12})
    glint(238,-129,54*pulse(t,2.74,.65),cream,t*60)
    glint(265,-55,24*pulse(t,2.97,.6),cream,t*55)
    tag('MEASURED AT 1080p',-12,252,558,86,cream,{r:3.3,age:burstAge-.24,size:56})
  }
  end()
}
// A foreground swipe has a visible cause – a Poof agent hauling a giant
// spanner across the lens. Coloured bristles overlap both cuts.
function spannerPass(t){
  if(t<-.54||t>.48)return
  const q=unit(t,-.54,.48)
  at(960,540,-9)
  const d=t/(t>0?.48:.54)
  const x=-2540*(.33*d+.67*d**3)
  at(x,0)
  const sweep=(y,w,h,color,seed)=>{
    at(y,0)
    const pts=[]
    for(let i=0;i<180;i++){
      const u=i/179,v=hash(i+seed)
      pts.push([-w/2+v**3*169+sin(u*51)*38,(u-.5)*h])
    }
    for(let i=179;i>=0;i--){
      const u=i/179,v=hash(i+seed+300)
      pts.push([w/2-v**3*260+33*sin(u*32),(u-.5)*h])
    }
    poly(pts,color)
    end()
  }
  sweep(0,2250,1690,black,110)
  sweep(30,1830,1690,scarlet,42)
  box(-651,-899,1263,1798,0);clip()
  dots(-797,-960,1442,1920,'#2e090964',14,3.8)
  fan(12,0,253,1030,t,black,242,.5,.38)
  end()
  for(let i=0;i<63;i++){
    const y=hash(i*41)*1640-820
    poly([[-1138+hash(i+47)*645,y],[-386,y-4],[1605-470*hash(i+28),y+9]],i%4?black:yellow)
  }
  puffs(0,120,t+.31,1.54)
  at(0,0,31*sin((q-.47)*4),1106/673)
  c.translate(-336.5,-195)
  // Extend the front leg into the downbeat. The scarf trails the rotation,
  // and a travelling glint catches the wrench jaw at its fastest point.
  const kick=pulse(t,-.28,.49)
  fixedPlate('wrench','M137 268L227 271 284 344 247 388 138 389ZM424 183L509 85H671V290H430ZM424 275H494V385H400L394 333 417 308Z')
  joint('wrench','M142 259L239 278 288 337 248 390H140Z',243,314,-14+22*kick)
  joint('wrench','M416 268H494V385H390L378 324 405 286Z',409,313,10-22*kick)
  joint('wrench','M398 194Q431 161 438 129L511 85H671V290H411L396 246Z',422,215,7*sin(15*t)+4*sin(t*24))
  glint(66,56,39*pulse(t,-.24,.38),yellow,42)
  end()
  end();end()
}
