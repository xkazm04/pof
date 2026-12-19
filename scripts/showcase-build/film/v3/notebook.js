'use strict'
// A ruled field book of reusable techniques. Each diagram has its own rig.
function lightStudy(t){
  at(0,0,-12*sin(t*4.4))
  const power=ease(t,0,.24)
  fade(power)
  poly([[-36,-10],[36,-10],[93,68],[-93,68]],yellow)
  ellipse(0,66,92,9,'#ffb30045')
  end()
  line(0,-70,0,-54,black,6)
  curve('M-42 -9Q-41 -52 -12 -51L-10 -64H10L12 -52Q39 -50 42 -9Z',scarlet,black,5)
  ellipse(0,-9,41,9,black)
  circle(0,-2,16,cream,black,4)
  line(-25,-36,-13,-45,cream,4)
  end()
  at(0,44)
  poly([[-32,17],[-32,-22],[0,-34],[32,-20],[32,20],[0,30]],paper,black,5)
  poly([[-32,17],[-32,-22],[0,-8],[0,30]],black)
  poly([[-32,-22],[0,-34],[32,-20],[0,-8]],cream,black,4)
  line(6,-2,26,-9,black,2);line(6,7,26,0,black,2)
  end()
}
function paceStudy(t){
  at(0,5,-11)
  box(-13,-78,26,24,3,scarlet,black,5)
  circle(3,5,60,black)
  circle(0,0,60,cream,black,6);circle(0,0,49,yellow,black,3)
  seq(12,i=>{at(0,0,i*30);line(0,-47,0,-38,black,4);end()})
  at(0,0,120*t+18);poly([[0,-40],[7,10],[-5,10]],scarlet,black,3);end()
  circle(0,0,7,black);end()
  for(let i=0;i<3;i++)line(-94-7*cos(t*10+i),-27+i*22,-67,-28+i*22,black,4)
}
function rigStudy(t){
  const cycle=t*6.4
  const joint=(x,y)=>circle(x,y,7,cream,black,4)
  const hipY=5+3*cos(cycle*2)
  line(-68,70,69,70,black,4)
  for(const s of [-1,1]){
    const a=cycle+(s===1?0:PI),fx=37*cos(a),fy=61-min(1,max(0,sin(a)))*24
    // Solve two equal segments for a fixed stance height.
    const d=hypot(fx,fy-hipY)
    const knee=sqrt(max(0,36*36-d*d/4))
    const kx=fx/2+knee*(fy-hipY)/d,ky=(fy+hipY)/2-knee*fx/d
    poly([[0,hipY],[kx,ky],[fx,fy],[fx+14,fy]],null,black,11,false)
    joint(kx,ky);joint(fx,fy)
    const ex=-s*24*cos(cycle),ey=hipY-14
    poly([[9,hipY-35],[ex,ey],[ex+22,ey-14]],null,black,9,false)
    joint(ex,ey)
  }
  line(0,hipY,11,hipY-39,black,19)
  joint(0,hipY);joint(8,hipY-32)
  circle(14,hipY-58,16,scarlet,black,5)
  line(19,hipY-59,32,hipY-61,black,6)
}
function notebook(t){
  const enter=back(t,1.02,1.65),out=smooth(t,6.42,7.23)
  if(enter<=0)return
  const recoil=pulse(t,4.2,.17)-.48*pulse(t,4.37,.17)
  at(1452+844*(1-enter)-141*out,523+38*(1-enter)+8*sin(t*2.7)+15*recoil,
    4+11*(1-enter)+sin(t*2)-1.9*recoil,.992)
  // Cover, loose leaves, dog-ear, red pencil rule and wire loops.
  for(let i=3;i>=0;i--){
    at(i*7,8*i,i*-1.61)
    box(-343,-405,685,829,8,i===3?scarlet:paper,black,i===3?14:5)
    end()
  }
  for(let i=0;i<25;i++)line(-337,-367+i*31,338,-367+i*31,'#334d622f',1.8)
  for(const x of [-274,-269])line(x,-402,x,421,'#ee302c80',1.8)
  poly([[271,423],[341,348],[339,423]],black)
  poly([[267,422],[279,353],[340,346]],'#c5b697',black,4)
  for(let i=0;i<14;i++){
    const y=-360+57*i
    circle(-300,y,10,black)
    box(-372,y-6,73,13,6,'#a9a7a5',black,4)
    line(-364,y-3,-306,y-3,cream,3)
  }
  tag('BUILD NOTES',12,-348,417,91,yellow,{r:-5,size:62,age:t-1.21})
  const rows=[
    ['Baked light','Light rooms once',lightStudy],
    ['Frame pacing','Warm up shaders',paceStudy],
    ['Character rigs','Keep feet planted',rigStudy]
  ]
  rows.forEach(([title,note,diagram],i)=>{
    const age=t-1.64-i*.65
    if(age<=0)return
    const u=ease(age,0,.35)
    at(0,-182+i*193)
    at(-158,0,10*(1-u),.88*back(age,0,.32))
    diagram(age)
    end()
    box(-64,-86,378*u,168,0);clip()
    at(124,-29,0)
    c.transform(1,0,-.075,1,0,0)
    label(title.toUpperCase(),0,0,61,black,'Press',.05,354)
    label(note,0,66,50,black,'Grotesk',.005,356)
    end();end()
    line(-245,95,-245+536*u,91,'#35212984',2)
    if(age>.26){
      const k=ease(age,.26,.56)
      at(-228,-56,-8,k)
      curve('M-31 -5 -8 10 34 -35 -6 33Z',scarlet,black,3)
      end()
    }
    end()
  })
  const stamp=t-4.2+1e-8
  if(stamp>0){
    const u=back(stamp,0,.19)
    at(12,346,-7,1+.25*(1-u))
    box(-144,-43,288,86,3,null,'#d92911',7)
    box(-135,-35,270,70,2,null,'#d92911',2)
    label('SAVED',0,-2,62,'#d92911','Press',.14,250)
    end()
    sparks(0,325,stamp,.86,scarlet)
  }
  if(t>3.47&&t<4.72){
    const rise=1-smooth(t,3.47,3.98),exit=smooth(t,4.23,4.72)
    const windup=pulse(t,3.77,.43)
    // The ink face, not the handle, lands on the Saved imprint.
    at(11-164*rise+447*exit,348+527*rise+349*exit-128*windup,
      -12+16*windup+27*exit,.80+.11*windup-.09*recoil)
    sprite('stamp',0,0,436,0,253/424,188/525)
    end()
  }
  end()
}
function knowHow(t){
  cover(clips[8],0,0,W,H)
  const u=smooth(t,.85,1.61)
  fade(u);rect(897,0,1023,H,grad(897,0,1802,0,'#100d0900','#090909aa'));end()
  notebook(t)
  townTab(t)
  const k=back(t,2.77,3.13)
  if(k<=0)return
  at(548+(k-1)*1104,691,-3)
  splash(-68,22,1.71,black,843)
  word('KNOW-HOW',-17,-146,141,cream,{age:t-2.85,r:-1,width:870,weight:11,track:11})
  word('KEPT FOR THE',-68,-1,96,cream,{age:t-3.23,r:0,width:798,weight:11,track:11})
  word('NEXT GAME.',17,148,142,yellow,{age:t-3.59,r:-1,width:888,weight:11,track:11})
  swash(45,253,923,54,t-4.02,scarlet,-1)
  end()
}
function townTab(t){
  if(t<.434||t>2.695)return
  const stop=back(t,.434,.875),out=smooth(t,2.23,2.695)
  at(502-1111*(1-stop)-137*out,878+527*out,-3.3+12*(1-stop)-6*out)
  const frame=[[-402,-111],[230,-111],[271,-78],[406,-78],[406,110],[-402,110]]
  at(11,14);poly(frame,black,black,8);end()
  poly(frame,cream,black,9)
  rect(-393,14,789,86,yellow)
  line(-397,6,395,6,black,6)
  label('THE TOWN WE TOW',-74,-48,75,black,'Press',.064,580)
  for(let i=0;i<3;i++){
    const on=t-[.718,.875,1.321][i]
    circle(262+47*i,-38,15+4*pulse(on,0,.26),on<0?'#cbc6b4':[scarlet,yellow,black][i],black,4)
    if(i===2)glint(260+47*i,-41,18*pulse(on,0,.33),cream,30)
  }
  label('three.js in a browser tab',0,53,59,black,'Grotesk',.002,729)
  end()
}
