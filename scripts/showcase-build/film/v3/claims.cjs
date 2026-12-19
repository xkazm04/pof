// Read-only audit of the film's production figures against the local showcase.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..')
const text=name=>fs.readFileSync(path.join(root,name),'utf8')
const data=name=>JSON.parse(text(name))
const night=data('run/night1/status.json')
const day=data('run/status-day1.json')
const ids=Object.keys(night.lanes).sort()
assert.deepEqual(ids,Object.keys(day.lanes).sort())
assert.equal(ids.length,10)
const commits={}
for(const id of ids){
  const lane=night.lanes[id]
  // The supplied repository totals include the initial kit and brief.
  const count=Number(execFileSync('git',['rev-list','--count',
    '--until='+lane.lastEvent,'HEAD'],{cwd:path.join(root,'games',id),windowsHide:true}))
  commits[id]=count
  console.log(id,count)
}
for(const [id,n] of Object.entries({'browser-strategy':161,'mech-shooter':137,'hex-tbs':140,'wasteland-racing':193})){
  assert.equal(commits[id],n,id+' repository commits at the end of the run')
}
assert.equal(commits['wasteland-racing'],Math.max(...Object.values(commits)))
for(const [id,key,values] of [
  ['browser-strategy','max',[104,51]],['mech-shooter','max',[228,41]],['battle-chess','p95',[36,16]]
]){
  const pair=['report-day1','report'].map(report=>data(report+'/data/'+id+'.json').frames[key])
  console.log(id,key,pair.join(' -> '),'ms')
  assert.deepEqual(pair.map(Math.round),values)
}
assert.equal(data('report/data/decision-hero-story.json').frames.fps,1408)
const localized=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',hour:'2-digit',minute:'2-digit'})
const first=localized.format(new Date(day.startedAt))
const last=localized.format(new Date(Math.max(...ids.map(id=>Date.parse(night.lanes[id].lastEvent)))))
assert.equal(first,'19:08')
assert.equal(last,'08:04')
const logs=text('run/run.log')+'\n'+text('run/night1/run.log')
const turns=Array.from(logs.matchAll(/mm-dnd-rpg: [^\r\n]*?after (\d+) min/g),hit=>Number(hit[1]))
assert.equal(turns.length,4)
const duration=turns.reduce((sum,n)=>sum+n,0)
assert.equal(Math.round(duration/60),12)
const before=data('report-day1/data/browser-arpg.json').frames.fps,after=data('report/data/browser-arpg.json').frames.fps
assert.deepEqual([before,after],[137,298])
assert.match(text('showcase-site/index.html'),/137 to 298 fps [^<]*1080p/i)
console.log(ids.length,'games,',first,'to',last,'local')
console.log('The Last Seat Home',duration,'logged minutes. Bells of Cinder Abbey',before,'to',after,'FPS at 1080p.')
