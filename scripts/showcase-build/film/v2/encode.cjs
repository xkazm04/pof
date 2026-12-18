// Input can be 1x stills or supersampled PNGs. FFmpeg downsamples before chroma
// subsampling. Explicit matrices keep the printed red and yellow consistent.
const {spawnSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const [dir='frames',ext='png',out='poof-behind-the-build-v2.mp4',preset='slow']=process.argv.slice(2)
process.chdir(__dirname)
for(const name of [dir,out]){
  if(!path.resolve(name).startsWith(__dirname+path.sep))throw Error('Use paths inside v2')
}
for(let i=0;i<1800;i++){
  const name=path.join(dir,String(i).padStart(5,'0')+'.'+ext)
  if(!fs.existsSync(name)||fs.statSync(name).size<512)throw Error('Missing frame: '+name)
}
const scale='scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:out_range=tv:out_color_matrix=bt709'+(ext==='jpg'?':in_color_matrix=bt601':'')
// Set the tags on the filtered picture as well as the stream. Some builds
// of libx264 take the first frame's metadata over the encoder options.
const tags='setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
fs.mkdirSync('work',{recursive:true})
const pending='work/encode-'+process.pid+'.mp4'
const args=['-hide_banner','-nostdin','-loglevel','error','-y','-framerate','30','-start_number','0','-i',dir+'/%05d.'+ext,
  '-i','../music/music1.mp3','-map','0:v:0','-map','1:a:0','-t','60','-vf',scale+',format=yuv420p,setsar=1,'+tags,
  '-af','atrim=duration=60,asetpts=PTS-STARTPTS,afade=t=out:st=57:d=3',
  '-c:v','libx264','-preset',preset,'-tune','animation','-crf','17','-profile:v','high',
  '-level:v','4.1','-refs','4','-maxrate','50000k','-bufsize','62500k',
  '-g','60','-force_key_frames','2.4,5.4,9.6,16.8,19.2,22.8,30,36,43.2,49.8,54.8',
  '-pix_fmt','yuv420p','-colorspace','bt709',
  '-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
  '-c:a','aac','-b:a','256k','-movflags','+faststart+write_colr',
  '-metadata','title=Poof! Behind the Build','-metadata','artist=Poof',pending]
const run=(exe,args)=>{
  const r=spawnSync(exe,args,{stdio:'inherit',windowsHide:true})
  if(r.error)throw r.error
  if(r.status!==0)throw Error(exe+' failed with status '+r.status)
}
run('ffmpeg',args)
run('ffprobe',['-v','error','-show_entries','stream=codec_name,profile,level,sample_rate,width,height,pix_fmt,color_space,color_transfer,color_primaries,duration,nb_frames,r_frame_rate,bit_rate:format=duration,size','-of','json',pending])
fs.renameSync(pending,out)
