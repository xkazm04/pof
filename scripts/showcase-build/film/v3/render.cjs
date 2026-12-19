// Run from the video repository. The server and Chrome are only alive for the render.
const { chromium } = require('C:/Users/kazda/kiro/pof/node_modules/@playwright/test')
const { spawn } = require('node:child_process')
const fs = require('node:fs'), path = require('node:path')
const {createHash} = require('node:crypto')
const {totalFrames,frameRate}=require('./timeline.js')
const {frameFile,reference}=require('./master.cjs')
const { parseArgs } = require('node:util')
const { values: opt } = parseArgs({options:{
  stills:{type:'string'}, from:{type:'string',default:'0'}, to:{type:'string'}, full:{type:'boolean'},
  port:{type:'string',default:'4430'}, page:{type:'string',default:'comp.html'},
  scale:{type:'string',default:'1'}, png:{type:'boolean'}, verify:{type:'boolean'},
  dir:{type:'string'}, draft:{type:'boolean'}, resume:{type:'boolean'}, compare:{type:'boolean'},
  'check-assembly':{type:'boolean'}, order:{type:'string'}, reference:{type:'boolean'}
}})
// Render the uncut clock independently and read the exact two caches
// from which encode.cjs assembles it. Only the gap and tail live in full.
const assembly=opt['check-assembly']
if(assembly){
  if(opt.stills||opt.dir)throw Error('Use the numbered release and full caches for --check-assembly')
  opt.compare=true
  opt.full=true
}
const hashesOnDisk=opt.reference?reference():null
if(hashesOnDisk){
  if(assembly||opt.dir||opt.draft)throw Error('--reference checks the final master directly, without any cached images')
  opt.scale='2'
  opt.png=opt.compare=true
}
if(opt.order&&!opt.compare)throw Error('--order requires --compare, --reference or --check-assembly')
const order=opt.order??'reverse'
if(!['forward','reverse','jump'].includes(order))throw Error('Use --order forward, reverse or jump')
// A fixed step near 38% of the duration sends each seek far from the
// last one. A coprime step traverses the whole interval exactly once.
function visits(times){
  if(order==='forward'||times.length<2)return times
  if(order==='reverse')return times.reverse()
  const n=times.length
  const gcd=(a,b)=>b?gcd(b,a%b):a
  let step=Math.round(n*.382)
  while(gcd(n,step)!==1)step++
  console.log('Checking',n,'frames with a jump of',step,'positions modulo',n)
  return times.map((_,i)=>times[(i*step)%n])
}
const count=totalFrames(opt.full)
opt.to??=String(count)
if (opt.resume && opt.verify) throw Error('Use --verify without --resume to compare every frame')
if (opt.compare && (opt.verify||opt.resume)) throw Error('Comparison always reads every requested frame without writing')
if (!['1','2','3'].includes(opt.scale)) throw Error('Scale must be 1, 2 or 3')
if (!opt.stills && (![opt.from,opt.to].every(v=>Number.isInteger(+v))||+opt.to>count||+opt.from<0||+opt.to<=+opt.from))
  throw Error('Choose a nonempty frame range inside [0,'+count+')')
const origin = 'http://127.0.0.1:' + (+opt.port)
const url = origin + '/video/v3/' + opt.page + '?scale=' + (+opt.scale) + (opt.draft?'&draft':'') + (opt.full?'&full':'')
const folder = path.resolve(__dirname, opt.dir || (opt.full ? (opt.stills?'work/full-stills':'work/full') : opt.stills?'stills':'frames'))
if (!folder.startsWith(__dirname + path.sep)) throw Error('Output must be in v3')
let server, browser, stopped = false
const pause = ms => new Promise(ok=>setTimeout(ok,ms))
async function ready() {
  try {return (await fetch(url,{signal:AbortSignal.timeout(800)})).ok}
  catch {return false}
}
async function start() {
  if (await ready()) return
  server = spawn(process.execPath,[path.join(__dirname,'../serve-root.mjs'),opt.port],{windowsHide:true,stdio:'inherit'})
  console.log('Serving via PID',server.pid)
  for(let i=0;i<60;i++) {
    await pause(100)
    if(await ready())return
    if(server.exitCode!==null)break
  }
  throw Error('Failed to reach '+url)
}
function stop() {
  stopped = true
  if (server && server.exitCode===null && !server.killed)server.kill()
}
process.on('exit',stop)
process.on('SIGINT',()=>{stop();process.exitCode=130})
async function run(){
  await start()
  browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--mute-audio','--disable-accelerated-video-decode','--disable-accelerated-2d-canvas',
    '--disable-background-timer-throttling','--force-color-profile=srgb']})
  const p=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e);console.error(e)})
  p.on('console',e=>{if(e.type()==='error')console.error(e.text())})
  await p.goto(url,{waitUntil:'load'})
  await p.evaluate(()=>document.fonts.ready)
  let times=opt.stills ? opt.stills.split(',').map(Number) : Array.from({length:opt.to-opt.from},(_,i)=>(i+Number(opt.from))/30)
  if(times.some(t=>!Number.isFinite(t)||t<0||t>count/30))throw Error('Still time must be in [0,'+count/30+']')
  if(hashesOnDisk)times=times.map(t=>Math.min(count-1,Math.round(t*frameRate))/frameRate)
  const ext=opt.png?'png':'jpg'
  if(!opt.compare)fs.mkdirSync(folder,{recursive:true})
  const sequence=opt.compare?visits(times):opt.verify?times.concat([...times].reverse()):times
  const t0=Date.now(),hashes=new Map(),mismatch=[]
  for (const [i,t] of sequence.entries()){
    if(stopped)break
    if(errors.length)throw errors[0]
    const index=Math.round(t*30)
    const key=opt.stills&&!hashesOnDisk?'s'+String(t).replace('.','_'):String(index).padStart(5,'0')
    const name=frameFile(index,opt.full).replace(/\.png$/,'.'+ext)
    const file=assembly?path.join(__dirname,name):path.join(folder,key+'.'+ext)
    if(opt.resume && fs.existsSync(file))continue
    const base=await p.evaluate(async ({t,ext,compare})=>{
      await window.render(t)
      const b64=document.getElementById('film').toDataURL(ext==='png'?'image/png':'image/jpeg',.98).split(',')[1]
      if(!compare)return b64
      // Only a digest crosses the browser connection for read-only checks.
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(b64):Uint8Array.from(atob(b64),s=>s.charCodeAt(0))
      const hash=await crypto.subtle.digest('SHA-256',bytes)
      return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')
    },{t,ext,compare:!!opt.compare})
    if(opt.compare){
      const expected=hashesOnDisk?hashesOnDisk.get(name):createHash('sha256').update(fs.readFileSync(file)).digest('hex')
      if(expected!==base){
        mismatch.push(key)
        console.error('Mismatch at',key,'against',hashesOnDisk?name:file)
      }
      if(i%60===0)console.log('checked',i+1,'of',times.length,'at',key,Math.round((Date.now()-t0)/1000)+' s')
      continue
    }
    const data=Buffer.from(base,'base64')
    if(opt.verify){
      const hash=createHash('sha256').update(data).digest('hex')
      if(hashes.has(key) && hashes.get(key)!==hash)throw Error('Non-repeatable frame '+key)
      hashes.set(key,hash)
    }
    // A resumed export only sees complete frames if Chrome is interrupted.
    if(!data.length)throw Error('Empty frame '+key)
    const temp=file+'.'+process.pid+'.part'
    fs.writeFileSync(temp,data)
    fs.renameSync(temp,file)
    if(!opt.stills && i%60===0) console.log('frame',key,Math.round((Date.now()-t0)/1000)+' s')
  }
  if(errors.length)throw errors[0]
  if(stopped)throw Error('Interrupted')
  if(mismatch.length)throw Error(mismatch.length+' non-matching frames: '+mismatch.join(', '))
  console.log(opt.compare?'Matched ('+order+')':'Rendered',times.length,ext,'in',((Date.now()-t0)/1000).toFixed(1)+' s',opt.verify?'with verified reverse seeks':'')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{try{await browser?.close()}finally{stop()}})
