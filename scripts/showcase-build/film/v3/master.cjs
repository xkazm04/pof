// Film v3 release manifest. All paths are relative to v3. A re-recording
// goes in work/ so testing a later edit cannot replace the reference.
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const assert=require('node:assert/strict')
const {editionFrame,totalFrames}=require('./timeline.js')
const movies=['poof-behind-the-build-v3.mp4','review-full-timeline.mp4']
function frameFile(f,full){
  const cut=editionFrame(f)
  if(!full)return 'frames/'+String(f).padStart(5,'0')+'.png'
  if(cut!=null&&cut<totalFrames(false))return frameFile(cut,false)
  return 'work/full/'+String(f).padStart(5,'0')+'.png'
}
function reference(){
  const raw=fs.readFileSync(path.join(__dirname,'master.sha256'),'ascii')
  const map=new Map()
  for(const line of raw.trim().split(/\r?\n/)){
    const [sum,file]=line.split('  ')
    assert.match(sum,/^[a-f0-9]{64}$/)
    assert(file&&!map.has(file),'Invalid manifest entry '+file)
    map.set(file,sum)
  }
  assert.equal(map.size,movies.length+totalFrames(true),'Unexpected manifest length')
  return map
}
function digest(file){
  return createHash('sha256').update(fs.readFileSync(path.join(__dirname,file))).digest('hex')
}
if(require.main===module){
  const record=process.argv.includes('--record')
  const list=movies.slice()
  if(record||process.argv.includes('--cached')){
    for(let i=0;i<totalFrames(true);i++)list.push(frameFile(i,true))
    assert.equal(new Set(list).size,list.length,'Duplicated input to the full edit')
  }
  if(record){
    const target=path.join(__dirname,'work','master.sha256')
    const lines=list.map(file=>digest(file)+'  '+file)
    fs.writeFileSync(target,lines.join('\n')+'\n','ascii')
    console.log('Recorded',list.length,'checksums in',target)
  }else{
    const map=reference()
    for(const file of list)assert.equal(digest(file),map.get(file),file)
    console.log('Matched',list.length,'files against master.sha256')
  }
}
module.exports={frameFile,reference}
