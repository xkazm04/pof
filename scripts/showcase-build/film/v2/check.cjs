// Decode the encoded file, measure successive pictures, and check the tail
// against the supplied soundtrack and fade. No network or running server.
const {execFileSync}=require('node:child_process')
process.chdir(__dirname)
const file=process.argv[2]||'poof-behind-the-build-v2.mp4'
const run=(exe,args)=>execFileSync(exe,args,{maxBuffer:256*1024*1024,windowsHide:true})
const probe=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]))
const [v,a]=probe.streams
const check=(q,msg)=>{if(!q)throw Error(msg)}
check(v.codec_name==='h264' && v.width===1920 && v.height===1080 && v.pix_fmt==='yuv420p','Picture format')
check(v.profile==='High'&&v.level===41&&v.sample_aspect_ratio==='1:1'&&v.field_order==='progressive','Profile and scan')
check(v.color_space==='bt709' && v.color_range==='tv' &&
  v.color_transfer==='bt709'&&v.color_primaries==='bt709','BT.709 colour tags')
check(v.r_frame_rate==='30/1' && v.nb_frames==='1800' && Number(v.duration)===60,'Picture duration')
check(a.codec_name==='aac'&&a.channels===2&&Number(a.sample_rate)===44100&&Number(a.duration)>=59.98&&Math.abs(Number(a.duration)-60)<.04,'Audio')
check(Math.abs(Number(a.start_time)-Number(v.start_time))<.002,'Alignment')
// Check the actual presentation clock, including B frames, independently
// of the declared frame rate in the stream header.
const {packets}=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
  'packet=pts_time,duration_time,flags','-of','json',file]))
packets.sort((p,q)=>p.pts_time-q.pts_time)
check(packets.length===1800,'Number of video packets')
const keys=[]
for(const [i,p] of packets.entries()){
  check(Math.abs(p.pts_time*30-i)<.0001 && Math.abs(p.duration_time*30-1)<.0001,'Timestamp at frame '+i)
  if(p.flags.includes('K'))keys.push(i)
}
const gap=Math.max(...keys.map((f,i)=>(keys[i+1]??1800)-f))
check(gap<=60,'Keyframe spacing')
for(const beat of [0,2.4,5.4,9.6,16.8,19.2,22.8,30,36,43.2,49.8,54.8]){
  check(keys.includes(Math.round(30*beat)),'Missing cut keyframe at '+beat)
}
console.log(keys.length,'keyframes, longest interval',gap,'frames, all presentation timestamps aligned')
function decode(media,args){
  return run('ffmpeg',['-v','error','-xerror','-i',media,...args,'pipe:1'])
}
const sz=256*144
const frames=decode(file,['-an','-vf','scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
check(frames.length===1800*sz,'Missing pictures')
// Compare an unobstructed strip of the live game against the scheduled frame.
// Keep the original duplicates from the captures. Check the nearest +/-3
// frames so a stale seek cannot hide behind an animated graphic.
function validatePanel(media,start,end,offset,cx,cy,scale){
  const first=start+offset-3
  const source=decode('../src/'+media+'.mp4',['-an','-vf',
    'trim=start_frame='+first+':end_frame='+(end+offset+3)+',scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
  check(source.length===(end-start+6)*sz,'Incomplete source '+media)
  const errors=[]
  let total=0,maxLoss=0
  for(let i=start;i<end;i++){
    const costs=[]
    for(let d=-3;d<=3;d++){
      const origin=(i-start+3+d)*sz
      let loss=0,n=0
      for(let y=63;y<108;y++)for(let x=151;x<246;x++){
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
validatePanel('browser-arpg',303,481,-225,1445,506,.89)
validatePanel('jrpg',699,877,-339,1438,540,.798)
require('./screens.cjs')(frames,decode)
const steps=[]
for(let i=1;i<1800;i++){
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
const sampleRate=44100
const sound=(path,filters=[])=>{
  const buf=decode(path,['-vn',...filters,'-ac','2','-ar',String(sampleRate),'-f','f32le'])
  return new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)
}
const reference=sound('../music/music1.mp3',['-af','atrim=duration=60,afade=t=out:st=57:d=3'])
const track=sound(file)
function measure(from,to){
  let dot=0,direct=0,encoded=0,peak=0
  const start=Math.round(from*sampleRate)*2,end=Math.round(to*sampleRate)*2
  for(let i=start;i<end;i++){
    const x=reference[i],y=track[i]
    dot+=x*y;direct+=x*x;encoded+=y*y;peak=Math.max(peak,Math.abs(y))
  }
  console.log(from,'to',to,'s | waveform correlation', (dot/Math.sqrt(direct*encoded)).toFixed(5),
    '| peak dBFS', (20*Math.log10(peak)).toFixed(2))
  // For essentially silent sections measure absolute error instead of dividing
  // by a vanishing reference. Stereo samples avoid a +3 dB mono downmix.
  if(direct/(end-start)<1e-9){
    check((direct+encoded-2*dot)/(end-start)<1e-9,'Noise in silent tail')
  }else{
    check(dot/Math.sqrt(direct*encoded)>.97,'Audio differs at '+from)
    check(Math.abs(10*Math.log10(encoded/direct))<.25,'Audio gain at '+from)
  }
  check(peak<1,'Peak at '+from)
}
measure(0,9.6);measure(9.6,48);measure(48,57);measure(57,60);measure(59.9,60)
console.log('Checked',file,probe.format.size,'bytes, 1800 decoded frames, H.264 and stereo AAC')
