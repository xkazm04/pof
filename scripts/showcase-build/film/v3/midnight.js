'use strict'
// Two pencils work in counterpoint. All paths are picked in the half-size
// storyboard (836 x 470), including the brows and the rims of the glasses.
const dates=[
  [
    ['M41 270Q35 222 80 192L117 177L143 183L130 218L179 177L165 146Q155 130 150 122',0,.32],
    ['M150 123C125 58 200 4 256 38Q295 59 279 102L261 72Q248 97 202 108L190 129Q152 103 181 149Q195 157 199 153Q201 179 231 181Q278 204 279 171L277 148L283 143L272 117',.35,.95],
    ['M222 124Q237 123 254 112Q239 123 229 128Q245 125 253 127',1,1.116],
    ['M268 116L275 111',1.151,1.195],
    ['M249 165Q259 165 274 154Q266 168 260 167',1.254,1.334],
    ['M281 176Q323 121 348 165Q365 198 350 231L327 238L311 270L253 297L219 308L170 307L136 337',1.37,1.73],
    ['M137 338L212 325L327 314L348 309Q334 275 339 234L376 235Q396 280 362 307L357 347L383 351L340 349',1.79,2.1]
  ],[
    ['M821 275L828 215Q825 165 785 162L746 166Q733 150 738 139L755 151Q773 143 769 135',.08,.46],
    ['M769 135Q781 88 743 88Q708 41 652 54Q612 58 602 120L617 159Q613 127 626 78L645 97Q688 116 693 147L664 170L623 146L627 132L621 123L626 109',.49,1.04],
    ['M641 108Q652 96 663 106Q654 102 646 112',1.08,1.174],
    ['M629 118Q632 122 626 127',1.203,1.26],
    ['M633 141Q647 141 661 135Q645 150 639 150',1.295,1.36],
    ['M633 150Q613 165 628 176L656 186L635 224Q664 214 668 234L680 198L720 236L721 266L724 236L766 193L726 286Q701 287 682 236L670 298L652 330',1.4,1.74],
    ['M649 335L547 340L537 337L571 317Q559 281 571 235L610 233Q623 278 595 305L592 349L614 354L565 351',1.8,2.1]
  ]
].map(series=>series.map(([d,start,lift])=>{
  const p=document.createElementNS('http://www.w3.org/2000/svg','path')
  p.setAttribute('d',d)
  return {p,path:new Path2D(d),start,lift,length:p.getTotalLength()}
}))
function pencils(t){
  at(0,0,0,2)
  fade((1-smooth(t,1.25,2.55))*.27)
  for(const [x,y,a,b] of [[225,112,71,81],[672,113,62,69],[437,308,34,32]]){
    const l=ease(t,-.21,.69)
    c.beginPath();c.ellipse(x,y,a,b,-.4,0,l*TAU)
    finish(null,'#bd4121',1.1)
    line(x-a*l*2,y+22,x+a*l*2,y-22,'#316689',.95)
    line(x-11,y-b*l*1.6,x+11,y+b*l*1.6,'#316689',.86)
  }
  for(let i=0;i<32;i++){
    const l=ease(t-.007*i,-.37,.7)
    line(i*31,0,i*31,490*l,'#316689',i%5?.4:.85)
    line(0,i*31,l*848,i*31,'#316689',i%5?.4:.85)
  }
  end()
  fade(.074+.23*smooth(t,.63,1.91))
  c.globalCompositeOperation='multiply'
  c.drawImage(art.midnightStudy,0,0,836,470.5)
  end()
  c.beginPath()
  const tips=[]
  for(const series of dates){
    let tip
    for(const stroke of series){
      const u=travel(stroke,t)
      if(!u){
        if(tip){
          const prev=series[series.indexOf(stroke)-1]
          const v=smooth(t,prev.lift,stroke.start)
          const b=stroke.p.getPointAtLength(0)
          tip={x:mix(tip.x,b.x,v),y:mix(tip.y,b.y,v)-15*sinpi(v),lift:sinpi(v)}
        }
        break
      }
      const length=stroke.length*u
      for(let d=0;d<length;d+=8){
        const {x,y}=stroke.p.getPointAtLength(d),r=15+11*hash(d)+16*clamp((length-d)/25)
        c.moveTo(x+r,y);c.arc(x,y,r,0,TAU)
      }
      tip=stroke.p.getPointAtLength(length)
    }
    tips.push(tip)
  }
  seq(108,i=>{
    const yy=5*i-26
    const start=.69+.47*hash(515+i)+abs(yy-210)*.00098
    const w=458*smooth(t,start,start+.96)
    if(!w)return
    c.moveTo(420-w,yy+.14*w)
    c.lineTo(420+w,yy-.14*w)
    c.lineTo(420+w+6,yy+11-.14*w)
    c.lineTo(420-w-11,yy+14+.14*w)
    c.closePath()
  })
  clip();c.globalCompositeOperation='multiply'
  for(let j=0;j<2;j++)c.drawImage(art.midnightStudy,0,0,836,470.5)
  end()
  for(let i=0;i<2;i++){
    const tip=tips[i]
    if(!tip)continue
    fade(1-smooth(t,1.24,2.48))
    for(const stroke of dates[i]){
      const u=travel(stroke,t)
      if(u<=0)continue
      c.setLineDash([u*stroke.length,stroke.length+2])
      c.strokeStyle='#2d252796';c.lineWidth=1.27;c.stroke(stroke.path)
    }
    end()
    const out=smooth(t,2.08,2.46)
    const s=back(t,i*.08,i*.08+.19)*(1-.68*out)
    if(out>=1||!s)continue
    const d=i?-1:1
    at(tip.x-291*out*d,tip.y+213*out,-3*cos(18*t+i)+4*sin(11*t),s*d,s)
    ellipse(-15,8+11*out+17*(tip.lift||0),27,5,'#482d1c3e')
    at(0,0,0,-1,1)
    sprite('pencil',0,0,218,206-14*out,486/495,318/327)
    end();end()
  }
  end()
}
function candleFlame(t,x,y,size){
  const bend=4*cos(t*17)+9*sin(t*8)
  const scale=1+.061*sin(t*23)-.045*cos(33*t)
  at(x,y,bend,size*scale,size*(1+.1*sin(t*17)))
  const glow=c.createRadialGradient(0,-29,0,0,-29,239)
  glow.addColorStop(0,'#fff37fcc');glow.addColorStop(.52,'#ffb53743');glow.addColorStop(1,'#ff6a1200')
  circle(0,-29,239,glow)
  at(0,-8,-bend*.66)
  curve('M0 5C-44 -2 -1 -43 -6 -115C-2 -87 21 -70 15 -47L23 -63Q44 -4 0 5',scarlet,'#812311',2)
  curve('M0 6C-31 -5 1 -42 1 -83C7 -51 43 -14 0 6',yellow)
  curve('M0 4Q-9 -16 7 -39Q19 -4 0 4',cream)
  end();end()
}
function ember(t){
  const a=t-cue.midnight
  if(a<-.315||a>2.2)return
  const settle=smooth(a,.85,1.915),lift=ease(a,-.313,.161)
  const x=mix(1426,994,settle),y=mix(376,715,settle)+926*(1-lift)-85*sinpi(settle)
  const glow=1-smooth(a,.94,1.788)
  fade(smooth(a,-.314,0)*glow)
  rect(0,0,W,H,'#15141c')
  dots(0,0,W,H,'#c147223b',13,3.8)
  const light=c.createRadialGradient(x,y,0,x,y,1009)
  light.addColorStop(0,'#ffdc7296');light.addColorStop(.44,'#cf401844');light.addColorStop(1,'#b21e0600')
  circle(x,y,1009,light)
  fan(x,y,474,1952,t,'#060507a1',164,1.17,.54)
  end()
  fade(1-smooth(a,1.53,2.12))
  at(x,y,3-4*settle,1.17-.935*settle)
  sprite('candle',0,0,520,0,269/520,11/504)
  candleFlame(t,-4,10,1.37)
  // Moving highlights follow the brass lip under the flame.
  at(-269,-11)
  const flare=.5+.4*sin(17*t)+.1*sin(33*t)
  glint(180+11*flare,311,10+11*flare,cream,34)
  glint(304+13*flare,423,12+8*flare,yellow,28)
  at(227,387,-3)
  fade(.18+.19*flare)
  ellipse(0,0,12+4*flare,47,'#ffa73a')
  end();end();end()
  end();end()
  if(a<0)return
  const away=smooth(a,1.106,1.668)
  at(-1260*away,-28*away,-3*away)
  word('BE ME',622,346,175,cream,{width:811,r:-5,age:a+.045,rate:.024,edge:black,track:13})
  word('TILL MIDNIGHT',623,567,153,yellow,{width:1114,r:-6,age:a-.085,rate:.018,track:9})
  swash(672,743,1046,72,a-.184,scarlet,-6)
  end()
}
function cityFire(t){
  // Separate filaments break the edge of the printed flame without
  // crossing the mullions. Reflections follow in the table lantern.
  at(0,0,0,2)
  box(408,1,132,110,0);clip()
  for(let i=0;i<39;i++){
    const f=fract(hash(130+i)+t*(.65+.46*hash(i+14)))
    const x=421+107*hash(i*41)+8*sin(9*f+i),y=105-83*f
    if(i%4){
      at(x,y,16+18*sin(i+t*10),sinpi(f)*(.41+.91*hash(i+17)))
      curve('M0 5C-6 2 -4 -6 -1 -11L0 -7L2 -21Q11 3 0 5',i%3?'#ffe613':scarlet)
      end()
    }else circle(x,y,2*sinpi(f),cream)
  }
  end()
  const pulse=.5+.3*sin(t*12)+.2*cos(t*32)
  glint(435,307,18+10*pulse,cream)
  const light=c.createRadialGradient(435,308,0,435,308,102)
  light.addColorStop(0,'#fffdd8cd');light.addColorStop(.4,'#ffc5495c');light.addColorStop(1,'#ffb83700')
  fade(.6+.4*pulse);circle(435,309,104,light);end()
  end()
}
// A clipping from the owner's notebook lands on the snare. Its corner
// curls up when the ink takes the page. The copy is a paraphrase.
function ownersNote(t){
  const age=t-hitTime(90390)
  if(age<-.219||age>1.47)return
  const settle=back(age,-.215,.104)
  const lift=smooth(t,91.29,91.91)
  const fly=smooth(t,91.39,91.806)
  const bend=82+74*lift+39*(1-settle)
  const angle=-2-5*lift+(1-settle)*9
  at(970-67*(1-settle)+1650*fly,911+316*(1-settle)-80*lift,angle,1-.08*(1-settle))
  const edge=[[543,-76],[541,76-bend],[541-bend,76],[168,79],[-570,74],[-564,-71],[-287,-77],[237,-74]]
  at(13,17+11*lift)
  poly(edge,'#241811e5',black,6)
  end()
  poly(edge,cream,black,7)
  clip()
  for(let i=0;i<5;i++)line(-595,-63+34*i,590,-69+34*i,'#38667c3c',1.8)
  for(const x of [-452,-447])line(x,-85,x-4,86,'#cb3f1b94',2)
  dots(-613,34,1216,83,'#986f4629',10,1.58)
  end()
  const fold=541-bend
  poly([[fold+2,74],[fold+7,80-bend],[542,76-bend]],
    grad(fold,72-bend,541,72,'#e1ba76','#ffebac',cream),black,5)
  line(fold+10,84-bend,537,72-bend,'#fffcef',4)
  at(3,-4,-.1)
  c.transform(1,0,-.074,1,0,0)
  label('THE OWNER LEFT A NOTE.',-12,-1,76,black,'Press',.058,858)
  end()
  const p=ease(age,.028,.48)
  if(p>0){
    box(-276,29,255*p,34,0);clip()
    curve('M-276 53 Q-226 31 -21 38 L-59 44 L-25 45 Q-190 42 -276 53Z',scarlet)
    end()
  }
  // Bent wire catches light along its top edge.
  at(-499,-32,7-4*settle)
  const wire='M-12 44 V-38 C-12 -70 30 -69 30 -38 V33 C30 77 -29 74 -29 40 V-40'
  for(const [w,col] of [[15,black],[8,'#92938c'],[3,cream]])curve(wire,null,col,w)
  end()
  end()
}
let blackPlate
function midnight(t){
  const age=t-89.286
  const enter=1-smooth(t,89.3,92.9)
  const show=smooth(t,92.99,93.94)
  at(960,540,-1.7*enter,(W/1672)*(1+.093*enter))
  c.translate(-836,-470.5)
  rect(-50,-50,1820,1090,cream)
  if(t<92.27)pencils(age)
  if(t>=91.26&&show<1){
    const ink=smooth(t,91.25,92.256),paint=smooth(t,91.72,92.977)
    if(!blackPlate){
      const b=surface(1672,941)
      b.filter='grayscale(100%) contrast(1.63)'
      b.drawImage(art.midnightFlats,0,0,1672,941)
      blackPlate=b.canvas
    }
    if(paint<1){
      inkPool(870,607,ink*1.12,18);clip()
      c.drawImage(blackPlate,0,0);end()
    }
    if(paint>0){
      inkPool(984,187,1.18*paint,68);clip()
      c.drawImage(art.midnightFlats,0,0,1672,941)
      cityFire(t)
      end()
    }
  }
  if(show>0){
    c.save()
    if(show<1){
      // Start the bristles above the trim. The top rail retracts here.
      c.translate(0,-54)
      rake(show+.022,true);clip()
      rect(0,54,1672,941,scarlet)
      end()
      rake(show,true);c.clip()
      c.translate(0,54)
    }
    // The print is 1672 by 941. Keep its rake mask but register the
    // revealed dialogue plate directly to the 1920 by 1080 camera.
    c.setTransform(density,0,0,density,0,0)
    cover(clips[6],0,0,W,H)
    end()
  }
  end()
  const unmask=smooth(t,93.08,93.96)
  if(unmask<1){
    stripRail(t,0,20-46*unmask,W,41)
    stripRail(t,0,H-20+46*unmask,W,41)
  }
  ownersNote(t)
  const done=smooth(t,93.48,93.977)
  if(done<1&&t>91.55){
    at(0,503*done)
    word('REBUILT OVERNIGHT',952,830,111,yellow,{age:t-hitTime(91720)+.103,rate:.014,track:11,width:1462,r:-3,weight:11})
    tag('AS ILLUSTRATED STILLS.',985,965,968,98,cream,{age:t-hitTime(92155)+.148,r:-2.3,size:69})
    end()
  }
}
