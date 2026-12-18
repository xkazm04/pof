'use strict'
// A pencil follows measured SVG paths. The actual studies and the original
// still use the same picture plane, so feature positions survive the inking.
// The last two columns give pen-down and lift times in seconds. Each stroke
// is continuous. The pen flies a short arc between separate strokes.
const traces=[
  [
    ['M419 92 Q452 7 551 56 Q568 64 573 92 Q570 146 619 182 L637 201 Q649 234 519 256 Q397 281 394 251 C391 202 441 179 419 92',.28,.72],
    ['M419 115 Q451 184 398 246 C423 203 640 174 638 207 Q635 224 532 232 L532 254 A21 21 0 1 1 510 238',.77,1.08],
    ['M508 277 C640 247 851 227 801 291 Q764 319 586 320',1.14,1.41],
    ['M684 460 L715 484 629 508 698 509 653 533 730 516 685 595 702 607 772 547 817 554 838 606 856 613',1.54,1.85],
    ['M802 467 L794 482 802 503 830 517 929 543 906 555 878 545 Q886 512 859 429',1.93,2.13]
  ],[
    ['M370 414 L394 289 429 300 469 318 481 359 459 373 401 477 359 508 335 480 399 295 466 342 519 313',.34,.79],
    ['M502 361 L539 290 626 322 Q670 329 653 391 Q647 416 595 409 L547 391 505 378',.85,1.11],
    ['M480 393 Q410 397 447 485 Q490 539 553 467 L540 464 532 405',1.16,1.39],
    ['M546 422 L605 430 618 410 695 407 713 429 722 518 706 527 646 540 636 524 Q578 549 587 485 Q590 433 623 446 L634 522',1.45,1.77],
    ['M717 508 L979 470 980 478 1062 484 1059 386 985 384 976 402 712 431',1.84,2.18]
  ]
].map(series=>series.map(([d,start,lift])=>{
  const p=document.createElementNS('http://www.w3.org/2000/svg','path')
  p.setAttribute('d',d)
  const length=p.getTotalLength()
  return {path:new Path2D(d),p,length,start,lift}
}))
function travel(stroke,age){
  const u=unit(age,stroke.start,stroke.lift)
  return mix(u,smooth(u),.31)
}
function nibAt(mode,age){
  const list=traces[mode]
  for(const [i,stroke] of list.entries()){
    if(age<=stroke.lift||i===list.length-1){
      if(i&&age<stroke.start){
        const prev=list[i-1]
        const a=prev.p.getPointAtLength(prev.length),b=stroke.p.getPointAtLength(0)
        const u=smooth(age,prev.lift,stroke.start),lift=sinpi(u)
        return {x:mix(a.x,b.x,u),y:mix(a.y,b.y,u)-43*lift,lift}
      }
      const {x,y}=stroke.p.getPointAtLength(stroke.length*travel(stroke,age))
      return {x,y,lift:0}
    }
  }
}
function construction(mode,age){
  const u=smooth(age,0,.7),ink='#2e7296'
  fade(.25*(1-smooth(age,1.34,2.24)))
  seq(30,i=>{
    const d=ease(age-.009*i,0,.86)
    line(0,i*40,1672*d,i*40,ink,i%5?.7:1.55)
    line(i*59,0,i*59,d*941,ink,i%5?.7:1.6)
  })
  const vx=mode?940:819,vy=mode?345:230
  for(let i=-1;i<17;i++)line(vx,vy,mix(vx,130*i,u),mix(vy,965,u),ink,1.8)
  const circles=mode?[[498,453,90,90],[629,372,47,61],[420,563,53,53],[621,482,46,46],[1272,386,90,90]]:
    [[515,225,129,29],[543,287,323,56],[785,533,97,103],[801,684,381,148]]
  circles.forEach(([x,y,a,b],i)=>{
    c.beginPath();c.ellipse(x,y,a,b,mode?0:-.128,0,TAU*ease(age,i*.11,i*.11+.72))
    finish(null,'#bf301c',3)
    line(x-1.6*a,y,x+1.6*a,y,ink,1.9);line(x,y-1.71*b,x,y+1.71*b,ink,1.9)
  })
  end()
}
function handTrace(mode,age){
  const list=traces[mode]
  fade((1-smooth(age,1.92,2.38))*smooth(age,.1,.25))
  for(const stroke of list){
    const {path,length}=stroke
    const u=travel(stroke,age)
    if(u<=0)continue
    c.setLineDash([u*length,length+2])
    c.lineWidth=2.8;c.strokeStyle='#282431c4';c.stroke(path)
    c.translate(2.5,-4)
    c.lineWidth=1.6;c.strokeStyle='#1f679588';c.stroke(path)
    c.translate(-2.5,4)
  }
  end()
  const letGo=list.at(-1).lift
  if(age>letGo+.49)return
  const p=nibAt(mode,age),last=nibAt(mode,age-.06)
  const t=smooth(age,letGo,letGo+.48)
  const x=p.x+(mode?864:530)*t,y=p.y+(mode?-282:265)*t-82*sinpi(t)
  const a=sin(age*18)*3+sin(age*5.7)*7+clamp((last.x-p.x)*.036,-7,7)
  const scale=back(age,.09,.38)*(1-.66*t)
  if(scale<=0)return
  // The graphite touches the artwork. Scale and cast shadow separate on lift.
  at(x,y,0,scale)
  fade((1-clamp(t*1.35))*(1-p.lift*.77))
  ellipse(12,9+37*p.lift,43,9,'#30132243')
  end()
  if(mode){
    at(0,0,a*.6+19*t,-1,1)
    sprite('draw',0,0,268,0,397/459,449/459)
    end()
  }else{
    sprite('pencil',0,0,323,a+205+11*t,486/495,318/327)
  }
  end()
}
// Wet ink is a growing non-circular pool with spits beyond the main edge.
function inkPool(x,y,v,seed=10){
  const R=1270*v
  c.beginPath()
  seq(256,i=>{
    const a=i/256*TAU
    const radius=R*(1+.08*sin(7*a)+.034*sin(19*a+.3)+.025*sin(39*a+1))
        +min(1,v*6)*hash(i+seed)**4*82
    const px=x+radius*cos(a),py=y+radius*sin(a)
    if(i===0)c.moveTo(px,py)
    else c.lineTo(px,py)
  })
  c.closePath()
  seq(142,i=>{
    const a=hash(423+i)*TAU
    const d=(.83+hash(i+183)*.46)*R
    const r=(2+hash(i)*19)*min(1,v*5)
    const px=x+cos(a)*d,py=y+sin(a)*d
    c.moveTo(px+r,py);c.arc(px,py,r,0,TAU)
  })
}
function rake(u,reverse=false){
  // Hundreds of overlapping dry brush bristles on a diagonal.
  const edge=(u*1.52-.26)*1672
  c.beginPath()
  seq(372,i=>{
    const y=i*2.7
    const dx=max(1,edge+(426-y)*.52+sin(y/91)*49+sin(y*.069)*23+hash(101+i)**5*127)
    const width=7+hash(i+271)*9
    const x=reverse?1672:0,s=reverse?-1:1
    c.moveTo(x,y+47)
    c.lineTo(x+dx*s,y)
    c.lineTo(x+(dx-104)*s,y+width)
    c.lineTo(x,y+width+82)
    c.closePath()
  })
}
// Shadow the SVG tip with the graphite plate. The background follows later
// in diagonal passes, with a different end point per bristle.
function graphite(mode,age,study){
  c.beginPath()
  traces[mode].forEach(stroke=>{
    const {p,length}=stroke
    const drawn=travel(stroke,age)*length
    for(let d=0;d<drawn;d+=14){
      const {x,y}=p.getPointAtLength(d)
      const r=28+10*hash(d)+21*clamp((drawn-d)/90)
      c.moveTo(x+r,y);c.arc(x,y,r,0,TAU)
    }
  })
  // Grouped strokes span the depth of the stage in the same direction as
  // the hatching in the guides. Use matching winding on overlapping shapes.
  seq(118,i=>{
    const yy=i*10-58
    const order=abs(yy-(mode?480:170))*.00102
    const a=order+.53+.28*hash(i+316)+.084*sin(i*.27)
    const u=smooth(age,a,a+.85)
    if(u<=0)return
    const reach=1240*u
    const x=mode?540:512
    const dir=mode?.22:-.2
    const skew=dir*reach
    c.moveTo(x-reach,yy+skew)
    c.lineTo(x+reach*.9,yy-skew)
    c.lineTo(x+reach,yy+12-skew)
    c.lineTo(x-reach*.9,yy+20+skew)
    c.closePath()
  })
  clip()
  c.globalCompositeOperation='multiply'
  c.drawImage(study,0,0,1672,941)
  c.drawImage(study,0,0,1672,941)
  end()
}
function proof(t,mode){
  const name=mode?'ring':'abbey',age=t
  const study=art[name+'Study'],color=art[name+'Flats'],source=art[mode?'evening':'abbey']
  rect(0,0,1672,941,cream)
  if(age<3.75){
    // Cool underdrawing shows through the pencil. Stagger reed strokes across
    // the page and let the pen pick out the strongest contour.
    fade(.19*ease(age,0,.32));c.globalCompositeOperation='multiply'
    c.drawImage(study,0,0,1672,941);end()
    construction(mode,age)
    graphite(mode,age,study)
    handTrace(mode,age)
  }
  if(age>2.03&&age<5.4){
    const x=mode?606:791,y=mode?427:497
    for(const [offset,grey] of [[0,true],[.58,false]]){
      const u=smooth(age,2.03+offset,3.35+offset)
      if(!u)continue
      inkPool(x,y,u)
      clip()
      if(grey)c.filter='grayscale(100%) contrast(1.45)'
      c.drawImage(color,0,0,1672,941)
      if(mode)pistonPunch(age,grey)
      else bellSwing(age,grey)
      end()
    }
    if(age<3.03)sparks(x,y,age-2.03,1.15,scarlet)
  }
  if(age>3.9){
    const u=smooth(age,3.9,5.25)
    if(u<1){
      rake(u+.021,!!mode);clip()
      rect(0,0,1672,941,mode?yellow:scarlet)
      end()
    }
    rake(u,!!mode);clip()
    c.drawImage(source,0,0,1672,941);end()
  }
}
