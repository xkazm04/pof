'use strict'
// A local player for both MP4s. The picture, clock, chapter jumps and
// onset plot all change editions together. No server or network needed.
const el=id=>document.getElementById(id)
const video=el('film'),scrub=el('scrub'),scene=el('scene')
const chapters=[
  ['visor','10 AI agents'],['desk','One night'],['wall','10 games'],
  ['picture','The approved picture'],['abbey','Bells of Cinder Abbey'],
  ['ring','Knucklefall League'],['snow','The Last Seat Home'],
  ['coach','The Town We Tow'],['booth','Projection booth'],['split','Split the Floe'],
  ['switchback','Switchback Aces'],['drift','Driftmarket'],['tower','Towers of the Tusklands'],
  ['reserved','Reserved · 12 bars'],['murder','A Murder in Four Takes'],
  ['midnight','Be Me Till Midnight'],['panels','Your agents. Your machine.'],
  ['pen','The maker'],['logo','What will you make?'],['agent','Start with an agent']
]
const fileNames=['poof-behind-the-build-v3.mp4','review-full-timeline.mp4']
const pad=(n,length=2)=>String(n).padStart(length,'0')
const tc=f=>pad(Math.floor(f/1800))+':'+pad(Math.floor(f/30)%60)+':'+pad(f%30)
let full=false,count=2700,looping=false,drag=false,playOnRelease=false,hover=null
const attackTypes={kick:'Kick',snap:'Sharp accent',soft:'Quiet note'}
const attackColours={kick:'#efff08',snap:'#ff734e',soft:'#b6bafa'}
let anchors=[],marks=[],width=0,height=0,position=0
const exact=f=>Math.max(0,Math.min(count-1,Math.floor(f)))
const frame=()=>video.readyState?exact((video.currentTime+.00001)*30):position
function seek(f){
  position=exact(f)
  if(video.readyState>=1)video.currentTime=(position+.45)/30
  display()
}
function run(){
  el('message').textContent=''
  video.play().catch(e=>{if(e.name!=='AbortError')el('message').textContent=e.message})
}
function toggle(){if(video.paused)run();else video.pause()}
function setLoop(yes){
  looping=yes
  el('loop').setAttribute('aria-pressed',String(yes))
}
function edition(which,initial=false){
  if(which===full&&!initial)return
  const pf=songFrame(frame(),full),running=!video.paused
  video.pause()
  full=which
  count=totalFrames(full)
  anchors=chapters.map(([key,title])=>[editionFrame(cueFrame[key],full),title]).filter(([f])=>f!=null)
  // Match the rendered contact frame before converting editions.
  // At the splice the outgoing kick belongs to the removed section.
  marks=score.map(([ms,kind,low,flux])=>({
    f:editionFrame(Math.round(ms*.03),full),ms,kind,low,flux
  })).filter(({f})=>f!=null&&f<count)
  hover=null
  scene.replaceChildren(...anchors.map(([f,title])=>new Option(title,String(f))))
  el('short').setAttribute('aria-pressed',String(!full))
  el('long').setAttribute('aria-pressed',String(full))
  scrub.setAttribute('aria-valuemax',String(count-1))
  position=initial?0:exact(editionFrame(pf,full)??slotIn)
  video.onloadedmetadata=()=>{
    video.playbackRate=Number(el('speed').value)
    seek(position)
    if(running)run()
  }
  video.src=fileNames[Number(full)]
  drawTrack()
  display()
}
// The score is immutable until a resize or edit switch. Only two
// narrow markers need to move over it while playing or scrubbing.
const cursor=el('cursor'),ghost=el('ghost')
const keys=[...document.querySelectorAll('[data-kind]')]
let lastNote=null,lastFrame=-1
function drawTrack(){
  width=scrub.clientWidth
  height=scrub.clientHeight
  const d=window.devicePixelRatio||1
  scrub.width=Math.round(width*d)
  scrub.height=Math.round(height*d)
  const c=scrub.getContext('2d')
  c.scale(d,d)
  const x=f=>width*f/count
  c.fillStyle='#242225';c.fillRect(0,0,width,height)
  for(const [i,y] of rms.entries()){
    for(let n=0;n<30;n++){
      const f=editionFrame(i*30+n,full)
      if(f==null||f>=count)continue
      c.fillStyle='#484347'
      c.fillRect(x(f),53-107*y,width/count+.75,107*y)
    }
  }
  if(full){
    c.fillStyle='#78432f8c'
    c.fillRect(x(slotIn),0,x(slotFrames),height)
  }
  for(const {f,kind,low,flux} of marks){
    const h=7+Math.min(1,kind==='kick'?low:flux)*26
    c.fillStyle=attackColours[kind]
    c.fillRect(x(f),53-h,kind==='kick'?2:1.4,h)
  }
  c.font='11px Consolas, monospace'
  for(let n=0;n<count;n+=(width<670?600:300)){
    c.fillStyle='#78737a';c.fillRect(x(n),55,1,16)
    c.fillStyle='#f8efd9';c.fillText(String(n/30)+'s',x(n)+3,68)
  }
  for(const [f] of anchors){
    c.fillStyle='#b8b2a7'
    c.fillRect(x(f),0,1.3,9)
  }
  const joins=full?[slotIn,slotOut]:[slotIn]
  for(const f of joins){
    c.fillStyle='#fff8e4';c.fillRect(x(f),0,1.5,53)
  }
  c.fillText(full?'12 BARS':'SPLICE',x(slotIn)+6,12)
}
function display(){showFrame(frame())}
function showFrame(f){
  lastFrame=f
  const src=songFrame(f,full)
  el('frame').textContent=tc(f)+'  ·  F '+pad(f,4)
  const key=anchors.findLast(([pt])=>pt<=f)
  if(key&&scene.value!==String(key[0]))scene.value=String(key[0])
  scrub.setAttribute('aria-valuenow',String(f))
  scrub.setAttribute('aria-valuetext',tc(f))
  cursor.style.transform='translateX('+Math.min(width-2.4,f*width/count)+'px)'
  ghost.hidden=hover==null
  if(hover!=null)ghost.style.transform='translateX('+Math.min(width-1,hover*width/count)+'px)'
  const track=hover==null?src:songFrame(hover,full)
  el('hint').textContent=(hover==null?'':'Seek '+tc(hover)+' · ')+'Track '+tc(track)
  const near=hover??f
  // Freeze the exact measured time while inspecting a frame. Avoid
  // flashing new numbers at the viewer on every transient in playback.
  const reading=video.paused||hover!=null?(marks.find(m=>m.f===near)??null):null
  if(lastNote===reading)return
  lastNote=reading
  el('onset').textContent=reading?attackTypes[reading.kind]+'  '+(reading.ms/1000).toFixed(3)+' s':''
  el('onset').style.color=reading?attackColours[reading.kind]:''
  for(const b of keys){
    b.classList.toggle('picked',!!reading&&b.dataset.kind===reading.kind)
  }
}
function locate(event){
  const box=scrub.getBoundingClientRect()
  return exact((event.clientX-box.left)*count/box.width)
}
function step(n){
  video.pause()
  hover=null
  setLoop(false)
  seek(frame()+n)
}
function jumpHit(kind,direction){
  const current=frame()
  const hits=kind?marks.filter(m=>m.kind===kind):marks
  const next=direction>0?(hits.find(m=>m.f>current)??hits[0]):
    (hits.findLast(m=>m.f<current)??hits.at(-1))
  if(!next)return
  hover=null
  video.pause()
  setLoop(false)
  seek(next.f)
}
for(const button of keys){
  button.onclick=e=>jumpHit(button.dataset.kind,e.shiftKey?-1:1)
}
// Match the presented frame even if the display runs faster than the film.
let callback
const onPicture=typeof video.requestVideoFrameCallback==='function'
function schedule(){
  if(callback!=null||video.paused)return
  callback=onPicture?video.requestVideoFrameCallback(update):requestAnimationFrame(update)
}
function update(now,picture){
  callback=null
  if(video.paused)return
  if(!video.seeking){
    const f=picture?exact(Math.round(picture.mediaTime*30)):frame()
    if(looping&&f>=(full?slotOut:slotIn)+54)seek(slotIn-54)
    else if(f!==lastFrame)showFrame(f)
  }
  schedule()
}
el('previous').onclick=()=>step(-1)
el('next').onclick=()=>step(1)
el('play').onclick=video.onclick=toggle
el('short').onclick=()=>edition(false)
el('long').onclick=()=>edition(true)
el('loop').onclick=()=>{
  setLoop(!looping)
  if(looping){seek(slotIn-54);run()}
}
el('speed').onchange=e=>{video.playbackRate=Number(e.target.value)}
el('sound').onclick=()=>{video.muted=!video.muted}
el('expand').onclick=()=>video.requestFullscreen()
video.onvolumechange=()=>{el('sound').textContent=video.muted?'Unmute':'Mute'}
video.onplay=()=>{el('play').textContent='Pause';display();schedule()}
video.onpause=()=>{
  if(callback!=null){
    if(onPicture)video.cancelVideoFrameCallback(callback)
    else cancelAnimationFrame(callback)
    callback=null
  }
  el('play').textContent='Play'
  display()
}
video.onseeked=video.onended=video.onloadeddata=display
video.onerror=()=>{el('message').textContent='Cannot play '+fileNames[Number(full)]+'. Keep both exports in this directory.'}
scene.onchange=()=>{setLoop(false);seek(Number(scene.value))}
scrub.onpointerdown=e=>{
  playOnRelease=!video.paused;video.pause();setLoop(false);drag=true
  scrub.setPointerCapture(e.pointerId)
  seek(locate(e))
}
scrub.onpointermove=e=>{hover=locate(e);if(drag)seek(hover);else display()}
scrub.onpointerup=scrub.onpointercancel=()=>{
  drag=false
  if(playOnRelease)run()
}
scrub.onpointerleave=()=>{hover=null;display()}
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.target.tagName==='SELECT')return
  const n={ArrowLeft:-1,ArrowRight:1}[e.code]
  if(n){e.preventDefault();step(n*(e.shiftKey?30:1))}
  if(e.code==='BracketLeft'||e.code==='BracketRight'){
    e.preventDefault();jumpHit(null,e.code==='BracketLeft'?-1:1)
  }
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
  if(e.code==='Home'){e.preventDefault();step(-count)}
  if(e.code==='End'){e.preventDefault();step(count)}
})
addEventListener('resize',()=>{drawTrack();display()})
edition(location.hash==='#full',true)
