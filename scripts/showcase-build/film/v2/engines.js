'use strict'
// The three game worlds that unfold above the maker.
function charge(t,entry){
  const gait=t*6.2
  const lift=sin(gait)+.26*cos(gait*2)
  at(232-79*(1-entry)+9*sin(t*1.6),278-11*lift,-4+1.6*sin(gait-.4),.49)
  c.translate(-455,-502)
  const flag='M286 10H442V98H344L284 68Z'
  const trunk='M545 24H806L784 215 718 333 653 213 545 163Z'
  fixedPlate('mammoth',flag+trunk)
  joint('mammoth','M278 10H442V98H344L278 71Z',282,52,5*sin(12*t)+2*cos(19*t))
  // Bend at the base of the trunk, clear of the tusks.
  joint('mammoth','M545 23H806L784 215 711 338 675 317 623 211 545 163Z',
    678,268,5.6*sin(gait-1.6)+8.7*pulse(t,1.3,1.12)-4.5*pulse(t,5.41,.7))
  const whiff=pulse(t,1.53,.61)+pulse(t,5.17,.65)
  if(whiff>0){
    for(let i=0;i<3;i++){
      at(536,120,23*(i-1),whiff)
      poly([[-15,0],[-66-i*11,-10],[-71-i*12,8]],yellow,black,4)
      end()
    }
  }
  end()
}
function flame(x,y,scale,t,angle){
  const q=(1+.106*sin(35*t)+.06*cos(17*t)+.13*pulse(t,1.9,.51))*scale*.84
  at(x,y,angle,q,scale)
  // Outer ragged envelope, hot core and the short exhaust diamonds.
  curve('M4 -22L111 -23 81 -15 201 -10 171 -6 304 0 142 6 172 13 109 14 150 22 4 22Z','#ff6510')
  curve('M-13 -21L187 -7 166 -4 284 0 93 9 132 17 -12 19 Q-32 -6 -13 -21Z',yellow)
  curve('M-19 -14Q45 -16 111 -4L221 0 66 8 95 11 -17 14 Q-42 -1 -19 -14Z',cream)
  seq(13,i=>{
    const f=fract(t*1.87+i*.351)
    const y=hash(i+515)*134-67
    if(abs(y)<14)return
    at(52+f*334,y,0,sinpi(f))
    poly([[0,-3],[72,1],[-1,3]],i%3?cream:scarlet)
    end()
  })
  end()
}
function rocket(t,entry){
  const punch=pulse(t,1.59,.78)+.62*pulse(t,4.35,.67)+.39*pulse(t,7.77,.68)
  at((entry-1)*218,198*(1-entry),0,531/726)
  c.translate(-363,-302)
  const arm='M499 20L543 10H726V200L541 201 508 160 540 73Z'
  if(entry<.12){
    smallPrint('mech',363,302.5,726,0)
  }else{
    fixedPlate('mech',arm)
    // The fist moves towards camera around the recessed elbow bearing.
    joint('mech','M500 10H726V205L539 200 502 189 478 163 498 110 526 76 510 69Z',
      501,158,3*sin(t*3)-4*punch,1+.091*punch)
  }
  flame(150,451,.9,t,132)
  flame(314,421,.67,t+.15,136)
  glint(430,104,27*pulse(t,2.25,.78)+17*pulse(t,7.63,.66),yellow,11)
  end()
}
function hub(x,y,w,h,ang,t){
  // Conjugating a rotation by the wheel ellipse keeps the rim circular
  // in perspective. A small fixed glint stays on the upper edge.
  at(x,y,ang,w/h,1)
  circle(0,0,h,null)
  clip()
  c.rotate(-t*7.7)
  c.scale(h/w,1)
  c.rotate(-ang*rad)
  c.drawImage(art.buggy,-x,-y)
  end();end()
  at(x,y,ang,w/h,1)
  c.beginPath();c.arc(0,0,h+3,-2.62,-1.34);finish(null,cream,3.8)
  end()
}
function motor(t,entry){
  const bump=sin(8*t)+.41*sin(17*t)
  at(893+16*cos(t*2.7)+(1-entry)*426,577+9*bump,-17+1.4*sin(6*t),.59)
  c.translate(-433,-257)
  c.drawImage(art.buggy,0,0)
  hub(605,361,27,73,4,t)
  hub(829,271,11,45,2,t*1.16)
  const flare=pulse(t,2.87,.55)+.73*pulse(t,5.66,.47)+.48*pulse(t,8.24,.6)
  glint(345,273,66*flare,cream,-9)
  glint(191,243,38*flare,cream,-9)
  seq(18,i=>{
    const f=fract(t*1.35+hash(i+207))
    at(577+428*f,472+53*f*f+sinpi(f)*(hash(i+31)-.6)*124,hash(i+55)*21,sinpi(f))
    poly([[0,-3],[-37,0],[0,3]],i%2?yellow:cream)
    end()
  })
  end()
}
