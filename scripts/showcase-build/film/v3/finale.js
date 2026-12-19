'use strict'
// A dip of the nib ties the moving monitor glass to the maker's desk.
// Keep the ink trail locked to earlier positions of the nib. Shorter,
// broken strokes travel inside the core, like a dry brush skipping on paper.
const penArc=u=>[2350-u*3900,-19+1715*u+155*sin(PI*u*1.73)]
function inkTrail(p){
  const tail=1-smooth(p,.56,.73)
  if(!tail)return
  const stroke=(lo,hi,r,offset,col,seed)=>{
    lo=mix(p,lo,tail)
    hi=mix(p,hi,tail)
    r*=tail
    offset*=tail
    const a=[],b=[]
    for(let i=0;i<67;i++){
      const u=i/66
      const [x,y]=penArc(mix(lo,hi,u))
      const q=sinpi(u)**.44
      const d=q*r*(.91+.14*hash(i+seed))*(.33+u)
      const cy=y+offset*q
      a.push([x,cy-d])
      b.push([x,cy+d])
    }
    poly(a.concat(b.reverse()),col)
  }
  stroke(p-.49,p,104,4,black,20)
  stroke(p-.45,p,86,0,scarlet,8)
  for(let i=0;i<10;i++){
    const u=p-.09*hash(i+8)
    const sign=i%2?1:-1
    stroke(p-.29-.2*hash(i+330),u,3+hash(i+81)*9,sign*(62+hash(i+348)*77),i%4?scarlet:yellow,153+i)
  }
  stroke(p-.31,p,13,9,yellow,55)
}
function penRider(x,y,w,p,t){
  at(x,y,11-20*sinpi(p)+6*sin(8*t),w/art.cat.width)
  c.translate(-9,-1111)
  const scarf='M868 212L914 123 994 147 1060 0H1402V320L1191 333 1137 383 1032 377 972 360 914 378 848 414Z'
  const boot='M952 629L1016 624 1062 601 1199 592 1321 698 1310 941H970L962 766 914 720Q962 695 952 629Z'
  const sole='M639 862L650 848 Q694 844 718 811 Q763 804 781 750 Q826 757 858 788 L918 776 961 847 954 1122H590V901Z'
  const flap=-5.4*sin(15*t)+1.2*cos(28*t)
  const kick=sin(9*t+.8)
  // Underpaint the sockets behind the three moving pieces.
  curve('M954 660L1032 619 1101 656 1051 747 1007 728 958 710Z',black)
  curve('M656 845L739 765 820 738 853 791 774 830 685 887Z',black)
  joint('cat','M857 218L914 123 994 147 1060 0H1402V320L1191 333 1137 383 1032 377 975 359 904 382 841 429Z',882,327,flap)
  joint('cat','M942 636L1016 624 1062 601 1199 592 1321 698 1310 941H970L962 766 914 721Q947 690 942 636Z',948,674,11*kick)
  joint('cat','M639 862L650 848 Q694 844 718 811 Q763 804 781 744 Q832 751 864 786 L918 776 961 847 954 1122H590V901Z',792,789,-8*kick)
  fixedPlate('cat',scarf+boot+sole)
  glint(562,299,58*pulse(t,-.25,.42),cream,8)
  end()
}
function nibPass(t){
  if(t<-.93||t>.94)return
  const p=unit(t,-.91,.92)
  const crossing=smooth(t,-.48,.5)
  const [pathX,pathY]=penArc(p)
  const wave=mix(-2030,2240,crossing)
  // The ink is continuous at the cut, breaking into bristle marks at its edge.
  if(t>-.5&&t<.53){
    at(960,540,-29)
    const points=[]
    for(let i=0;i<220;i++){
      const x=-1370+i*13
      points.push([x,wave-1160+sin(x*.012)*62+hash(i+503)**4*169])
    }
    for(let i=219;i>=0;i--){
      const x=-1370+i*13
      points.push([x,wave+1160+sin(x*.013)*47-hash(i*16+392)**5*174])
    }
    poly(points,black)
    clip()
    dots(-1390,-1040,2800,2080,'#fffada22',16,3.8)
    fan(0,0,482,2383,t,'#faf1d32e',153,1,.67)
    end();end()
  }
  const w=1210*sinpi(p)**1.75
  if(w>1){
    inkTrail(p)
    splash(pathX,pathY,w/833,scarlet,232)
    sparks(pathX+530,pathY-413,t+.55,2.4,yellow,42)
    penRider(pathX,pathY,w,p,t)
    glint(pathX,pathY,71*pulse(t,-.36,.44)+34*pulse(t,.08,.23),yellow,9)
  }
}
// Eyelids retraced in the 788 x 1010 head plate. Two separate lids cover
// the irises under the fringe. The original brow stays fixed.
function eyes(t){
  const close=(start)=>smooth(t,start,start+.067)*(1-smooth(t,start+.113,start+.208))
  const k=max(close(.48),close(3.21),close(6.48),close(8.81))
  if(k>0){
    const fill=grad(445,373,445,437,'#cb9272','#f8d7b6','#fee7ce')
    const y=mix(370,431,k)
    curve('M395 420 Q435 387 471 381 Q515 374 531 408 L521 407 Q473 '+y+' 395 420Z',fill)
    curve('M397 419 Q461 '+(y-3)+' 521 '+(405+17*k)+' Q480 '+(y+12)+' 397 419Z',black)
    if(k>.85){
      curve('M392 418 Q448 381 498 380 Q517 382 529 414 L517 424 Q472 414 422 431 L397 423Z',fill)
      curve('M392 414 Q444 431 519 417 Q448 438 392 414Z',black)
      curve('M399 421 L419 421 410 429 434 423Z',black)
      curve('M432 406Q464 403 506 406',null,'#964925',1.8)
    }
    const yr=mix(374,424,k)
    curve('M606 409 Q632 369 660 391 L667 432 Q642 '+yr+' 606 409Z',fill)
    curve('M605 409 Q642 '+(yr-2)+' 669 '+(407+24*k)+' Q640 '+(yr+9)+' 605 409Z',black)
    if(k>.85){
      curve('M611 407Q634 377 656 393L666 432Q632 421 611 411Z',fill)
      curve('M607 411Q634 417 669 424Q650 429 607 411Z',black)
    }
  }
  const light=20*pulse(t,1.14,.6)+13*pulse(t,4.29,.57)
  glint(488,399,light,cream,14)
  glint(645,405,light*.75,cream,14)
}
// The gaze jumps from the keyboard to the first panel behind a blink.
function lookDown(t){
  if(t>.579)return
  const glance=(rim,x,y,w,dx,dy)=>{
    c.save()
    c.clip(new Path2D(rim))
    rect(x-58,y-25,100,51,grad(0,y-18,0,y+15,'#cb9d80',cream))
    at(x,y,0,w/18,1)
    c.translate(dx,dy)
    circle(0,0,17.5,grad(0,-8,0,17,black,'#914940'),black,2.4)
    circle(0,1,7,black)
    circle(-3,-6,3.8,cream)
    circle(-14,1,1.8,cream)
    end();end()
  }
  glance('M424 418 Q448 397 483 393 Q501 393 513 418 Q474 415 441 425Z',489,405,18,-7,8)
  glance('M613 414 Q626 398 648 400 Q659 404 662 428 Q641 422 623 423Z',645,413,12,-5,7)
}
function artistHead(t){
  const closed=1-smooth(t,.69,1.15)
  if(!closed){
    sprite('artist',0,0,788,0,0,0)
    return
  }
  // The lower contour pivots by the ear. Overlap the two pieces on
  // the cheek and in the hatching under the chin.
  curve('M502 751 L560 753 558 774 547 807 520 812Z',black)
  fixedPlate('artist','M366 668L492 690 587 692 703 682V766L604 771 560 773 530 763 485 750 374 703Z')
  joint('artist','M346 632L422 636 544 665 723 673V785L582 787 533 790 369 765Z',348,597,-4.2*closed)
}
// A quiet smile opens into the original expression on the first launch.
// Local coordinates are in the artist head drawing.
function expression(t){
  const u=smooth(t,.69,1.15)
  if(u>=1)return
  const q=mix(575,548,u),r=mix(583,541,u)
  const l=mix(534,502,u),h=mix(650,674,u)
  const center=mix(590,512,u)
  const y=mix(584,628,u)
  const top='M'+l+' '+q+' C'+(l+22)+' '+(center+4)+' '+(h-34)+' '+(center-7)+' '+h+' '+r
  const under='C'+(h-10*u)+' '+mix(582,572,u)+' '+(h-15*u)+' '+mix(582,613,u)+' '+(h-19*u)+' '+y+
    'Q'+mix(606,548,u)+' '+mix(592,645,u)+' '+l+' '+q+'Z'
  const d=top+under
  const o=smooth(1-u,0,.105)
  c.save()
  box(490,504,194,163,25,'#fee3c8')
  dots(495,508,184,158,'#9b4c202d',4,.82)
  const blackInk='#100805'
  if(u>.02)curve(d,blackInk,blackInk,2.4)
  c.save()
  c.clip(new Path2D(d))
  // Upper teeth, tongue, lower rim. The lips stay ink-black at the corners.
  c.translate(l,q)
  c.scale((h-l)/172,1)
  c.translate(-502,-548)
  if(u>.02)curve('M519 563Q515 '+(535+25*(1-u))+' 535 '+(524+46*(1-u))+' L636 479 657 528 Q665 542 656 '+(563+27*(1-u))+
    ' C629 '+(530+38*(1-u))+' 568 '+(535+40*(1-u))+' 552 '+(560+19*(1-u))+'L543 557 535 568 519 565Z',cream)
  c.restore()
  if(u>.39){
    c.save()
    c.clip(new Path2D(d))
    at(0,6*(1-u))
    curve('M528 599Q551 569 606 581Q656 586 645 632H521Z','#f97a6e')
    dots(525,576,142,55,'#1c09096f',4,.96)
    curve('M567 617Q614 610 654 621V638H566Z',cream,blackInk,1.1)
    end();c.restore()
  }
  curve(top,null,blackInk,3.8)
  if(u<.2)curve('M528 568 Q536 579 568 585 Q538 583 528 568Z',blackInk)
  const chin=y+22
  at(621,chin,2,.81+.19*u)
  seq(13,i=>line(-33+i*4,-1,i*4-22,3+hash(i+113)*7,'#672d25b8',1.22))
  end()
  if(o<1){
    fade(1-o)
    c.drawImage(art.artist,488,501,197,173,488,501,197,173)
    end()
  }
  end()
}
function accents(t,roll,x,y,angle,size){
  const starts=rolls[roll]
  if(t<starts[0]-.05||t>starts[2]+.32)return
  at(x,y,angle,size)
  for(let i=0;i<3;i++){
    const age=t-starts[i]
    if(age<-.045)continue
    const release=smooth(t-starts[2],.062+i*.02,.21+i*.032)
    const w=back(age,-.044,.067)*(1-release)
    if(w<.01)continue
    at(0,0,(i-1)*32-6*release)
    at(16+24*release,0,2,w*(i===1?1.26:1),w)
    const wedge='M0 0 L114 -23 L107 -6 L119 18 L86 12Z'
    curve(wedge,black,cream,17)
    curve(wedge,i===1||roll?scarlet:yellow,black,7)
    end();end()
  }
  end()
}
function maker(t){
  const turn=smooth(t,.54,1.43)
  const breath=5*sin(2.8*t)+2*sin(7*t)
  // Keyboard first, then the two hands. Only the lid is in front of them.
  at(239,696,0,.837)
  poly([[225,0],[877,0],[877,478],[0,478],[0,209]],null)
  clip();sprite('notebook',0,0,877,0,0,0);end();end()
  at(-37,617+breath*.35,-1,.797)
  const body=()=>sprite('hoodie',0,0,748,0,0,0)
  const keep=new Path2D('M0 0 H750 V322 H508 L466 390 468 418 361 433 349 548 H0Z')
  c.save();c.clip(keep);body();end()
  // The cut line runs inside the cuff. Hand-painted overlap keeps the
  // exposed side of the wrist closed as the fingers strike and rebound.
  const strike=cos(2*PI*t/.4)
  at(479,396,1.9*strike-.8)
  c.translate(-479,-396)
  curve('M464 424L472 391 540 381 608 422 638 452 605 445 560 452 508 441 464 449Z','#f6d4b8',black,2)
  const rear=new Path2D('M445 411L489 331 751 328 751 484 635 474 600 429 574 407 541 399 512 411 464 435Z')
  c.save();c.clip(rear);body();end();end()
  at(352,476,-2.14*strike+.1)
  c.translate(-352,-476)
  const near=new Path2D('M325 439L400 443 423 451 Q457 441 480 430 L540 401 581 416 605 441 631 495 560 540 317 530Z')
  c.save();c.clip(near);body();end();end()
  at(287+4*cos(2*t),84+breath,24*(1-turn)-3*turn+sin(2.2*t)*2.1-pulse(t,1,1)*5,.644)
  c.translate(-375,-875)
  artistHead(t)
  lookDown(t)
  eyes(t)
  expression(t)
  accents(t,0,769,368,-32,1.48)
  end()
  poly([[0,37],[175,65],[195,96],[210,88],[238,103],[294,115],[331,142],
    [350,126],[372,110],[398,99],[438,113],[490,182],[545,295],[390,383],
    [356,430],[205,447],[107,400],[15,423]],null)
  clip();body();end()
  end()
  at(239,696,0,.837)
  poly([[441,52],[875,0],[877,477],[306,477]],null)
  clip();sprite('notebook',0,0,877,0,0,0);end();end()
}
function raysBehind(t,col){
  fan(582,841,252+29*sin(t*4),1880,t,col,165,1,.93)
  seq(36,i=>{
    const a=hash(i+54)*PI+PI
    const f=fract(t*.59+hash(i+122)),d=180+f*1069
    glint(582+cos(a)*d,814+sin(a)*d,21*sinpi(f),cream)
  })
}
function worlds(t){
  // Three leaves cross in depth. The crops open from the hinge of the computer.
  const a=back(t,.71,1.5),b=back(t,1.36,2.14),d=back(t,2.12,2.92)
  if(a>0){
    at(581,846,14*(1-a),a)
    c.translate(-581,-846)
    const pane=[[-163,-120],[574,-120],[625,846],[-152,388]]
    poly(pane,scarlet,black,23);clip()
    sunburst(207,271,t,'#f77a26',21)
    dots(-200,-120,904,964,'#230f0b52',11,2.8)
    raysBehind(t,black)
    charge(t,a)
    end()
    poly(pane,null,cream,11)
    end()
  }
  if(b>0){
    at(598,773,-18*(1-b),b)
    c.translate(-598,-773)
    const pane=[[465,-180],[1376,-151],[1367,249],[546,851]]
    poly(pane,yellow,black,24);clip()
    sunburst(556,720,-t,'#fff5b2',19)
    dots(401,-218,982,980,'#31140d36',11,2.5)
    raysBehind(t,black)
    end()
    poly(pane,null,cream,9)
    at(799+16*sin(t*1.56),248+14*cos(t*2.53),7+2*sin(2.2*t))
    seq(26,i=>{
      const u=fract(t*1.6+i*.42),x=-206-u*366,y=186+u*412
      const w=9*hash(i+17)*sinpi(u)
      glint(x+hash(i+74)*142,y,w,cream)
    })
    rocket(t,b)
    end()
    end()
  }
  if(d>0){
    at(592,837,26*(1-d),d)
    c.translate(-592,-837)
    const pane=[[555,720],[1317,-24],[1297,858],[542,1021]]
    poly(pane,scarlet,black,26);clip()
    dots(410,0,972,H,'#540c0b69',11,3.3)
    at(641,791)
    seq(105,i=>{
      const y=hash(i+891)*956-438
      poly([[-140,y],[1010,y-568],[1010,y-563+hash(i+111)**4*47]],i%5?black:yellow)
    })
    end()
    seq(23,i=>{
      const q=fract(t*1.67+hash(i+83))
      const x=1390-962*q,y=460+532*q-365*hash(i+724)
      at(x,y,-29,1.22*sinpi(q))
      poly([[-97,0],[114,-3],[267,1]],i%4?cream:scarlet)
      end()
    })
    puffs(1100,469,t-2.37,1.4)
    motor(t,d)
    end();poly(pane,null,cream,10)
    end()
  }
  for(const s of [.89,1.53,2.27])sparks(623,765,t-s,1.73,yellow)
}
function endCopy(t){
  const u=smooth(t,1.68,2.59)
  at((1-u)*1080,0)
  const edge=splitEdge(1070,.187)
  poly([...edge,[2110,1090],[2110,-10]],cream,black,18);clip()
  dots(941,0,1166,H,'#451c0e18',9,1.8)
  const corners=grad(1098,0,1550,0,'#ffa42b44','#fff2c300')
  rect(0,0,W,H,corners)
  end()
  at(20,0)
  poly(edge,null,scarlet,8,false)
  end()
  const z=back(t,2.36,2.77)
  if(z>0){
    at(1504,222,-5+6*(1-z),z)
    splash(-20,3,.94,black,555)
    sprite('logo',0,0,616)
    end()
    sparks(1504,187,t-2.43,1.13,scarlet,27)
  }
  word('WHAT WILL YOU',1492,485,102,black,{age:t-2.95,width:642,r:-3.8,depth:0,weight:0,shine:false,track:9,rate:.035})
  word('MAKE?',1479,664,171,scarlet,{age:t-3.54,width:678,r:-4,track:10,weight:8,depth:9,rate:.04})
  swash(1455,817,663,40,t-3.90,black,-3.6)
  accents(t,1,1772,785,4,.57)
  const age=t-4.58
  if(age>0){
    at(1444,929,-2,back(age,0,.36))
    tag('START WITH AN AGENT',0,0,705,115,yellow,{r:0,size:67,track:.046})
    end()
    glint(1713,815,43*pulse(age,.21,.9),scarlet)
    glint(1171,574,33*pulse(age,1.02,1.1),black,t*16)
  }
  end()
}
// Cut the controller and kicking leg around their ink contours and overlap
// the moving joints. These pivots are in native pixels of Ink's player.
function victory(t,q){
  const wrist=[[703,734],[726,689],[755,650],[875,599],[922,506],[977,478],[1017,478],
    [1049,447],[1216,435],[1352,754],[1296,835],[782,790]]
  const shoe=[[76,615],[292,589],[331,632],[413,664],[459,681],[502,752],[522,824],
    [434,877],[353,978],[79,1020]]
  const rotatePiece=(edge,x,y,a,dx=0)=>{
    at(x,y,a)
    c.translate(-x+dx,-y)
    poly(edge,null);clip()
    sprite('player',0,0,1402,0,0,0)
    end();end()
  }
  at(821+19*sin(t*1.74),844+(1-q)*392+19*cos(t*2.72),5*sin(t*2.4)-11,.291*q)
  c.translate(-701,-561)
  c.save()
  const keep=new Path2D()
  keep.rect(-2,-2,1410,1128)
  for(const path of [wrist,shoe]){
    keep.moveTo(...path[0])
    path.slice(1).forEach(p=>keep.lineTo(...p))
    keep.closePath()
  }
  c.clip(keep,'evenodd')
  sprite('player',0,0,1402,0,0,0)
  c.restore()
  // Black sleeves bridge the turn under the rim of the cutout.
  circle(462,761,69,black);circle(747,712,54,black)
  rotatePiece(wrist,747,705,6*sin(4*t)+17*pulse(t,5.21,.65)-9*pulse(t,7.44,.55),-8)
  rotatePiece(shoe,459,755,9*sin(5*t)+13*pulse(t,4.35,.61),12)
  glint(821,393,54*pulse(t,6.11,.8),cream,t*20)
  end()
}
function finale(t){
  rect(0,0,W,H,yellow)
  sunburst(667,748,t-.3,cream,21)
  dots(0,0,W,H,'#a6421730',10,2.25)
  sprite('cloud',1534-65*t,432,1202)
  sprite('skyline',1147-33*t,1000,2370,0,.5,1)
  rect(0,1000,W,98,black)
  rect(0,1011,W,91,cream)
  const k=smooth(t,.32,2.42)
  at(mix(875,0,k),mix(911,0,k),-4*(1-k),mix(1.43,1,k))
  c.translate(-454*(1-k),-706*(1-k))
  worlds(t)
  maker(t)
  end()
  // Keep the title legible even at the crest of the jump. The smoke
  // passes behind the torn paper and the player comes through in front.
  const q=back(t,3.58,4.36)
  if(q>0)puffs(876,857,t-3.58,1.03)
  endCopy(t)
  if(q>0){
    sparks(891,811,t-3.98,.74,scarlet)
    victory(t,q)
  }
  fade(smooth(t,9.21,10.18));rect(0,0,W,H,black);end()
}
