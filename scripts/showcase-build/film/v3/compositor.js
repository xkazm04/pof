'use strict'
// A film frame has two clocks. The cameras and poses can accelerate through
// their key poses, while a game always shows a real source frame. Every
// presentation time is first mapped to the uncut track.
const viewOptions = new URLSearchParams(location.search)
const quick = viewOptions.has('draft')
const fullCut = viewOptions.has('full')
const fullLength = totalFrames(fullCut)/frameRate
const hits = score.map(([ms,kind,low,flux,top]) => ({
  t:hitTime(ms),kind,power:min(1,kind==='kick'?low:flux),top
}))
// The last fraction of the interval before contact is shorter than one
// frame. Complete it before the leading shutter sample so the struck
// pose is sharp, including on a later reverse seek through the cut.
function contactAt(t,kind,life=.25){
  let high=0
  for(const a of hits){
    if(a.t>t+.026)break
    const age=t-a.t
    if(age>life||kind&&kind!==a.kind)continue
    const strength=age<0?smooth(age,-.026,-.003):(1-age/life)**2
    high=max(high,(.46+.54*a.power)*strength)
  }
  return high
}
// Interpolate on the measured accents. Hermite slopes keep the camera
// moving through a change in tempo, with no overshoot or paused frames.
function timing(points){
  const slopes=[]
  points.forEach(([x,y],i)=>{
    const a=points[i-1],b=points[i+1]
    const before=a?(y-a[1])/(x-a[0]):1,after=b?(b[1]-y)/(b[0]-x):1
    if(!(before>=0&&after>=0))throw Error('Timing order near '+x)
    slopes.push(!a?after:!b?before:before*after?2*before*after/(before+after):0)
  })
  return x=>{
    for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1],[x1,y1]=points[i]
      if(x>x1)continue
      const w=x1-x0,u=clamp((x-x0)/w)
      return mix(y0,y1,u*u*(3-2*u))+w*u*(1-u)*((1-u)*slopes[i-1]-u*slopes[i])
    }
    return points.at(-1)[1]
  }
}
const poseAt=timing([
  [0,0],[4/30,.132],[cue.desk,2.4],[cue.enter,5.25],[cue.wall,5.77],
  [cue.games,7.23],[cue.picture,9.6],[cue.bell,13.07],[cue.paint,14.85],
  [cue.abbey,16.8],[cue.reading,19.2],[cue.ring,22.8],[cue.clash,26.70],
  [cue.snow,30],[cue.ticket,31.83],[cue.coach,36],[cue.saved,40.2],
  [cue.booth,43.2],[cue.booth+1,44.3],[cue.pen-1,48.8],[cue.pen,49.8],[cue.logo,52.51],[cue.question,53.42],
  [107.5,54.32],[cue.agent,54.72],[110.7,59.01],[111.53333333333,60]
])
// Each low hit at the desk is a key contact. Whole and half cycles
// address different rows. Give the last run-up an extra half stroke
// so the far fingertip strikes Return at 5.150 s.
const keyBeats=hits.filter(a=>a.kind==='kick'&&a.t>=cue.desk&&a.t<=cue.enter)
  .map(a=>poseAt(a.t))
const typeCycle=timing([[0,0],...keyBeats.map((p,i)=>[p,[8,9.5,11,12.5,14,15.5,17.5][i]])])
// The same three brush marks answer the two short snare rolls. Anchor
// the first to the maker's gaze and the second to the underline.
const rolls=[[103400,103520,103695],[106920,107070,107215]].map(group=>
  group.map(ms=>poseAt(hitTime(ms))-49.8))
const mosaicPose = timing([[cue.panels,0],[cue.machine,4.63],[cue.pen,6.6]])
// The 30 Hz source clock starts with this exact picture at the first
// visible frame. The Abbey runs right through the monitor and the split.
function sources(t,pose,half) {
  const jobs=[]
  const play=(id,f)=>jobs.push(seek(id,f/30))
  const local=(start,f0)=>f0+round((t-start)*30)
  if(t<cue.picture){
    if(poseAt(t+half)>5.35)for(let i=0;i<10;i++){
      if(poseAt(t+half)>=fireAt[i]+.47-1e-8){
        play(i,i===7?local(cue.picture,63):local(236/30,wallFrames[i]))
      }
    }
  }else if(t<cue.ring)play(7,local(cue.picture,63))
  else if(t<cue.snow)play(2,local(cue.clash,462))
  else if(t<cue.coach)play(5,local(cue.snow,292))
  else if(t<cue.booth)play(8,local(cue.coach,114))
  else if(t<cue.panels)reelSources(t,play)
  else if(t<cue.pen)for(let i=0;i<10;i++)play(i,local(cue.panels,round(offsets[i]*30)))
  return jobs
}
// Shutter width as a fraction of a frame, then sub-exposure count.
// A captured source frame and the digital clock stay fixed throughout.
const shutter=[
  [0,1.98,.20,3],[1.98,2.7,.07,10],[2.7,5.35,.15,4],
  [5.35,6.06,.08,11],[6.06,8.53,.1,4],[8.53,9.6,.075,11],
  [9.6,10.15,.095,10],[10.15,12,.12,7],[12,14.9,.13,4],
  [16,16.8,.11,8],[17,17.92,.1,3],[18.9,19.56,.1,3],
  [21.85,22.26,.1,3],[22.26,23.3,.07,11],[23.3,25.26,.10,7],
  [25.26,28.17,.1,4],[29.19,29.9,.11,8],[29.9,30.35,.06,10],
  [30.35,31.2,.15,3],[34.18,35.18,.15,6],[35.18,36.82,.076,12],
  [37,37.7,.13,8],[37.7,40.58,.15,4],[40.58,42.66,.15,2],
  [42.66,43.68,.06,14],[43.68,44.62,.105,9],[44.62,48.26,.14,4],
  [48.87,50.74,.082,10],[50.74,52.7,.125,9],[52.7,54.8,.125,5],
  [54.8,59.7,.20,3]
]
function settingAt(t,pose){
  if(quick)return [0,1]
  if(abs(t-cue.panels)<.7)return [.075,10]
  if(t>=cue.booth&&t<cue.panels)return reelShutter(t)
  const p=t<cue.booth||t>=cue.pen?pose:43.2+mosaicPose(t)
  const setting=shutter.find(([a,b])=>p>=a&&p<b)
  return setting?setting.slice(2):[0,1]
}
const edges=[0,cue.picture,cue.abbey,cue.reading,cue.ring,cue.snow,cue.coach,
  cue.booth,cue.split,cue.switchback,cue.drift,cue.tower,cue.reserved,cue.murder,
  cue.midnight,cue.panels,cue.pen,112]
let accumulator
window.render=async seconds=>{
  await assetsReady
  const i=seconds*30
  const t=songFrame(abs(round(i)-i)<1e-7?round(i):i,fullCut)/30
  const pose=poseAt(t)
  const [width,samples]=settingAt(t,pose)
  const half=min(width/60,...edges.map(u=>abs(t-u)*.999))
  await Promise.all(sources(t,pose,half))
  if(half>1e-7&&samples>1){
    const a=accumulator??=surface(canvas.width,canvas.height)
    for(let j=0;j<samples;j++){
      expose(t+half*((2*j+1)/samples-1),t,pose)
      a.globalAlpha=1/(j+1)
      a.drawImage(canvas,0,0)
    }
    c.save();c.resetTransform();c.drawImage(a.canvas,0,0);end()
  }else expose(t,t,pose)
  texture()
}
function expose(t,frame,pose){
  startFrame()
  const p=poseAt(t)
  if(frame<cue.picture){
    if(p<6.2)desk(p,pose)
    if(p>5.35)monitorRack(p)
  }else if(frame<cue.abbey)comparison(p-9.6,0)
  else if(frame<cue.ring)fps(p-16.8)
  else if(frame<cue.snow)comparison(p-22.8,1)
  else if(frame<cue.coach)platform(p-30)
  else if(frame<cue.booth)knowHow(p-36)
  else if(frame<cue.panels)reelShow(t,frame)
  else if(frame<cue.pen)machine(mosaicPose(t))
  else finale(p-49.8)
  if(t<cue.booth){
    spannerPass(p-22.8)
    snowfall(p-30)
    express(p-36)
  }
  pageTurn((t-cue.booth)*1.12)
  iris(t)
  if(t>cue.pen-1.1)nibPass((t-cue.pen)*1.03)
}
