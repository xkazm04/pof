'use strict'
// A split page has one continuous piece of footage behind it. The tear and
// the two coloured registration lines follow the same seeded edge.
function splitEdge(x,lean){
  const edge=[]
  seq(184,i=>{
    const y=i*6-7
    edge.push([x+(540-y)*lean+12*(hash(i+55)-.5)+sin(y*1.039)*2+hash(i+9)**11*22,y])
  })
  return edge
}
function comparison(t,mode=0){
  const enter=smooth(t,0,.49),leave=smooth(t,6.42,7.16)
  const q=enter*(1-leave)
  const split=mix(-192,981+29*sin(t*.9),q),lean=mode?-.121:.142
  const edge=splitEdge(split,lean)
  const v=clips[mode?2:7]
  const z=1+q*(mode?-.202:-.11)
  const cx=W*.5+q*(mode?478:485),cy=H*.5+(mode?0:-34)*q
  if(q>.001){
    rect(0,0,W,H,black)
    // slightly overscan the long edges while allowing room for the nameplates
    dots(0,0,W,H,'#fffada22',10,2.4)
  }
  c.drawImage(v,cx-W*z*.5,cy-H*z*.5,W*z,H*z)
  if(q>.01){
    // Paper along the outer edges of the live panel.
    const ty=cy-H*z*.5,by=cy+H*z*.5
    poly([[700,ty-2],[W,ty-6],[W,ty+7],[700,ty+1]],cream)
    poly([[700,by-2],[W,by-6],[W,by+5],[700,by+5]],cream)
    poly([[-200,-20],...edge,[-200,H+20]],paper)
    clip()
    const frameH=mode?783:902
    const scale=frameH/941*(1+.10*(1-smooth(t,0,3.8))+.035*smooth(t,4.1,6.3))
    const dx=mode?841:744
    const dy=mode?474:442
    const planeY=mode?543:469
    at(486-(1-q)*1188+sin(t*.94)*26,planeY,0,scale)
    c.translate(-dx,-dy)
    proof(t,mode)
    end()
    const y1=planeY-dy*scale,y2=y1+941*scale
    rect(0,0,1200,max(0,y1),paper)
    rect(0,y2,1200,H,paper)
    line(0,y2,1200,y2-5,black,8);line(0,y1,1200,y1-5,black,8)
    dots(0,y2+4,1200,220,'#2e210e46',9,2.1)
    if(y1>0)dots(0,0,1200,y1,'#2e210e46',9,2.1)
    end()
    poly(edge,null,black,39,false);poly(edge,null,cream,21,false)
    at(6,0);poly(edge,null,mode?scarlet:yellow,7,false);end()
  }
  if(mode){
    at(0,-201*(1-q))
    tag('LAST EVENING',367,115,594,121,yellow,{age:t-.15,r:-3,size:86})
    tag('THIS MORNING',1543,114,618,123,scarlet,{age:t-.38,r:2.2,size:85,col:cream})
    end()
    const hit=3.9
    if(t>hit&&t<hit+.86){
      const k=back(t,hit,hit+.18)*(1-smooth(t,hit+.57,hit+.86))
      at(1512,301,-10,k)
      burst(0,0,555,294,yellow,4,14)
      word('KLANG!',0,-3,79,cream,{width:354,r:1})
      end()
      sparks(1476,327,t-hit,.95,cream)
    }
    if(t>4.22){
      at(934,943+(1-q)*365,-2)
      swash(0,27,1584,190,t-4.17,black,-1)
      word('BETTER BY MORNING.',0,-12,120,yellow,{age:t-4.26,width:1360,edge:black,r:-1})
      end()
    }
  }else{
    at(0,(1-q)*331)
    tag('ONE APPROVED PICTURE',475,944,792,128,yellow,{age:t-.08,size:82,r:-2.7})
    tag('A PLAYABLE GAME',1461,943,729,132,scarlet,{age:t-.52,col:cream,r:-2,size:89})
    if(t>.76){
      at(976,929+9*sin(6*t),-5,back(t,.76,1))
      curve('M-91 -6Q-30 -27 36 -20L31 -58 120 3 26 62 32 22Q-42 17 -98 44Z',cream,black,12)
      end()
    }
    end()
  }
  if(t<.42||t>6.8){
    const r=mode?1:0
    const age=t<1?t:7.2-t
    if(!r)fan(960,540,545+age*2240,2250,t,'#fff9e591',178,.52,1.3)
  }
  flash(t,0,.13,.61)
  if(mode)fightCard(t)
}
// Red corners echo the ring. The screw heads turn when the plate stops.
function fightCard(t){
  if(t<.647||t>3.90)return
  const stop=back(t,.647,1.004),out=smooth(t,3.50,3.90)
  at(494-1014*(1-stop)+389*out,972+242*out,1.65-8*(1-stop)-7*out)
  const rim=[[-395,-64],[394,-64],[417,-40],[417,44],[396,64],[-394,64],[-417,38],[-417,-43]]
  at(8,9);poly(rim,black,black,6);end()
  poly(rim,cream,black,8);clip()
  dots(-425,-74,970,155,'#ab75462c',11,2.4)
  for(const s of [-1,1]){
    at(0,0,0,s,1)
    poly([[364,-70],[421,-69],[428,68],[322,68]],scarlet,black,4)
    line(348,-88,294,92,black,7)
    at(386,0,22+382*stop)
    circle(0,0,14,cream,black,4)
    line(-8,0,8,0,black,4)
    end();end()
  }
  label('KNUCKLEFALL LEAGUE',0,1,69,black,'Press',.077,600)
  end();end()
}
