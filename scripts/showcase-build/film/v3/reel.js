'use strict'
// Film gate. A different game occupies each length of stock.
// Sampling the incoming image early means the projector can start
// showing the race while it is still visible on the edge of the desk.
const featured=[
  ['split',4,14], ['switchback',1,0], ['drift',0,8], ['tower',3,187],
  ['murder',9,266], ['midnight',6,0]
]
function reelIndex(t){
  if(t>=cue.reserved&&t<cue.murder)return -1
  return max(0,featured.findLastIndex(([name])=>t>=cue[name]))
}
function reelSources(t,play){
  const n=reelIndex(t)
  if(n<0)return
  const [cut,id,start]=featured[n]
  const f=round((t-cue[cut])*30)
  if(t<cue.light)return
  if(n===5&&t<92.9)return
  play(id,n===5?f-105:max(0,start+f))
}
function reelShutter(t){
  if(t<cue.booth+.48)return [.065,13]
  if(t>=cue.reserved&&t<cue.murder)return [0,1]
  if(t<cue.split)return t>cue.light?[.074,11]:[.12,6]
  if(abs(t-cue.switchback)<.94)return [.074,10]
  if(t>=51.1&&t<53.35)return [.08,9]
  if(t>=54.48&&t<56.8)return [.097,7]
  if(abs(t-cue.tower)<.51)return [.062,11]
  if(t>=cue.reserved-.48&&t<cue.reserved||t>=cue.murder&&t<cue.murder+.61)return [.065,10]
  if(t>=58.71&&t<cue.reserved)return [.10,7]
  if(t>=88.26&&t<91.86)return [.103,6]
  if(t>94.3&&t<96.13)return [0,1]
  return [.14,3]
}
// The review leader is the only shot that lives entirely in the gap.
// Each group of four punched dots corresponds to four actual low hits.
const meter=hits.filter(a=>a.kind==='kick'&&a.t>=cue.reserved&&a.t<cue.murder)
function leader(t){
  const beat=max(0,meter.findLastIndex(h=>h.t<=t))
  const bar=floor(beat/4)
  const age=t-meter[beat].t
  const push=1-smooth(age,0,.24)
  const run=t-cue.reserved
  rect(0,0,W,H,'#15141a')
  dots(0,0,W,H,'#fffada22',16,3.8)
  const tilt=-4
  at(960,543,tilt)
  const pitch=138
  for(const y of [-398,398]){
    line(-1400,y+46,1340,y+46,'#fffae266',2)
    line(-1400,y-46,1340,y-46,'#fffae266',2)
    seq(21,i=>box((i-10)*pitch-46+fract(run*.56)*pitch,y-26,74,52,8,cream))
  }
  splash(-403,-102,1.87,scarlet,97)
  sprite('reel',-567,0,557+8*push,-run*54)
  at(-567,0)
  circle(0,0,137,black,cream,6)
  circle(0,0,120,black,'#fffada77',2)
  label('BAR',0,-57,41,cream,'Press',.10)
  label(String(bar+1).padStart(2,'0'),0,27,118,yellow,'Press',.05)
  end()
  tag('FULL TRACK   /   REVIEW ONLY',174,-256,686,86,scarlet,{size:52,col:cream,r:1})
  word('RESERVED',263,-93,168,yellow,{width:958,r:0,depth:6,edge:cream,track:12})
  label('12 BARS FOR THE NEXT SEQUENCE',264,84,66,cream,'Press',.047,990)
  seq(12,i=>{
    const x=-234+84*i
    box(x,171,74,86,6,i<bar?scarlet:i===bar?yellow:'#282629',cream,2)
    seq(4,k=>circle(x+20+k%2*34,195+floor(k/2)*36,(i*4+k===beat?12:9),
      i*4+k<=beat?black:i===bar?'#bbaa46':'#675f53'))
  })
  end()
}
function reelShow(t,frame){
  const n=reelIndex(frame)
  if(n<0){leader(t);return}
  if(frame<cue.split){projectionist(t);return}
  if(n===0)floeRace(t)
  else if(n===1)switchbackAces(t)
  else if(n===2)lagoon(t)
  else if(n===3)tusklands(t)
  else if(n===4)murder(t)
  else midnight(t)
  sawCut(t)
  detonation(t)
  standard(t)
  clapper(t)
  ember(t)
}
