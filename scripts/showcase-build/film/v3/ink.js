'use strict'
// Seeded screen patterns. The paper does not boil as the camera moves.
const patterns=new Map()
function dots(x,y,w,h,color,pitch=11,r=2.2){
  const key=[color,pitch,r].join()
  if(!patterns.has(key)){
    const b=surface(pitch*4,pitch*4)
    b.fillStyle=color
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      b.beginPath()
      b.arc((i+.25+.5*j)*pitch*2,(j+.5)*pitch*2,r*2,0,TAU)
      b.fill()
    }
    const p=c.createPattern(b.canvas,'repeat')
    p.setTransform(new DOMMatrix().scale(.5))
    patterns.set(key,p)
  }
  rect(x,y,w,h,patterns.get(key))
}
function texture(alpha=.085){
  if(!patterns.has('paper')){
    const b=surface(461,461),d=b.createImageData(461,461)
    for(let i=0;i<d.data.length;i+=4){
      const p=hash(i)*255
      d.data[i]=d.data[i+1]=d.data[i+2]=p
      d.data[i+3]=255
    }
    b.putImageData(d,0,0)
    patterns.set('paper',c.createPattern(b.canvas,'repeat'))
  }
  fade(alpha);c.globalCompositeOperation='multiply';rect(0,0,W,H,patterns.get('paper'));end()
}
function glint(x,y,r,color=cream,rot=0){
  if(r<=0)return
  at(x,y,rot,r/50)
  curve('M0 -68Q3 -7 48 0Q4 4 0 68Q-3 5 -48 0Q-2 -5 0 -68Z',color)
  end()
}
function splash(x,y,s,color=black,seed=10,n=64){
  if(s<=0)return
  at(x,y,seed,s)
  seq(n,i=>{
    const a=hash(seed+107*i)*TAU,d=hash(seed+i*13)**1.5*205
    const u=1.5+hash(i+43)**4*24*(1-d/260)
    at(cos(a)*d,sin(a)*d,a/rad)
    ellipse(0,0,u*(1+.85*hash(i+3)),u,color)
    if(i%8===1)poly([[-d,-2],[0,-u],[5,u*.5]],color)
    end()
  })
  end()
}
function swash(x,y,w,h,age,color=scarlet,rot=-5){
  const u=ease(age,0,.37)
  if(!u)return
  at(x,y,rot,w/1000,h/64)
  box(-560,-95,1150*u,240,0);clip()
  curve('M-494 10 Q-191 -47 520 -16 L264 3 388 9 Q-142 12 -483 50L-452 37 -514 38Z',color)
  seq(25,i=>{
    const q=hash(i+14)*80
    const a=(i%2?-1:1)*(hash(i+30)*15+12)
    poly([[-512+hash(i)*85,22+a],[144+q,a*.65-7],[-384+q,16+a*1.38]],color)
  })
  splash(-473,20,.43,color,45,38)
  end();end()
}
function fan(x,y,inside,outside,t,col=black,n=155,range=1,width=1){
  at(x,y)
  c.beginPath()
  seq(n,i=>{
    const a=TAU*(i+.83*hash(i+71))/n
    const d=inside*(1+range*(hash(i+333)-.36)+sin(4*t+i)*.04)
    const w=width*(.00088+hash(214+i)**4*.012)
    c.moveTo(d*cos(a),d*sin(a))
    c.lineTo(outside*cos(a-w),outside*sin(a-w))
    c.lineTo(outside*cos(a+w),outside*sin(a+w))
    c.closePath()
  })
  finish(col);end()
}
function sunburst(x,y,t,col,n=18,r=2400){
  at(x,y,t*3)
  for(let i=0;i<n;i++){
    const a=TAU*i/n
    poly([[0,0],[cos(a)*r,sin(a)*r],[cos(a+PI/n)*r,sin(a+PI/n)*r]],col)
  }
  end()
}
function burst(x,y,w,h,col=yellow,r=-6,spikes=17,seed=4,inner=.63){
  const pts=[]
  for(let i=0;i<2*spikes;i++){
    const a=(i+hash(seed+i)*.63)*PI/spikes
    const d=i%2?inner+hash(i+323)*.08:.86+hash(i+45)*.19
    pts.push([cos(a)*d*w*.5,sin(a)*d*h*.5])
  }
  at(x,y,r)
  c.lineJoin='miter';c.miterLimit=9
  at(8,12);poly(pts,black,black,21);end()
  poly(pts,scarlet,black,11)
  at(0,0,0,.90);poly(pts,col,black,5);clip()
  dots(-w/2,-h/2,w,h,'#4e290f38',12,2.4)
  end();end();end()
}
// Smoke and the rocket range from pinpricks to full size. Build an ordered
// mip chain per cutout once. Browser-dependent resampling caches at tiny
// scales can otherwise change a few pixels after a long backwards seek.
const mipChains=new Map()
function smallPrint(id,x,y,w,r){
  const source=art[id]
  if(!mipChains.has(id)){
    const levels=[]
    let im=source
    for(let i=0;i<10;i++){
      const level=surface(max(1,round(source.width/2**i)),max(1,round(source.height/2**i)))
      level.imageSmoothingQuality='low'
      level.drawImage(im,0,0,level.canvas.width,level.canvas.height)
      im=level.canvas
      levels.push(im)
      if(im.width<=2)break
    }
    mipChains.set(id,levels)
  }
  const m=c.getTransform()
  const pixels=w*hypot(m.a,m.b)
  const levels=mipChains.get(id)
  const level=clamp(floor(Math.log2(source.width/pixels)),0,levels.length-1)
  c.save()
  c.imageSmoothingQuality='low'
  sprite(levels[level],x,y,w,r,.5,.5,w*source.height/source.width)
  end()
}
function puffs(x,y,t,size=1,seed=4,n=9){
  if(t<0||t>1.3)return
  seq(n,i=>{
    const q=unit(t-hash(i*4)*.1,0,.75+hash(i)*.45)
    const a=(i+seed*.8)*TAU/n,d=size*ease(q)*(240+hash(i)*290)
    const w=sinpi(q**.66)*size*(112+hash(i+100)*200)
    if(w>1)smallPrint('puff'+(1+(i+seed)%6),x+d*cos(a),y+d*sin(a)-160*q,w,(q-.2)*56+a/rad)
  })
}
function sparks(x,y,t,r=1,color=yellow,n=26){
  if(t<0||t>1.1)return
  at(x,y,0,r)
  seq(n,i=>{
    const q=unit(t,0,.5+.55*hash(i+34)),a=hash(i+98)*TAU,d=ease(q)*(90+hash(i+20)*360)
    at(cos(a)*d,sin(a)*d+160*q*q,a/rad,sinpi(q**.55))
    if(i%3===0)glint(0,0,18+hash(351+i)*13,color,-a/rad+t*68)
    else poly([[-16,-3],[6,-8],[27,1],[-5,4]],color)
    end()
  })
  end()
}
function flash(t,start,dur=.12,strength=.6){
  if(t>=start&&t<start+dur){fade(strength*(1-unit(t,start,start+dur))**2);rect(0,0,W,H,cream);end()}
}
