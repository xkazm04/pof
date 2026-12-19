'use strict'
// A punch knocks white out of the page, then the flakes slow down into snow.
// A six-branched snow crystal, printed twice like a cut-paper silhouette.
function snowCrystal(x,y,theta,size,outline=true){
  if(size<1.6)return
  at(x,y,theta,size/100)
  const branch='M-5 5L-5 -24 -22 -33 -30 -30 -27 -40 -37 -48 -25 -47 -20 -42 -5 -36 -5 -56 -28 -75 -27 -82 -19 -81 -5 -69 -5 -89 0 -99 5 -89 5 -69 19 -81 27 -82 28 -75 5 -56 5 -36 20 -42 25 -47 37 -48 27 -40 30 -30 22 -33 5 -24 5 5Z'
  if(outline){
    at(1.6,2.4)
    for(let i=0;i<6;i++){curve(branch,'#152131','#152131',5.3);c.rotate(PI/3)}
    end()
  }
  for(let i=0;i<6;i++){
    curve(branch,outline?'#a1e2fa':cream)
    if(outline)poly([[-3,0],[-4,-84],[0,-96],[0,2]],cream)
    c.rotate(PI/3)
  }
  if(outline)glint(0,0,29,cream,29)
  end()
}
function snowfall(t){
  if(t<-.32||t>1.55)return
  const punch=ease(t,-.10,.075)
  const release=ease(t,.063,.563)
  const fx=548+253*punch+411*release
  const fy=804-164*punch-366*release+428*max(t,0)**2
  const bloom=smooth(t,-.107,.023)*(1-smooth(t,.028,.235))
  if(bloom>0){
    at(fx,fy,-9,bloom)
    burst(0,0,4700,3600,cream,12,23)
    end()
    fade(bloom**2)
    rect(0,0,W,H,cream)
    fan(fx,fy,352,2370,t,'#10396869',186,.98,1.3)
    end()
  }
  seq(184,i=>{
    const d=hash(i+418),a=hash(i+93)*TAU
    const u=unit(t+.105-d*.095,0,.98+d*.76)
    if(!u||u===1)return
    const distance=ease(u,0,.48)*(244+1337*hash(i+21))
    const x=548+cos(a)*distance+t*36
    const y=788+sin(a)*distance+u*u*368
    fade(1-smooth(u,.41,.98))
    if(i%13===1)snowCrystal(x,y,i*32+t*48,(22+d*25)*(1-u),false)
    else if(i%3===0)glint(x,y,(16*d+7)*(1-u),cream,t*58)
    else circle(x,y,1+(1-u)*(4+d*12),cream)
    end()
  })
  if(t>-.1&&t<.81){
    const r=371*punch*(1-release)+33*sinpi(unit(t,.08,.81))
    snowCrystal(fx,fy,-14+109*t,r)
  }
}
function ticket(t){
  const u=back(t,.75,1.08),out=smooth(t,4.24,4.9)
  if(u<=0||out>=1)return
  at(1502+(1-u)*1050+out*960,150-41*(1-u)-58*out,2-12*(1-u)+11*out,.853)
  at(12,13);box(-423,-116,846,232,9,black);end()
  box(-423,-116,846,232,9,cream,black,7)
  box(-406,-100,811,200,4,null,black,2)
  rect(-399,9,651,82,yellow)
  dots(-400,-99,653,102,'#caaa6d3b',10,1.5)
  rect(-399,-93,652,97,black)
  label('THE LAST SEAT HOME',-75,-46,71,cream,'Press',.062,604)
  label('One agent · About 12 hours',-76,50,45,black,'Grotesk',.003,616)
  seq(14,i=>line(269,-103+i*15,269,-96+i*15,black,3))
  for(const s of [-1,1])circle(269,116*s,15,black)
  at(335,0,7*sin(t*4))
  circle(0,0,53,scarlet,black,5)
  curve('M0 -43 -28 6 -4 3 -13 45 30 -9 5 -6 21 -43Z',yellow,black,4)
  end()
  if(t>1.78){
    const punch=back(t,1.78,1.96)
    at(330,4,0,punch)
    circle(0,0,32,black,cream,6)
    curve('M-16 -2 -5 11 19 -15',null,yellow,9);end()
    sparks(330,0,t-1.78,.52,yellow,23)
  }
  end()
}
function platform(t){
  cover(clips[5],0,0,W,H)
  ticket(t)
}
// The coach travels right to left. Each window has its own local time,
// zero at the centre of the frame, so the gestures read as a cascade.
function passenger(i,cx,t,carX){
  const key=['scope','read','watch','flip','cheer','point'][i]
  const im=art[key],u=(960-carX-(cx-1086)*2.44*cos(-4.2*rad))/2100
  const w=[208,178,180,210,177,153][i]
  const land=pulse(u,-.28,.64)
  at(-12+sin(7*t)*8,28+7*sin(t*12+i)-land*(i===4?15:5),cos(i+t*10)*6,w/im.width)
  c.translate(-im.width/2,-im.height/2)
  if(i===0){
    c.drawImage(im,0,0)
    // Glass comes forward and picks up a moving train-window reflection.
    at(389,151,1-7*land,1+.11*land)
    circle(0,0,98);clip()
    c.drawImage(im,-389,-151)
    const x=mix(-173,150,smooth(u,-.41,.2))
    poly([[x-81,98],[x-49,98],[x+65,-98],[x+32,-98]],'#fff9e887')
    end()
    glint(44,-59,37*pulse(u,-.27,.53),cream,12)
    end()
  }else if(i===1){
    c.drawImage(im,0,0)
    // One leaf turns about the crease in the book.
    const flip=smooth(u,-.4,.33)
    const dx=mix(87,-93,flip),dy=-43-46*sinpi(flip)
    const pts=[[294,279],[294+dx*.61,276+dy*.82],[294+dx,277+dy],[271+dx,360+dy],[259,357]]
    poly(pts,cream,black,4)
    for(let k=0;k<4;k++)line(289-k*5,290+k*13,282-k*4+.81*dx,290+k*13+dy*.89,black,2)
  }else if(i===2){
    c.drawImage(im,0,0)
    at(375,167)
    circle(0,0,45,cream)
    at(0,0,-103+220*smooth(u,-.52,.47))
    line(0,11,0,-43,black,6)
    circle(0,0,7,scarlet,black,3)
    end()
    glint(48,-45,27*pulse(u,-.06,.51),cream,11)
    end()
  }else if(i===3){
    const sheets=['M284 11H392L388 80 350 107 286 81Z','M359 126L415 60 486 109 433 185Z','M424 187L501 149 515 269 404 276Z']
    fixedPlate(key,sheets.join(''))
    sheets.forEach((cut,j)=>{
      const q=smooth(u,-.57+.1*j,.32+.1*j)
      at(-43+83*q,54-141*q)
      joint(key,cut,379,135,(q-.46)*41)
      end()
    })
  }else if(i===4){
    fixedPlate(key,'M58 31H154L157 103 129 131 70 111ZM350 32H433V132L396 134 357 108 354 91Z')
    joint(key,'M58 30H154L159 109 138 139 71 116Z',144,114,10-28*land)
    joint(key,'M351 32H433V138L387 143 351 115 353 96Z',378,117,-9+27*land)
    glint(58,54,30*land,yellow,-15)
  }else{
    fixedPlate(key,'M333 0H451V105L395 158 354 121 334 54Z')
    joint(key,'M333 0H451V105L380 171 344 138 338 86Z',373,120,14*sin(u*8.2))
    glint(366,10,35*pulse(u,-.24,.49),cream)
  }
  end()
}
function express(t){
  if(t<-.81||t>.81)return
  const d=t/.81
  // The lens is level with the six compartments. Small bobs are out of
  // phase with the suspension. Glass reflections stay in camera space.
  const x=960-(.79*d+.21*d*d*d)*3860
  at(x,575+4*sin(44*t),-4.2,2.44)
  c.translate(-1086,-303)
  sprite('express',0,0,2172,0,0,0)
  ;[384,669,953,1240,1526,1814].forEach((cx,i)=>{
    at(cx,305)
    box(-103,-68,205,136,9,i%2?yellow:scarlet);clip()
    sunburst(18,55,2*t,'#fffae34a',14,230)
    dots(-110,-80,220,165,'#23150a59',5,1.1)
    passenger(i,cx,t,x)
    const shift=fract(t*3+i*.2)*370-186
    poly([[shift,68],[shift+45,68],[shift+104,-68],[shift+61,-68]],'#fff9e854')
    poly([[shift-23,68],[shift-9,68],[shift+50,-68],[shift+35,-68]],'#fff9e854')
    end();end()
  })
  end()
  for(let i=0;i<42;i++){
    const y=hash(i+78)*1188-60
    if(y>299&&y<876)continue
    const px=x-2900+hash(i+492)*5780
    const w=260+hash(i+157)*780
    poly([[px-w,y+39],[px,y-5-hash(i)*5],[px+w*.38,y-14]],i%4?'#fff9e7bc':black)
  }
}
