'use strict'
// Camera shutter in fractions of a frame, then the number of sub-exposures.
// The rostrum, ink and puppets have continuous motion. A captured 30 fps
// screen stays on one real source frame throughout each exposure.
const shutter=[
  [0,1.98,.20,3], [1.98,2.7,.07,10], [2.7,5.35,.15,4],
  [5.35,6.06,.08,11], [6.06,8.53,.1,4], [8.53,9.6,.075,11],
  [9.6,10.15,.095,10], [10.15,12,.12,7], [12,14.9,.13,4],
  [16,16.8,.11,8], [17,17.92,.1,3], [18.9,19.56,.1,3],
  [21.85,22.26,.1,3], [22.26,23.3,.07,11], [23.3,25.26,.10,7],
  [25.26,28.17,.1,4], [29.19,29.9,.11,8], [29.9,30.35,.06,10],
  [30.35,31.2,.15,3], [34.18,35.18,.15,6], [35.18,36.82,.076,12],
  [37,37.7,.13,8], [37.7,40.58,.15,4], [40.58,42.66,.15,2],
  [42.66,43.68,.06,14], [43.68,44.62,.105,9], [44.62,48.26,.14,4],
  [48.87,50.74,.082,10], [50.74,52.7,.125,9], [52.7,54.8,.125,5],
  [54.8,59.7,.20,3]
]
const quick=new URLSearchParams(location.search).has('draft')
const cuts=[0,9.6,16.8,19.2,60]
let accumulator
window.render=async t=>{
  await assetsReady
  const setting=!quick&&shutter.find(([a,b])=>t>=a&&t<b)
  const [,,width,samples]=setting||[0,0,0,1]
  const half=min(width/60,...cuts.map(u=>abs(t-u)*.999))
  const jobs=[]
  if(t+half>5.35&&t<9.6)for(let i=0;i<10;i++)if(t+half-fireAt[i]>=.47-1e-8)jobs.push(seek(i,rackTime(i,t)))
  if(t>=9.6&&t<22.8)jobs.push(seek(7,t-7.5))
  if(t>=22.8&&t<30)jobs.push(seek(2,11.50+t-22.8))
  if(t>=30&&t<36)jobs.push(seek(5,9.73+t-30))
  if(t>=36&&t<43.2)jobs.push(seek(8,3.8+t-36))
  if(t>=43.2&&t<49.8)for(let i=0;i<10;i++)jobs.push(seek(i,offsets[i]+t-43.2))
  await Promise.all(jobs)
  if(half>1e-7&&samples>1){
    const a=accumulator??=surface(canvas.width,canvas.height)
    for(let i=0;i<samples;i++){
      expose(t+half*((2*i+1)/samples-1),t)
      a.globalAlpha=1/(i+1)
      a.drawImage(canvas,0,0)
    }
    c.save();c.resetTransform();c.drawImage(a.canvas,0,0);end()
  }else expose(t,t)
  texture()
}
function expose(t,frame){
  startFrame()
  if(t<6.2)desk(t,frame)
  if(t>5.35&&t<9.6)monitorRack(t)
  if(t>=9.6&&t<16.8)comparison(t-9.6,0)
  if(frame>=16.8&&frame<22.8)fps(t-16.8)
  if(frame>=22.8&&frame<30)comparison(t-22.8,1)
  spannerPass(t-22.8)
  if(frame>=30&&frame<36)platform(t-30)
  if(frame>=36&&frame<43.2)knowHow(t-36)
  snowfall(t-30)
  express(t-36)
  if(frame>=43.2&&frame<49.8)machine(t-43.2)
  pageTurn(t-43.2)
  if(frame>=49.8)finale(t-49.8)
  nibPass(t-49.8)
}
