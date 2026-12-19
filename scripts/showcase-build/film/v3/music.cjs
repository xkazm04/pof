// Sample-accurate edit of the supplied 16-bit stereo master. One sample pair
// every 1/48000 s and exactly 1600 pairs per film frame.
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {frameRate,reservedSlot,slotFrames,slotIn,slotOut,songFrame,editionFrame,
  totalFrames,cueMs,cueFrame}=require('./timeline.js')
const {score}=require('./score.js')
const rate=48000, stride=4
const song=path.resolve(__dirname,'../music/pipe-polyrhythm.wav')
const sampleIn=Math.round(reservedSlot.startS*rate)
const sampleOut=Math.round(reservedSlot.endS*rate)
const jump=sampleOut-sampleIn
// Cross at the front of the attack, before the loud low-frequency crest.
// 36 ms before to 3 ms after the sync point. Each channel has the same gain.
const before=1728,after=144
function read(){
  const wav=fs.readFileSync(song)
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  assert.equal(wav.toString('ascii',8,12),'WAVE')
  const chunks={}
  for(let i=12;i+8<=wav.length;){
    const len=wav.readUInt32LE(i+4)
    chunks[wav.toString('ascii',i,i+4)]=wav.subarray(i+8,i+8+len)
    i+=8+len+(len%2)
  }
  const format=chunks['fmt ']
  assert.deepEqual([format.readUInt16LE(0),format.readUInt16LE(2),format.readUInt32LE(4),format.readUInt16LE(14)],[1,2,rate,16])
  assert.equal(chunks.data.length,112*rate*stride)
  return chunks.data
}
function edit(full=false) {
  const x=read(), n=totalFrames(full)*rate/frameRate
  const y=Buffer.alloc(n*stride)
  if(full) x.copy(y)
  else {
    x.copy(y,0,0,(sampleIn-before)*stride)
    for(let i=-before;i<after;i++){
      const q=(i+before)/(before+after-1)*Math.PI/2
      for(const ch of [0,2]){
        const j=(sampleIn+i)*stride+ch
        const value=Math.round(Math.cos(q)*x.readInt16LE(j)+Math.sin(q)*x.readInt16LE(j+jump*stride))
        y.writeInt16LE(value,j)
      }
    }
    x.copy(y,(sampleIn+after)*stride,(sampleOut+after)*stride,(n+jump)*stride)
  }
  const fade=3*rate
  for(let i=n-fade;i<n;i++)for(const c of [0,2]){
    const j=i*stride+c
    y.writeInt16LE(Math.round(y.readInt16LE(j)*(n-i-1)/(fade-1)),j)
  }
  return y
}
function header(bytes){
  const h=Buffer.alloc(44)
  h.write('RIFF',0);h.writeUInt32LE(bytes+36,4)
  h.write('WAVEfmt ',8);h.writeUInt32LE(16,16)
  h.writeUInt16LE(1,20);h.writeUInt16LE(2,22)
  h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*stride,28)
  h.writeUInt16LE(stride,32);h.writeUInt16LE(16,34)
  h.write('data',36);h.writeUInt32LE(bytes,40)
  return h
}
function save(full=false){
  const target=path.resolve(__dirname,'work',full?'full.wav':'cut.wav')
  fs.mkdirSync(path.dirname(target),{recursive:true})
  const signal=edit(full)
  fs.writeFileSync(target,Buffer.concat([header(signal.length),signal]))
  return target
}
function check(){
  assert.equal(slotFrames*rate/frameRate,jump)
  const kicks=score.filter(([ms,k])=>k==='kick' && ms>=1000*reservedSlot.startS && ms<1000*reservedSlot.endS)
  assert.equal(kicks.length,4*reservedSlot.bars)
  const bars=kicks.filter((_,i)=>!(i%4)).map(([ms])=>ms)
  for(const [name,ms] of Object.entries(cueMs)){
    assert(!ms || score.some(([v])=>v===ms),'Missing music cue '+name)
  }
  assert.equal(cueFrame.reserved,slotIn)
  assert.equal(cueFrame.murder,slotOut)
  for(let i=0;i<totalFrames(false);i++)assert.equal(editionFrame(songFrame(i)),i)
  const x=read(),y=edit(false)
  const p=(sampleIn-before)*stride,r=(sampleIn+after)*stride
  assert(x.subarray(0,p).equals(y.subarray(0,p)))
  assert(x.subarray(r+jump*stride,(87*rate+jump)*stride).equals(y.subarray(r,87*rate*stride)))
  assert.equal(y.readUInt32LE(y.length-stride),0)
  let tail=0
  for(let i=y.length+jump*stride;i<x.length;i+=2)tail=Math.max(tail,Math.abs(x.readInt16LE(i)))
  console.log('Bar starts (ms)',bars.join(' '))
  console.log('Edit',sampleIn,sampleOut,'samples per channel, crossfade',(before+after)*1000/rate,'ms')
  console.log('Slot',slotIn,'through',slotOut-1,'frames, removed tail peak',(20*Math.log10(tail/32768)).toFixed(2),'dBFS')
}
if(require.main===module){
  check()
  console.log(save(process.argv.includes('--full')))
}
module.exports={save,check,edit,song,sampleIn,sampleOut,before,after}
