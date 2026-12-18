// 1080p gameplay capture through CDP screencast (JPEG q92), one game at a time, idle GPU. Output raw/<id>.mp4 at constant 30 fps.
const {chromium}=require('C:/Users/kazda/kiro/pof/node_modules/@playwright/test');const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const ids=process.argv.slice(2);const OUT='C:/Users/kazda/kiro/poof-showcase/video/raw';
(async()=>{for(const id of ids){const dir=path.join(OUT,'_'+id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
const b=await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=d3d11','--ignore-gpu-blocklist','--mute-audio']});const p=await b.newPage({viewport:{width:1920,height:1080}});
await p.goto(`http://127.0.0.1:4400/play/${id}/?autoplay=1`);await p.waitForFunction(()=>window.__game?.ready===true,null,{timeout:60000});await p.waitForTimeout(1500);
const c=await p.context().newCDPSession(p);const frames=[];c.on('Page.screencastFrame',async f=>{frames.push(f.metadata.timestamp);fs.writeFileSync(path.join(dir,String(frames.length).padStart(5,'0')+'.jpg'),Buffer.from(f.data,'base64'));c.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})});
await c.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:1920,maxHeight:1080,everyNthFrame:1});await p.waitForTimeout(24000);await c.send('Page.stopScreencast');await b.close();
let list='';for(let i=0;i<frames.length;i++){const d=i+1<frames.length?frames[i+1]-frames[i]:1/30;list+=`file '${String(i+1).padStart(5,'0')}.jpg'\nduration ${Math.min(0.2,Math.max(0.001,d)).toFixed(4)}\n`}fs.writeFileSync(path.join(dir,'list.txt'),list);
spawnSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i','list.txt','-vf','fps=30,scale=1920:1080','-c:v','libx264','-crf','15','-preset','slow','-pix_fmt','yuv420p',path.join(OUT,id+'.mp4')],{cwd:dir});
console.log(id,frames.length,'frames',((frames.at(-1)-frames[0])).toFixed(1),'s');fs.rmSync(dir,{recursive:true,force:true})}})();
