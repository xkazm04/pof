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
let total=0
for(const id of ids){
  const lane=night.lanes[id]
  const count=Number(execFileSync('git',['rev-list','--count','--since='+night.startedAt,
    '--until='+lane.lastEvent,'HEAD'],{cwd:path.join(root,'games',id),windowsHide:true}))
  total+=count
  console.log(id,count)
}
assert.equal(total,1303)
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
console.log(ids.length,'games,',total,'overnight commits,',first,'to',last,'local')
console.log('The Last Seat Home',duration,'logged minutes. Bells of Cinder Abbey',before,'to',after,'FPS at 1080p.')
