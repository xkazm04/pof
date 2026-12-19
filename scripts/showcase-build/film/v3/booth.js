'use strict'
// A lateral camera move along the optical axis. The first shot of the race
// is already threaded in the gate when the projector clears the frame.
function stripRail(t,x,y,w,h,fill=black,perfs=cream){
  at(x,y)
  rect(0,-h/2,w,h,fill)
  const pitch=h*1.72
  box(0,-h/2,w,h,0);clip()
  for(let i=0;i<2+w/pitch;i++){
    box((i-fract(t*2.18)-.15)*pitch,-h*.247,h*.68,h*.49,h*.08,perfs)
  }
  end();end()
}
function filmEdges(t){
  stripRail(t,0,20,W,41)
  stripRail(t,0,H-20,W,41)
  rect(0,39,W,4,black);rect(0,H-43,W,4,black)
}
// The rocker pivots through its bezel. The white marks and the lit
// face foreshorten in opposite directions as the switch changes state.
function rocker(age){
  const turn=smooth(age,-.042,.045),light=ease(age,-.008,.032)
  const seam=6-11*turn
  at(101,328)
  box(-15,-26,30,52,4,black)
  box(-13,-23,26,46,3,grad(0,-24,0,20,'#a8120a',scarlet,'#851307'),black,1.5)
  box(-13,-23,26,seam+23,2,grad(0,-23,0,seam,'#8a0d08','#e33419','#ff9079'))
  line(-12,seam,12,seam,'#450906',1.8)
  line(-11,seam+1,11,seam+1,'#ffb79b',1.2)
  ellipse(0,(22+seam)/2,3.8,2.1+2*turn,null,cream,1.6)
  fade(light)
  box(-11,-22,22,seam+21,2.5,yellow)
  end()
  line(0,-19,0,seam-3,cream,2.7)
  const halo=c.createRadialGradient(0,-11,2,0,-11,68)
  halo.addColorStop(0,'#ffea5ede');halo.addColorStop(1,'#ff790000')
  fade(light*(.25+.75*pulse(age,-.015,.29)))
  circle(0,-11,68,halo);end()
  end()
}
function projectorBody(t){
  // Axes in the original illustration's coordinate system.
  const now=t-hitTime(42750),spin=.155
  const motor=unit(now,0,spin)
  // Linear acceleration up to speed, then a constant velocity.
  const angle=487*(spin*.5*motor*motor+max(0,now-spin))
  for(const x of [51,463]){
    piston(x,-164,257,93,.35)
    circle(x,-166,18,black)
  }
  line(55,-314,464,-314,black,13)
  at(626,-137,116.565)
  stripRail(-angle*.004,0,0,299,14,black,'#ddceaf')
  end()
  sprite('projector',0,0,751,0,0,0)
  for(const x of [51,463]){
    sprite('reel',x,-165,411,angle+(x===51?0:32),.504,.494)
    glint(x+56,-261,26*motor*pulse(t,x===51?42.76:42.95,.32),cream,30)
  }
  for(const [x,y,r] of [[482,132,22],[431,221,22],[492,271,21]]){
    at(x,y,(y===221?-1:1)*angle*3)
    circle(0,0,r,null,black,4)
    line(-r*.73,0,-r*.55,0,cream,4)
    line(0,-r*.55,0,r*.57,black,3)
    end()
  }
  rocker(now)
  sparks(101,329,now,.45,yellow,19)
  const lamp=smooth(t,43.025,cue.light)
  if(!lamp)return
  at(718,170)
  fade(lamp)
  ellipse(0,0,14,55,yellow)
  poly([[0,-59],[2600,-1760],[2600,1700],[0,59]],grad(0,0,1106,0,cream,'#fffaaeaf','#ffe64e66'))
  seq(36,i=>{
    const d=fract(t*.77+hash(57+i)),a=hash(i+44)-.5
    poly([[0,40*a],[2000,2120*a],[2000,2140*a]],'#ffffea39')
    circle(860*d,(1050*d+65)*a,1+hash(i+73)*4,cream)
  })
  const flare=c.createRadialGradient(0,0,15,0,0,277)
  flare.addColorStop(0,'#ffffb3cb');flare.addColorStop(1,'#ffec5300')
  circle(0,0,277,flare)
  glint(0,0,67+62*pulse(t,43,.37),cream,9)
  end();end()
}
// The paw is constrained by its fingertip. Find the elbow at the
// intersection of the upper-arm and forearm arcs, then pin both links.
function switchArm(t,bob){
  const wind=pulse(t,42.27,.45)
  const age=t-hitTime(42750)
  const hit=smooth(age,-.22,-.018),recoil=ease(age,.055,.46)
  const tipX=900-126*(1-hit)-97*recoil
  const tipY=819+9*pulse(age,-.033,.101)-39*(1-hit)-142*wind-91*recoil
  const a=-18*wind-10*recoil,scale=.65
  const wx=tipX-(cos(a*rad)*324-sin(a*rad)*180)*scale
  const wy=tipY-(sin(a*rad)*324+cos(a*rad)*180)*scale
  const sx=196,sy=729+bob
  const d=hypot(wx-sx,wy-sy),r=(292**2-267**2+d*d)/(2*d),h=sqrt(max(0,292**2-r*r))
  const ex=sx+((wx-sx)*r-(wy-sy)*h)/d,ey=sy+((wy-sy)*r+(wx-sx)*h)/d
  piston(sx,sy,ex,ey,.74)
  piston(ex,ey,wx,wy,.63)
  circle(ex,ey,41,black,cream,5);circle(ex,ey,29,scarlet,black,4)
  line(ex-13,ey+8,ex+13,ey-8,black,6)
  sprite('hand',wx,wy,416*scale,a,.16,.37)
  // Radiate outwards from the contact, leaving the finger visible.
  if(age>=0&&age<.218){
    const u=ease(age,0,.218)
    at(900,822)
    seq(11,i=>{
      const a=i*29-48
      const d=(31+44*hash(41+i))*u
      const h=4*(1-u),l=(1-u)*30
      at(0,0,a)
      poly([[d,-h],[d+l+8,0],[d,h]],i%2?cream:yellow,black,2*(1-u))
      end()
    })
    end()
  }
  glint(tipX+7,tipY,28*pulse(age,-.034,.137),cream,30)
}
function projectionist(t){
  const on=t-hitTime(42750)
  const fire=smooth(t,43.025,cue.light)
  const pop=contactAt(t,'kick',.27)
  const bob=sin(t*12)*7-15*pulse(t,42.38,.36)+19*pulse(t,42.71,.26)
  const scroll=smooth(t,cue.light,cue.split)
  const move=2100*scroll
  const z=1.05-.05*ease(t,41.9,42.63)
  rect(0,0,W,H,'#211d26')
  at(1210-move*.35,400)
  sunburst(0,0,t,'#32262c',22)
  dots(-2140,-566,3700,1343,'#fec37b26',13,2.4)
  fan(0,0,610,1750,t,black,162,1.1,1.2)
  for(let i=0;i<4;i++){
    at(-1220+i*62,-520,5*i)
    curve('M0 0 Q350 900 1380 0',null,black,21)
    curve('M0 0 Q350 900 1380 0',null,i%2?scarlet:'#b5845d',8)
    end()
  }
  end()
  at(960-move,540,0,z)
  c.translate(-960,-540)
  // The desk, collar and hand sit at separate depths.
  const recoil=ease(on,0,.4)
  at(395-move*.12,646)
  sprite('scarf',-135,-39+bob,632,-9+sin(t*7)*9,.94,.45,312)
  sprite('torso',-39,421,510,2*sin(t*5),.5,1,527-bob)
  at(12+38*pulse(t,42.48,.5)-28*recoil,-14+bob,8-15*recoil+3*sin(t*9),1.25)
  c.translate(-299,-488)
  helmet(t-42.2,smooth(t,42.73,42.91),1-.76*recoil,1-.94*pulse(t,42.68,.17))
  if(fire>0){
    fade(.75*fire)
    at(364,355,3);ellipse(0,0,155,113);clip()
    poly([[-91,78],[204,5],[188,107]],'#fffcd355')
    end();end();end()
  }
  end();end()
  rect(-130,949,2900,300,'#b58661')
  line(-120,945,2650,945,black,11)
  seq(28,i=>{
    const x=hash(i+21)*2127,y=955+hash(i)*150
    line(x-208,y,x+94,y-6,black,.7+hash(i+17)*2.1)
  })
  ellipse(1120,955,438,32,'#140f0bd3')
  at(784,447-pop*2,0,1.15)
  projectorBody(t)
  end()
  switchArm(t,bob)
  at(197,1103,6)
  sprite('reel',0,0,502,3)
  end()
  if(on>-.012){
    splash(1029,624,.89*ease(on,-.012,.12),black,31)
    word('CLICK!',1026,624,100,yellow,{age:on+.012,rate:.008,r:-10,edge:cream,track:11,width:392})
  }
  end()
  if(scroll>0){
    at(2100-move,0)
    rect(-9,0,W+9,H,black)
    cover(clips[4],0,0,W,H)
    filmEdges(t)
    fade((1-scroll)*.6);rect(0,0,W,H,cream);end()
    end()
    fade(sinpi(scroll))
    fan(1337,532,479,2351,t,cream,165,.85,1.55)
    end()
  }
  flash(t,cue.light,.18,.39)
}
