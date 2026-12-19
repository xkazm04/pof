'use strict'
// A virtual 1920 × 1080 rostrum. All coordinates, including cutout pivots, are in design pixels.
const W=1920,H=1080, PI=Math.PI, TAU=2*PI, rad=PI/180
const {sin,cos,pow,abs,min,max,sqrt,floor,round,atan2,hypot}=Math
const black='#100f0e', cream='#fff8e4', paper='#f9f2df', scarlet='#ff401b', yellow='#efff08'
const canvas=document.getElementById('film')
const density=max(1,min(3,Number(new URLSearchParams(location.search).get('scale'))||1))
canvas.width=W*density; canvas.height=H*density
const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
const art={}, clips=[]
const ids=['browser-strategy','mech-shooter','jrpg','hex-tbs','wasteland-racing',
  'mm-dnd-rpg','decision-hero-story','browser-arpg','crpg-fallout','battle-chess']
const clamp=(x,l=0,h=1)=>max(l,min(h,x)), mix=(a,b,t)=>a+(b-a)*t
const unit=(t,a=0,b=1)=>clamp((t-a)/(b-a))
function smooth(t,a=0,b=1){let u=unit(t,a,b);return u*u*(3-2*u)}
function ease(t,a=0,b=1){return 1-(1-unit(t,a,b))**3}
function back(t,a=0,b=1){let u=unit(t,a,b)-1;return 1+u*u*(2.45*u+1.45)}
const sinpi=x=>sin(clamp(x)*PI)
const pulse=(t,start,dur=.4)=>sinpi((t-start)/dur)
const fract=x=>x-floor(x)
function hash(i){let a=Math.imul(i^0x146cd3,0x45d9f3b);a=Math.imul(a^(a>>>16),0x45d9f3b);return ((a^(a>>>16))>>>0)/4294967296}
const seq=(n,fn)=>{for(let i=0;i<n;i++)fn(i)}
function at(x,y,r=0,s=1,sy=s){c.save();c.translate(x,y);if(r)c.rotate(r*rad);if(s!==1||sy!==1)c.scale(s,sy)}
const end=()=>c.restore()
function fade(q){c.save();c.globalAlpha*=clamp(q)}
function rect(x,y,w,h,fill){c.fillStyle=fill;c.fillRect(x,y,w,h)}
function finish(fill,stroke,lw=1){
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke()}
}
function box(x,y,w,h,r,fill,stroke,lw){
  c.beginPath();c.roundRect(x,y,w,h,r);finish(fill,stroke,lw)
}
function ellipse(x,y,rx,ry,fill,stroke,lw){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);finish(fill,stroke,lw)
}
function circle(x,y,r,fill,stroke,lw){ellipse(x,y,r,r,fill,stroke,lw)}
function poly(points,fill,stroke,lw,close=true){
  c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i])
  if(close)c.closePath();finish(fill,stroke,lw)
}
function line(x,y,x2,y2,stroke,lw){poly([[x,y],[x2,y2]],null,stroke,lw,false)}
function curve(d,fill,stroke,lw=1){
  const p=new Path2D(d)
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke(p)}
}
function grad(x,y,u,v,...colors){const g=c.createLinearGradient(x,y,u,v);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
function clip(){c.save();c.clip()}
function sprite(name,x,y,w,r=0,px=.5,py=.5,h){
  const im=typeof name==='string'?art[name]:name
  if(!w)return
  h??=w*im.height/im.width
  at(x,y,r);c.drawImage(im,-w*px,-h*py,w,h);end()
}
// Work in native pixels. Leave overlap at each cut for the pivot.
function fixedPlate(key,holes){
  const im=art[key],p=new Path2D()
  p.rect(0,0,im.width,im.height)
  p.addPath(new Path2D(holes))
  c.save()
  c.clip(p,'evenodd')
  c.drawImage(im,0,0)
  c.restore()
}
function joint(key,part,x,y,theta,size=1){
  at(x,y,theta,size)
  c.translate(-x,-y)
  c.clip(new Path2D(part))
  c.drawImage(art[key],0,0)
  end()
}
// A native plate is held at integer pixel coordinates beneath the ink.
// Compensate for the two-to-one Lanczos reduction used by encode.cjs.
// The inverse of its repeating pair response is symmetric. Quantized
// weights [-9,33,-94,1164,-94,33,-9] sum to 1024, preserving flat color.
// The per-axis weights of a duplicated pixel after reduction are approx.
// [.00369,-.01894,.06887,.89277,.06887,-.01894,.00369]. The inverse
// above gives a centre coefficient of 1.001 and sidelobes below .002.
let stillStore
function basePlate(video){
  const pool=stillStore??={ctx:surface(W,H),line:new Int32Array(W*H*4)}
  const {ctx,line}=pool
  if(pool.video!==video||pool.time!==video.currentTime){
    ctx.drawImage(video,0,0)
    const raw=ctx.getImageData(0,0,W,H),p=raw.data
    const row=W*4
    function filter(src,out,step){
      for(let y=0;y<H;y++){
        for(let x=0;x<W;x++){
          const i=y*row+x*4
          const s=step===4?(x<3||x>=W-3?0:4):(y<3||y>=H-3?0:row)
          for(let j=i;j<i+3;j++){
            const sum=1164*src[j]-94*(src[j-s]+src[j+s])+33*(src[j-2*s]+src[j+2*s])-9*(src[j-3*s]+src[j+3*s])
            out[j]=step===4?sum:(sum+524288)>>20
          }
        }
      }
    }
    filter(p,line,4)
    filter(line,p,row)
    ctx.putImageData(raw,0,0)
    pool.video=video
    pool.time=video.currentTime
  }
  return ctx.canvas
}
function cover(im,x,y,w,h,fx=.5,fy=.5,z=1){
  if(im.videoWidth===W&&im.videoHeight===H&&x===0&&y===0&&w===W&&h===H&&z===1&&density===2){
    const m=c.getTransform()
    if(m.a===density&&m.b===0&&m.c===0&&m.d===density&&m.e===0&&m.f===0){
      c.save()
      c.imageSmoothingEnabled=false
      c.drawImage(basePlate(im),0,0,W,H)
      c.restore()
      return
    }
  }
  const iw=im.videoWidth||im.width,ih=im.videoHeight||im.height
  const k=min(iw/w,ih/h)/z
  c.drawImage(im,(iw-k*w)*fx,(ih-k*h)*fy,w*k,h*k,x,y,w,h)
}
function surface(w,h){
  const b=document.createElement('canvas');b.width=w;b.height=h
  return b.getContext('2d',{willReadFrequently:true})
}
const assetList='head torso link hand keyboard scarf monitor clock mug books artist hoodie notebook mammoth mech buggy skyline express'
const pressList='cat laptop cloud player puff1 puff2 puff3 puff4 puff5 puff6 pencil wrench draw stamp cheer read plug scope flip watch fly point pen'
function readImage(key,url){
  const im=art[key]=new Image()
  im.src=url
  return im.decode().catch(()=>{throw Error('Missing art: '+url)})
}
const assetsReady=Promise.all([
  ...assetList.split(' ').map(k=>readImage(k,'art/'+k+'.webp')),
  ...pressList.split(' ').map(k=>readImage(k,'art/press/'+k+'.webp')),
  ...['abbeyStudy','abbeyFlats','ringStudy','ringFlats'].map(k=>readImage(k,'art/'+k+'.png')),
  ...'projector reel bishop candle tug mill rotor wharf saw boom sink missile haunch tusks foreleg hindleg tower chapel ballista pennant'.split(' ').map(k=>readImage(k,'art/reel/'+k+'.webp')),
  ...['midnightStudy','midnightFlats'].map(k=>readImage(k,'art/reel/'+k+'.png')),
  readImage('logo','art/poof.svg'),
  readImage('abbey','/games/browser-arpg/TARGET.png'),readImage('evening','/report/before/jrpg-a1.jpg'),
  document.fonts.load('70px Press'),document.fonts.load('700 50px Grotesk')
])
function mediaEvent(v,name){
  return new Promise((resolve,reject)=>{
    const done=()=>{clearTimeout(timer);v.removeEventListener('error',fail);v.removeEventListener(name,ok)}
    const fail=()=>{done();reject(Error('Failed '+name+' for '+v.src+' at '+v.currentTime))}
    const ok=()=>{done();resolve()}
    const timer=setTimeout(fail,15000)
    v.addEventListener(name,ok);v.addEventListener('error',fail)
  })
}
// Sampling the middle of an exposure avoids rounding between adjacent 30 Hz source frames.
async function seek(id,time){
  if(!clips[id]){
    const v=clips[id]=document.createElement('video')
    v.muted=true;v.preload='metadata';v.src='/video/src/'+ids[id]+'.mp4'
    await mediaEvent(v,'loadedmetadata')
  }
  const v=clips[id],target=clamp((round(time*30)+.5)/30,0,v.duration-.01)
  if(!v.seeking&&v.readyState>=2&&abs(v.currentTime-target)<.00001)return
  const job=mediaEvent(v,'seeked');v.currentTime=target;await job
}
function startFrame(){
  c.reset()
  c.setTransform(density,0,0,density,0,0)
  c.lineJoin='round';c.lineCap='round'
  c.imageSmoothingQuality='high'
  rect(0,0,W,H,paper)
}
