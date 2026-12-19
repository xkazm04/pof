'use strict'
// A split clock for the two halves of the hinged slate. Its impact is
// the splice itself. No visible timing outside the gap needs changing
// when another story replaces the countdown on the full timeline.
function clapper(t){
  let a
  if(t>cue.reserved-.48&&t<cue.reserved)a=t-cue.reserved
  else if(t>=cue.murder&&t<cue.murder+.61)a=t-cue.murder
  else return
  const enter=ease(a,-.42,-.071),out=smooth(a,.207,.599)
  const slam=1-smooth(a,-.19,0)
  const snap=pulse(a,0,.155)
  fade(smooth(a,-.148,-.031)*(1-smooth(a,.207,.421)))
  rect(0,0,W,H,black)
  end()
  at(975-(1-enter)*2216+528*out,622+357*(1-enter)-1588*out+38*snap,
    -4-(1-enter)*19+24*out,1.25+.08*snap+.11*out)
  at(-769,-224)
  box(-9,6,1558,625,22,black,black,26)
  box(0,0,1540,606,13,'#232327',cream,9)
  dots(0,0,1540,606,'#00000066',9,2.4)
  for(let i=0;i<230;i++){
    const x=hash(i+44)*1401,y=106+hash(i+67)*489
    line(x,y,x+hash(i)*142,y+17*(hash(i+134)-.5),'#fff9d913',2)
  }
  for(const y of [111,327,561])line(36,y,1497,y-6,cream,6)
  line(903,334,902,552,cream,6)
  label('A MURDER IN FOUR TAKES',770,219,159,cream,'Press',.067,1356)
  label('POOF!',477,445,109,yellow,'Press',.095)
  label('TAKE',1080,443,77,cream,'Press',.14)
  word('1',1327,436,115,cream,{r:1})
  function stripes(lower){
    box(0,-8,1540,117,6,black,black,16)
    box(0,-8,1540,117,6,black,cream,5);clip()
    for(let i=-1;i<10;i++){
      const x=i*188
      const spread=i<4?91:-91
      const dx=lower?spread:-spread
      poly([[x-dx/2,-13],[x-dx/2+92,-13],[x+dx/2+92,119],[x+dx/2,119]],cream)
    }
    end()
  }
  stripes(true)
  at(49,44,-18*slam-1.6*snap)
  c.translate(-49,-180)
  stripes(false)
  end()
  box(-7,-99,128,202,17,'#7b695a',black,9)
  for(const y of [-54,52]){
    circle(54,y,26,black,cream,3)
    circle(54,y,13,'#c9b698')
    line(48,y+4,61,y-8,black,4)
  }
  end()
  if(a>=0){
    sparks(549,-268,a,.84,yellow)
    word('CLAK!',389,-257,169,scarlet,{r:-12,edge:cream,track:9,weight:11})
  }
  end()
  flash(a,0,.13,.43)
}
// The studio key turns with the actor. Project the piece's profile
// onto the floor, then let the strike light travel across the ivory.
const bishopProfile=new Path2D('M26 491 L26 452 L48 421 Q33 395 58 384 L87 354 C56 340 153 240 100 226 Q74 214 103 193 L111 180 Q98 171 110 164 Q41 117 139 40 C91 -7 219 -7 174 39 Q269 110 209 162 Q220 171 210 181 L219 195 Q244 218 210 227 Q158 235 238 337 L235 358 L269 393 L264 422 L285 450 L285 491 Q191 511 26 491Z')
function chessProp(t,x,y,lift,impact,aim){
  const turn=-10*lift+3*pulse(impact,0,.225)
  const approach=.95+.05*smooth(impact,-.325,0)
  const spread=1.13-.29*lift
  const glimmer=pulse(t,cue.bishop-.277,.59)
  at(x,707)
  ellipse(0,0,316,30,'#ffecac57')
  at(0,0,0,spread,-.49-.094*glimmer)
  c.transform(1,0,-.49+.00081*aim,1,0,0)
  c.translate(0,y-713)
  c.rotate(turn*rad)
  c.scale(275/320,275/320)
  c.translate(-160,-502)
  c.fillStyle='#130d16b3'
  c.fill(bishopProfile)
  end()
  ellipse(0,0,149-46*lift,20-11*lift,'#100d10da')
  const roll=unit(impact,0,.294)
  if(roll>0&&roll<1){
    fade(1-smooth(roll,.12,1))
    ellipse(0,0,123+191*ease(roll),22+39*ease(roll),null,cream,6)
    ellipse(0,0,118+139*ease(roll),20+31*ease(roll),null,'#ffe377',3)
    end()
  }
  end()
  at(x,y,turn,275*approach/320)
  c.translate(-160,-502)
  sprite('bishop',0,0,320,0,0,0)
  if(glimmer>0){
    c.save()
    c.clip(bishopProfile)
    const u=smooth(t,cue.bishop-.277,cue.bishop+.313)
    at(-158+637*u,235,17)
    box(-60,-355,112,720,0,grad(-60,0,52,0,'#fffada00','#fffddbb0','#fffada00'))
    line(8,-355,8,355,'#ffffeec7',7)
    line(22,-355,22,355,'#ffffdbad',2)
    end();end()
    glint(220,192,50*glimmer,cream,18)
  }
  glint(116,84,62*pulse(impact,.24,.46),cream,30)
  end()
}
// A spotlight swings across the set. A chess piece on its own checkered
// floor mirrors the bishop on the right, with a much longer cast shadow.
function evidence(t,k){
  at(-964*(1-k),0)
  const floorY=677
  poly([[-120,-46],[829,-42],[678,1124],[-147,1153]],'#292129',black,15);clip()
  dots(-117,-119,973,1274,'#0e071372',11,3.8)
  const aim=141-328*ease(t,84.6,85.7)+41*sin(t*4)
  poly([[aim+227,-33],[aim+508,-33],[1053,871],[-88,871]],grad(0,0,0,793,'#fcedbb77','#f7eaad'))
  for(let i=0;i<64;i++){
    const x=hash(i+88)*962,y=1150*fract(hash(i)*.97+.16*t)
    circle(x,y,1+3.1*hash(i+36),'#fff1c775')
  }
  const impact=t-hitTime(85655)
  const lift=sinpi((impact+.51)/.51)
  const px=338-442*(1-ease(impact,-.68,0))
  const py=713-lift*62-11*pulse(impact,0,.15)
  at(0,floorY)
  rect(-80,0,1017,591,'#201c1a')
  let h=0
  for(let r=0;r<5;r++){
    const next=h+34*1.65**r,base=87+1.1*h,w=87+1.1*next
    for(let j=-13;j<14;j++){
      if((j+r)&1)continue
      poly([[370+j*base,h],[370+(j+1)*base,h],[370+(j+1)*w,next],[370+j*w,next]],'#cac0ae',black,2)
    }
    h=next
  }
  end()
  line(-44,676,959,676,black,7)
  chessProp(t,px,py,lift,impact,aim)
  if(impact>=0)sparks(px,716,impact,.72,cream,23)
  rect(0,712,832,410,grad(0,712,0,1043,'#15141c00','#15141cee'))
  end()
  line(829,-42,678,1124,cream,4)
  end()
}
function murder(t){
  const k=smooth(t,84.58,85.19)
  cover(clips[9],229*smooth(k,.42,1),0,W,H,.5,.5,1.076)
  if(k>0)evidence(t,k)
  filmEdges(t)
  const rot=-2+3.3*k
  filmTitle('A MURDER IN FOUR TAKES',t,cue.murder+.32,550-112*k,160,912-194*k,rot)
  tag('REAL CHESS RULES',396-855*smooth(t,85.11,85.58),934-26*k,578,91,cream,
    {age:t-hitTime(83705)+.35,r:-4,size:62})
  stopwatch(t,352,878,.858,'SLOWEST 5% OF FRAMES','36','16',
    hitTime(85655),hitTime(86400),cue.bishop,scarlet)
  if(t>=cue.bishop&&t<cue.bishop+.54){
    fade(.95*(1-smooth(t,cue.bishop,cue.bishop+.54)))
    fan(1280,604,611,2396,t,cream,124,.95,1.3)
    end()
    flash(t,cue.bishop,.14,.53)
  }
}
