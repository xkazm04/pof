// Run from the video repository. The PCM cut already contains the fade.
// With --full only the reserved leader and the final silent frames need
// additional pictures. Concatenation is done on frame indices in RAM.
const {spawnSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const {parseArgs}=require('node:util')
const {totalFrames,frameRate,slotIn,slotOut,slotFrames,keyframes}=require('./timeline.js')
const {save,check}=require('./music.cjs')
const {values:opt,positionals}=parseArgs({options:{
  full:{type:'boolean'},extra:{type:'string',default:'work/full'},
  probe:{type:'boolean'}
},allowPositionals:true})
const full=!!opt.full
const [dir='frames',ext='png',out=full?'review-full-timeline.mp4':'poof-behind-the-build-v3.mp4',preset='slow']=positionals
process.chdir(__dirname)
for(const name of [dir,out,opt.extra]){
  if(!path.resolve(name).startsWith(__dirname+path.sep))throw Error('Use paths inside v3')
}
if(!['png','jpg'].includes(ext)||!out.endsWith('.mp4'))throw Error('Expected PNG/JPEG input and MP4 output')
const frames=totalFrames(full),duration=frames/frameRate
const segments=full?[
  [dir,0,slotIn],
  [opt.extra,slotIn,slotOut],
  [dir,slotIn,totalFrames(false)],
  [opt.extra,totalFrames(false)+slotFrames,frames]
]:[[dir,0,frames]]
const inputs=[],filters=[],labels=[]
let count=0
for(const [i,[folder,start,end]] of segments.entries()){
  for(let f=start;f<end;f++){
    const name=path.join(folder,String(f).padStart(5,'0')+'.'+ext)
    if(!fs.existsSync(name)||fs.statSync(name).size<512)throw Error('Missing frame: '+name)
    count++
  }
  inputs.push('-framerate',String(frameRate),'-threads','2','-start_number',String(start),'-i',folder+'/%05d.'+ext)
  filters.push('['+i+':v]trim=end_frame='+(end-start)+',setpts=N/('+frameRate+'*TB)[p'+i+']')
  labels.push('[p'+i+']')
}
if(count!==frames)throw Error('Edit length '+count)
check()
const pcm=save(full)
const scale='scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:out_range=tv:out_color_matrix=bt709'+(ext==='jpg'?':in_color_matrix=bt601':'')
const tags='setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
filters.push(labels.join('')+'concat=n='+segments.length+':v=1:a=0,settb=expr=1/30,setpts=N,'+
  scale+',format=yuv420p,setsar=1,'+tags+'[film]')
const pending='work/encode-'+process.pid+'.mp4'
const args=['-hide_banner','-nostdin','-loglevel','error','-y',...inputs,'-i',pcm,
  '-filter_complex',filters.join(';'),'-map','[film]','-map',segments.length+':a:0',
  '-t',String(duration),'-r',String(frameRate),'-fps_mode','cfr',
  '-c:v','libx264','-preset',preset,'-tune','animation','-crf',full?'22':'17','-profile:v','high',
  '-level:v','4.1','-refs','4','-maxrate','50000k','-bufsize','62500k',
  '-g','60','-force_key_frames',keyframes(full).map(f=>(f/frameRate).toFixed(7)).join(','),
  '-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
  '-c:a','aac','-b:a','256k','-ar','48000','-movflags','+faststart+write_colr',
  '-metadata','title=Poof! Behind the Build'+(full?' | Slot review':''),'-metadata','artist=Poof',pending]
const run=(exe,args)=>{
  const r=spawnSync(exe,args,{stdio:'inherit',windowsHide:true})
  if(r.error)throw r.error
  if(r.status!==0)throw Error(exe+' failed with status '+r.status)
}
console.log('Edit',segments,'frames',count,'audio',pcm)
if(opt.probe)process.exit(0)
run('ffmpeg',args)
run('ffprobe',['-v','error','-show_entries','stream=codec_name,profile,level,sample_rate,width,height,pix_fmt,color_space,color_transfer,color_primaries,duration,nb_frames,r_frame_rate,bit_rate:format=duration,size','-of','json',pending])
fs.renameSync(pending,out)
