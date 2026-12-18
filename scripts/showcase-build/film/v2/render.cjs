// Run from the video repository. The server and Chrome are only alive for the render.
const { chromium } = require('C:/Users/kazda/kiro/pof/node_modules/@playwright/test')
const { spawn } = require('node:child_process')
const fs = require('node:fs'), path = require('node:path')
const {createHash} = require('node:crypto')
const { parseArgs } = require('node:util')
const { values: opt } = parseArgs({options:{
  stills:{type:'string'}, from:{type:'string',default:'0'}, to:{type:'string',default:'1800'},
  port:{type:'string',default:'4430'}, page:{type:'string',default:'comp.html'},
  scale:{type:'string',default:'1'}, png:{type:'boolean'}, verify:{type:'boolean'},
  dir:{type:'string'}, draft:{type:'boolean'}, resume:{type:'boolean'}, compare:{type:'boolean'}
}})
if (opt.resume && opt.verify) throw Error('Use --verify without --resume to compare every frame')
if (opt.compare && (opt.verify||opt.resume)) throw Error('Comparison always reads every requested frame without writing')
if (!['1','2','3'].includes(opt.scale)) throw Error('Scale must be 1, 2 or 3')
if (!opt.stills && (![opt.from,opt.to].every(v=>Number.isInteger(+v))||+opt.to>1800||+opt.from<0||+opt.to<=+opt.from))
  throw Error('Choose a nonempty frame range inside [0,1800)')
const origin = 'http://127.0.0.1:' + (+opt.port)
const url = origin + '/video/v2/' + opt.page + '?scale=' + (+opt.scale) + (opt.draft?'&draft':'')
const folder = path.resolve(__dirname, opt.dir || (opt.stills ? 'stills' : 'frames'))
if (!folder.startsWith(__dirname + path.sep)) throw Error('Output must be in v2')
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
  const times=opt.stills ? opt.stills.split(',').map(Number) : Array.from({length:opt.to-opt.from},(_,i)=>(i+Number(opt.from))/30)
  if(times.some(t=>!Number.isFinite(t)||t<0||t>60))throw Error('Still time must be in [0,60]')
  const ext=opt.png?'png':'jpg'
  if(opt.compare)times.reverse()
  else fs.mkdirSync(folder,{recursive:true})
  const t0=Date.now(),hashes=new Map(),mismatch=[]
  for (const [i,t] of (opt.verify?times.concat([...times].reverse()):times).entries()){
    if(stopped)break
    if(errors.length)throw errors[0]
    const key=opt.stills?'s'+String(t).replace('.','_'):String(Math.round(t*30)).padStart(5,'0')
    const file=path.join(folder,key+'.'+ext)
    if(opt.resume && fs.existsSync(file))continue
    const base=await p.evaluate(async ({t,ext,compare})=>{
      await window.render(t)
      const b64=document.getElementById('film').toDataURL(ext==='png'?'image/png':'image/jpeg',.98).split(',')[1]
      if(!compare)return b64
      // Only a digest crosses the browser connection for read-only checks.
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b64))
      return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')
    },{t,ext,compare:!!opt.compare})
    if(opt.compare){
      const stored=fs.readFileSync(file,'base64')
      if(createHash('sha256').update(stored).digest('hex')!==base){
        mismatch.push(key)
        console.error('Mismatch at',key)
      }
      if(i%60===0)console.log('compared through',key,Math.round((Date.now()-t0)/1000)+' s')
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
  console.log(opt.compare?'Matched in reverse':'Rendered',times.length,ext,'in',((Date.now()-t0)/1000).toFixed(1)+' s',opt.verify?'with verified reverse seeks':'')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{try{await browser?.close()}finally{stop()}})
