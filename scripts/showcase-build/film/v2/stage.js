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
function cover(im,x,y,w,h,fx=.5,fy=.5,z=1){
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
