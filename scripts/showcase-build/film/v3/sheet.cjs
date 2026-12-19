// Contact sheets from an encoded MP4, --stills or sequential frames.
const sharp=require('C:/Users/kazda/kiro/pof/node_modules/sharp')
const path=require('node:path'),fs=require('node:fs')
const overview=[
  28,114,153,237,          // agent, night, dawn, wall
  316,389,456,586,         // pencil, ink, picture and frame rate
  660,716,781,841,         // wrench, pencil, punch and morning
  930,1064,1205,1256,      // ticket, express, notebook and turn
  1294,1390,1444,1508,     // projector, race, saw, boost
  1561,1627,1688,1711,     // heat sink, lagoon, tow and dock
  1744,1802,1837,1853,     // Tusklands, arrow, blessing and slate
  1888,1969,2033,2073,     // chess, timing, candle and pencils
  2112,2130,2192,2248,     // ink, fire, actual game and iris
  2264,2314,2406,2433,     // cards, agents, laptop and pen
  2455,2484,2570,2631      // maker, worlds, question and invitation
]
const review=process.argv[2]==='--review'
const [list,cols='2',size='640',dir='stills',ext='jpg',out='work/sheet.jpg']=review?
 [overview.map(i=>i/30).join(','),'4','496',process.argv[3]||'poof-behind-the-build-v3.mp4','jpg',process.argv[4]||'review.jpg']:process.argv.slice(2)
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
    '<svg width="'+w+'" height="29"><rect width="'+Math.round(frame/2700*w)+'" height="2" fill="#efff08"/>'+
    '<text x="9" y="21" font-family="Consolas,monospace" font-size="16" fill="#fff8e4">0'+Math.floor(frame/1800)+':'+((frame%1800)/30).toFixed(3).padStart(6,'0')+'</text>'+
    '<text x="'+(w-12)+'" y="21" text-anchor="end" font-family="Consolas,monospace" font-size="15" fill="#bcb9ac">F '+String(frame).padStart(4,'0')+'</text></svg>':
    '<svg width="200" height="20"><text x="5" y="15" font-size="14" fill="#EEE">'+secs+'</text></svg>'
  layers.push({input:Buffer.from(label),left,top:top+h})
 }
 await sharp({create:{width:w*n,height:(h+gap)*Math.ceil(times.length/n),channels:3,background:review?'#141210':'#292828'}}).composite(layers).jpeg({quality:93}).toFile(path.resolve(__dirname,out))
}
run()
