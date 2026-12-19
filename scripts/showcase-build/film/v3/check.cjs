// Decode the encoded file, measure successive pictures, and check the tail
// against the supplied soundtrack and fade. No network or running server.
const {execFileSync}=require('node:child_process')
process.chdir(__dirname)
const {cueFrame,editionFrame,keyframes,slotFrames,totalFrames}=require('./timeline.js')
const {save}=require('./music.cjs')
const full=process.argv.includes('--full')
const file=process.argv.slice(2).find(x=>x!=='--full')||(full?'review-full-timeline.mp4':'poof-behind-the-build-v3.mp4')
const count=totalFrames(full),duration=count/30,extra=full?slotFrames:0
const run=(exe,args)=>execFileSync(exe,args,{maxBuffer:256*1024*1024,windowsHide:true})
const probe=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]))
const [v,a]=probe.streams
const check=(q,msg)=>{if(!q)throw Error(msg)}
check(v.codec_name==='h264' && v.width===1920 && v.height===1080 && v.pix_fmt==='yuv420p','Picture format')
check(v.profile==='High'&&v.level===41&&v.sample_aspect_ratio==='1:1'&&v.field_order==='progressive','Profile and scan')
check(v.color_space==='bt709' && v.color_range==='tv' &&
  v.color_transfer==='bt709'&&v.color_primaries==='bt709','BT.709 colour tags')
check(v.r_frame_rate==='30/1' && Number(v.nb_frames)===count && Number(v.duration)===duration && Number(probe.format.duration)===duration,'Picture duration')
check(a.codec_name==='aac'&&a.channels===2&&Number(a.sample_rate)===48000&&Math.abs(Number(a.duration)-duration)<.002,'Audio')
check(Math.abs(Number(a.start_time)-Number(v.start_time))<.002,'Alignment')
// Check the actual presentation clock, including B frames, independently
// of the declared frame rate in the stream header.
const {packets}=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
  'packet=pts_time,duration_time,flags','-of','json',file]))
packets.sort((p,q)=>p.pts_time-q.pts_time)
check(packets.length===count,'Number of video packets')
const keys=[]
for(const [i,p] of packets.entries()){
  check(Math.abs(p.pts_time*30-i)<.0001 && Math.abs(p.duration_time*30-1)<.0001,'Timestamp at frame '+i)
  if(p.flags.includes('K'))keys.push(i)
}
const gap=Math.max(...keys.map((f,i)=>(keys[i+1]??count)-f))
check(gap<=60,'Keyframe spacing')
for(const beat of keyframes(full))check(keys.includes(beat),'Missing cut keyframe at '+beat)
console.log(keys.length,'keyframes, longest interval',gap,'frames, all presentation timestamps aligned')
function decode(media,args){
  return run('ffmpeg',['-v','error','-xerror','-i',media,...args,'pipe:1'])
}
const sz=256*144
const frames=decode(file,['-an','-vf','scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
check(frames.length===count*sz,'Missing pictures')
// The two encode presets have different quantisation. Check every shared
// picture in order, allowing for codec noise while crossing the insertion.
if(full){
  const cut=decode('poof-behind-the-build-v3.mp4',['-an','-vf','scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
  const {songFrame}=require('./timeline.js')
  check(cut.length===totalFrames(false)*sz,'Incomplete release')
  let sum=0,worst=0,where=0
  for(let f=0;f<totalFrames(false);f++){
    const source=songFrame(f)
    let diff=0
    for(let i=0;i<sz;i++)diff+=Math.abs(cut[f*sz+i]-frames[source*sz+i])
    diff/=sz
    sum+=diff
    if(diff>worst){worst=diff;where=f}
  }
  console.log('Shared shots across editions | mean absolute luma error',(sum/totalFrames(false)).toFixed(3),
    'worst',worst.toFixed(3),'at release frame',where)
  check(worst<2.5,'Inserted timeline diverges from release at '+where)
}
// Compare an unobstructed strip of the live game against the scheduled frame.
// Keep the original duplicates from the captures. Check the nearest +/-3
// frames so a stale seek cannot hide behind an animated graphic.
function validatePanel(media,start,end,offset,xPos,yPos,z,rect=[151,63,246,108]){
  const [x0,y0,x1,y1]=rect
  const first=start+offset-3
  const source=decode('../src/'+media+'.mp4',['-an','-vf',
    'trim=start_frame='+first+':end_frame='+(end+offset+3)+',scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
  check(source.length===(end-start+6)*sz,'Incomplete source '+media)
  const errors=[]
  let total=0,maxLoss=0
  for(let i=start;i<end;i++){
    const [cx,cy,scale]=typeof z==='function'?z(i):[xPos,yPos,z]
    const costs=[]
    for(let d=-3;d<=3;d++){
      const origin=(i-start+3+d)*sz
      let loss=0,n=0
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const sx=127.5+(x+.5-cx/7.5)/scale,sy=71.5+(y+.5-cy/7.5)/scale
        const fx=Math.floor(sx),fy=Math.floor(sy)
        const h=sy-fy,w=sx-fx,p=origin+fy*256+fx
        const expected=(1-h)*(source[p]*(1-w)+source[p+1]*w)+h*(source[p+256]*(1-w)+source[p+257]*w)
        loss+=Math.abs(expected*.958-frames[sz*i+256*y+x])
        n++
      }
      costs.push(loss/n)
    }
    const best=Math.min(...costs)
    const excess=costs[3]-best
    if(excess>1.5)errors.push([i,costs.indexOf(best)-3,+excess.toFixed(2)])
    total+=costs[3]
    maxLoss=Math.max(maxLoss,costs[3])
  }
  console.log(media,start,'through',end-1,'mean luma error',(total/(end-start)).toFixed(2),
    'max',maxLoss.toFixed(2),'timing discrepancies',errors.length,errors.slice(0,5))
  check(maxLoss<15&&errors.length===0,'Live panel alignment in '+media)
}
validatePanel('browser-arpg',294,468,63-cueFrame.picture,1445,506,.89)
validatePanel('jrpg',676,843,462-cueFrame.clash,1438,540,.798)
validatePanel('mm-dnd-rpg',905,1024,292-cueFrame.snow,960,540,1,[44,47,146,101])
validatePanel('crpg-fallout',1092,1226,114-cueFrame.coach,960,540,1,[30,29,116,62])
validatePanel('wasteland-racing',1311,1426,14-cueFrame.split,960,540,1,[96,55,172,113])
validatePanel('mech-shooter',1467,1535,-cueFrame.switchback,960,540,1,[101,47,190,118])
validatePanel('browser-strategy',1608,1648,8-cueFrame.drift,0,0,i=>{
  const u=Math.min(1,Math.max(0,(i/30-53.35)/1.9))
  const z=1.164-.058*u*u*(3-2*u)
  return [960-960*(z-1),540-270*(z-1),z]
},[49,52,145,98])
validatePanel('hex-tbs',1742,1765,187-cueFrame.tower,960,540,1,[20,38,124,103])
const chessOffset=266-editionFrame(cueFrame.murder,full)
for(const [a,b] of [[1912,1956],[1971,1994]])validatePanel('battle-chess',a+extra,b+extra,chessOffset,1189,540,1.076,[114,46,232,114])
validatePanel('decision-hero-story',2176+extra,2226+extra,-105-editionFrame(cueFrame.midnight,full),960,540,1,[55,41,194,125])
require('./screens.cjs')(frames,decode,editionFrame(cueFrame.panels,full))
const steps=[]
for(let i=1;i<count;i++){
  let diff=0,light=0,dark=0
  for(let k=i*sz;k<(i+1)*sz;k++){
    diff+=Math.abs(frames[k]-frames[k-sz])
    light+=frames[k]>240
    dark+=frames[k]<17
  }
  steps.push({frame:i,sec:(i/30).toFixed(3),delta:+(diff/sz).toFixed(3),light:light/sz,dark:dark/sz})
}
const nearlyStill=steps.filter(s=>s.delta<.15)
console.log('Nearly identical frames',nearlyStill.map(s=>s.frame).join(' '))
console.log('Bright wash',steps.filter(s=>s.light>.94).map(s=>s.frame).join(' '))
console.log('Dark wash',steps.filter(s=>s.dark>.94).map(s=>s.frame).join(' '))
console.log('Largest luma changes',steps.sort((a,b)=>b.delta-a.delta).slice(0,14).map(s=>s.sec+'s ('+s.delta+')').join(', '))
const sampleRate=48000
const sound=(path,filters=[])=>{
  const buf=decode(path,['-vn',...filters,'-ac','2','-ar',String(sampleRate),'-f','f32le'])
  return new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)
}
const reference=sound(save(full))
const track=sound(file)
function measure(from,to){
  let dot=0,direct=0,encoded=0,peak=0
  const start=Math.round(from*sampleRate)*2,end=Math.round(to*sampleRate)*2
  for(let i=start;i<end;i++){
    const x=reference[i],y=track[i]
    dot+=x*y;direct+=x*x;encoded+=y*y;peak=Math.max(peak,Math.abs(y))
  }
  const quiet=direct/(end-start)<1e-9
  console.log(from,'to',to,'s |',quiet?'silent tail':('waveform correlation '+(dot/Math.sqrt(direct*encoded)).toFixed(5)),
    '|',peak?'peak '+(20*Math.log10(peak)).toFixed(2)+' dBFS':'digital silence')
  // For essentially silent sections measure absolute error instead of dividing
  // by a vanishing reference. Stereo samples avoid a +3 dB mono downmix.
  if(quiet){
    check((direct+encoded-2*dot)/(end-start)<1e-9,'Noise in silent tail')
  }else{
    check(dot/Math.sqrt(direct*encoded)>.97,'Audio differs at '+from)
    check(Math.abs(10*Math.log10(encoded/direct))<.25,'Audio gain at '+from)
  }
  check(peak<1,'Peak at '+from)
}
measure(0,15.2);measure(15.2,54.6);measure(54.6,61.65)
measure(61.65,61.76)
if(full)measure(61.76,83.32)
measure(full?83.32:61.76,duration-3)
measure(duration-3,duration)
measure(duration-.1,duration)
console.log('Checked',file,probe.format.size,'bytes,',count,'decoded frames, H.264 and stereo AAC')
