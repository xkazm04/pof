'use strict'
// Mechanical gestures on the *illustrated* sheets only. Both settle into
// register before the dry brush exposes the real still.
const bellOutline=new Path2D('M115 -8L116 99Q53 157 74 190L77 218Q109 320 80 385L50 460Q26 552 120 546L261 524Q305 554 349 508Q564 472 553 405Q552 376 493 350L445 292Q407 226 396 145Q400 90 325 68L317 -8Z')
function bellSwing(age,grey){
  const u=unit(age,2.52,4.14)
  if(u===0||u===1)return
  const theta=10*sinpi(u)**.75*cos((age-3)*TAU/1.18)
  at(370,0,0,.5)
  // Hide the old silhouette with the arch behind the bell. Reflections
  // on the clapper and arcs in the nave answer each extreme of the swing.
  c.fillStyle=black;c.fill(bellOutline)
  at(231,9,theta)
  c.translate(-231,-9)
  c.save();c.clip(bellOutline)
  c.drawImage(art.abbeyFlats,-740,0,3344,1882)
  c.restore()
  if(!grey){
    const glow=pulse(age,2.93,.36)+pulse(age,3.52,.38)
    glint(311,477,84*glow,cream,29)
    glint(319,468,60*glow,cream,62)
  }
  end()
  if(!grey){
    for(let i=0;i<2;i++){
      const q=unit(age,2.98+i*.55,3.57+i*.55)
      if(!q||q>=1)continue
      const w=175+718*ease(q),h=44+75*ease(q)
      const spin=q*2.7
      fade(sinpi(q**.65))
      for(let j=0;j<3;j++){
        const a=spin+j*TAU/3
        c.beginPath()
        c.ellipse(310,542,w,h,-.024,a,a+1.62)
        finish(null,j===1?cream:yellow,13*(1-q)+2)
        glint(310+w*cos(a+1.62),542+h*sin(a+1.62)-.024*w*cos(a+1.62),36,cream)
      }
      end()
    }
  }
  end()
}
const ram=new Path2D('M32 122L329 89 340 76 351 78 374 74 390 74 400 80 Q433 72 430 101 L435 117 435 145 432 154Q439 181 401 186 L377 190 342 181 57 220 36 221Z')
const travelSlot=new Path2D('M51 118 Q69 167 57 222 L345 186 373 194 415 185 434 168 436 119 431 87 414 77 395 77 382 72 336 75 325 87Z')
function pistonPunch(age,grey){
  if(age<2.91||age>4.25)return
  const coil=smooth(age,2.91,3.57)-smooth(age,3.75,3.90)
  const dx=-212*coil
  at(670,300)
  if(coil>0){
    c.save();c.clip(travelSlot)
    // The diamond wire mesh continues behind the telescoping shaft.
    rect(33,65,412,174,black)
    c.beginPath()
    for(let j=-13;j<65;j++){
      const x=j*9.89
      c.moveTo(x,65);c.lineTo(x+136,232)
      c.moveTo(x,65);c.lineTo(x-136,232)
    }
    finish(null,'#ffe9b6',1.42)
    rect(236,19,19,231,cream);rect(240,22,10,218,black)
    seq(15,j=>{
      const y=95+hash(j+27)*134
      const x=339+dx+hash(j+5)*163
      poly([[x-110,y+10],[x+10,y-2],[x,y+1]],j%3===0?yellow:cream)
    })
    at(dx,-dx*.111)
    c.clip(ram)
    c.drawImage(art.ringFlats,-670,-300)
    end();end()
  }
  const impact=pulse(age,3.86,.39)
  if(!grey&&impact>.005){
    at(426,121,-10,impact)
    seq(25,i=>{
      const a=i/25*TAU,d=40+hash(101+i)*125
      at(0,0,a/rad)
      poly([[28,2],[d,0],[32,-8]],i%2?yellow:cream,black,1.3)
      end()
    })
    glint(0,0,78,cream,19);glint(0,0,61,yellow,-9)
    end()
  }
  end()
}
