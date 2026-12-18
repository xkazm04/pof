// Contact sheets from an encoded MP4, --stills or sequential frames.
const sharp=require('C:/Users/kazda/kiro/pof/node_modules/sharp')
const path=require('node:path'),fs=require('node:fs')
const overview=[
  37,146,246,       // desk and monitors
  320,399,461,      // approved picture
  544,607,685,      // measurements and wipe
  728,806,849,      // evening and morning
  905,1005,1078,    // snow and train
  1218,1295,1319,   // notebook to ten panels
  1342,1460,1494,   // live games to pen
  1508,1543,1669    // maker to call to action
]
const review=process.argv[2]==='--review'
const [list,cols='2',size='640',dir='stills',ext='jpg',out='work/sheet.jpg']=review?
 [overview.map(i=>i/30).join(','),'3','560',process.argv[3]||'poof-behind-the-build-v2.mp4','jpg',process.argv[4]||'review.jpg']:process.argv.slice(2)
const times=list.split(',').map(Number), n=+cols, w=+size, h=Math.round(w*9/16)
function decodeSheet(){
  const {execFileSync}=require('node:child_process')
  const ids=[...new Set(times.map(t=>Math.round(t*30)))].sort((a,b)=>a-b)
  const select=ids.map(i=>'eq(n,'+i+')').join('+')
  const size=w*h*3
  const filter="select='"+select+"',scale="+w+":"+h+":flags=lanczos+accurate_rnd+full_chroma_int:in_range=tv:out_range=full:in_color_matrix=bt709"
  const frames=execFileSync('ffmpeg',['-v','error','-xerror','-i',path.resolve(__dirname,dir),
    '-vf',filter,'-an','-frames:v',String(ids.length),'-fps_mode','passthrough',
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:ids.length*size+65536,windowsHide:true})
  if(frames.length!==size*ids.length)throw Error('Missing frame in MP4')
  return new Map(ids.map((index,i)=>[index,frames.subarray(size*i,size*(i+1))]))
}
async function run(){
 const layers=[]
 const gap=review?29:20
 const decoded=/\.mp4$/i.test(dir)?decodeSheet():null
 fs.mkdirSync(path.dirname(path.resolve(__dirname,out)),{recursive:true})
 for(const [i,t] of times.entries()){
  const stem='s'+String(t).replace('.','_')
  const still=path.resolve(__dirname,dir,stem+'.'+ext)
  const src=fs.existsSync(still)?still:path.resolve(__dirname,dir,String(Math.round(t*30)).padStart(5,'0')+'.'+ext)
  const left=i%n*w,top=Math.floor(i/n)*(h+gap)
  const stillImage=decoded?
    sharp(decoded.get(Math.round(t*30)),{raw:{width:w,height:h,channels:3}}):
    sharp(src).resize(w,h)
  layers.push({input:await stillImage.png().toBuffer(),left,top})
  const frame=Math.round(t*30),secs=(frame/30).toFixed(3)
  const label=review?
    '<svg width="'+w+'" height="29"><rect width="'+Math.round(frame/1800*w)+'" height="2" fill="#efff08"/>'+
    '<text x="9" y="21" font-family="Consolas,monospace" font-size="16" fill="#fff8e4">00:'+secs.padStart(6,'0')+'</text>'+
    '<text x="'+(w-12)+'" y="21" text-anchor="end" font-family="Consolas,monospace" font-size="15" fill="#bcb9ac">F '+String(frame).padStart(4,'0')+'</text></svg>':
    '<svg width="200" height="20"><text x="5" y="15" font-size="14" fill="#EEE">'+secs+'</text></svg>'
  layers.push({input:Buffer.from(label),left,top:top+h})
 }
 await sharp({create:{width:w*n,height:(h+gap)*Math.ceil(times.length/n),channels:3,background:review?'#141210':'#292828'}}).composite(layers).jpeg({quality:93}).toFile(path.resolve(__dirname,out))
}
run()
