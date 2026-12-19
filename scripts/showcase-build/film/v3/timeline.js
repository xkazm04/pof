'use strict'
// All edit decisions use the 112 s WAV clock. The 90 s edition skips
// 48 measured quarter-note lows, then trims the almost silent end.
// The downbeat peaks are at 61.690 and 83.260 s in the 5 ms analysis.
// A 647-frame interval also aligns the attacks to within 3.34 ms.
const reservedSlot = Object.freeze({startS:61.690, endS:83.256666666667, bars:12})
const frameRate = 30
const hitTime = ms=>Math.round(ms*frameRate/1000)/frameRate
const slotIn = Math.round(reservedSlot.startS*frameRate)
const slotOut = Math.round(reservedSlot.endS*frameRate)
const slotFrames = slotOut-slotIn
const totalFrames = full => (full ? 112 : 90) * frameRate
const songFrame = (f, full=false) => full || f<slotIn ? f : f+slotFrames
const editionFrame = (f, full=false) => full || f<slotIn ? f : f>=slotOut ? f-slotFrames : null

// Keys are names, values are measured milliseconds. The frame nearest
// each transient gets the pose, not the first frame AFTER the note.
const cueMs = Object.freeze({
  visor:0, desk:2420, enter:5150, wall:5605, games:6970,
  picture:9245, bell:12880, paint:14695, abbey:16510, reading:18775,
  ring:21960, clash:26030, snow:29205, ticket:31010,
  coach:35525, saved:39590, booth:41850, light:43205,
  split:43655, switchback:48165, drift:52675, tower:57635,
  reserved:61690, murder:83260, bishop:86845, midnight:88615,
  dinner:93915, panels:96540, machine:100900, pen:102670,
  logo:105310, question:106190, agent:107945
})
const cueFrame = Object.fromEntries(Object.entries(cueMs).map(([k,ms])=>[k,Math.round(ms*frameRate/1000)]))
const cue = Object.fromEntries(Object.entries(cueFrame).map(([k,f])=>[k,f/frameRate]))
const editPoints = ['visor','desk','wall','picture','abbey','reading','ring','snow','coach','booth',
  'split','switchback','drift','tower','reserved','murder','bishop','midnight','dinner','panels','machine','pen','logo','agent']
function keyframes(full=false){
  return editPoints.map(name=>editionFrame(cueFrame[name],full)).filter(f=>f!=null)
}
if (typeof module!=='undefined') module.exports={reservedSlot,frameRate,slotIn,slotOut,slotFrames,totalFrames,
  songFrame,editionFrame,cueMs,cueFrame,cue,keyframes}
