// Run with Node 24, from the starter folder. No browser, timers or test dependencies.
import source from './theme.json' with { type: 'json' }
import { resolveTheme } from './theme.ts'
import { HZ, newRace, start, step } from './race.ts'
import { LENGTH, pads } from './track.ts'

function check(test, why) {
  if (!test) throw Error(why)
}

const theme = resolveTheme(source)
const coast = { steer:0, boost:false, brake:false }

function run(steering, settings=theme) {
  const race = newRace(settings)
  start(race)
  let steer=0
  for (let frame=0; frame<HZ*180 && race.stage==='racing'; frame++) {
    // A modest driver re-evaluates the car's offset every 400 ms.
    if (steering && frame%24===0) {
      const x = race.hero.lane
      steer = Math.abs(x)>.3 ? -Math.sign(x) : 0
    }
    const boost = steering && frame>HZ*2 && race.charge===1
    step(race,{...coast,steer,boost},settings)
    race.events.length=0
    check(race.position>=1 && race.position<=3, 'Invalid rank')
    check(race.charge>=0 && race.charge<=1, 'Invalid nitro level')
    check(race.hero.speed>=0 && Number.isFinite(race.hero.distance), 'Invalid odometer')
  }
  check(['won','lost'].includes(race.stage), 'Race never ended')
  const result = JSON.stringify(race)
  step(race,coast,settings)
  check(JSON.stringify(race)===result, 'Result changed after the flag')
  return race
}

const careful = run(true)
const idle = run(false)
check(JSON.stringify(careful)===JSON.stringify(run(true)), 'Same inputs diverged')
check(careful.stage==='won' && idle.stage==='lost', 'Check the difficulty after changing race rules')
for (const race of [careful,idle]) {
  const seconds=race.frame/HZ
  check(seconds>=60 && seconds<=120, 'Review default race duration')
  check(race.lapTimes.length===theme.tuning.laps, 'Missing split')
  check(race.hero.distance>=LENGTH*theme.tuning.laps, 'Finished early')
  check(Math.abs(race.lapTimes.reduce((a,b)=>a+b,0)-race.hero.finish)<.00001,'Bad timing sum')
  console.log(JSON.stringify({result:race.stage,seconds,rank:race.position,pads:race.padsHit,
    rivals:race.rivals.map(b=>b.finish || Math.round(b.distance)+' m')}))
}
check(idle.rivals.every(b=>b.finish>60 && b.finish<120), 'Check rival finish times')
check(careful.boosts>=2 && careful.padsHit>0, 'No nitro recharge')

const paused = newRace(theme)
start(paused)
paused.paused=true
step(paused,{steer:1,brake:false,boost:true},theme)
check(paused.frame===0 && paused.charge===1, 'Pause advanced the race')

const pad = newRace(theme)
start(pad)
pad.hero.distance=pads[0][0]
pad.charge=0
step(pad,coast,theme)
step(pad,coast,theme)
check(pad.padsHit===1 && pad.charge===theme.tuning.padCharge,'The same pad paid twice')

for (const doubled of [true,false]) {
  const rules = {...theme,twist:{...theme.twist,lastLapDouble:doubled}}
  const last = newRace(rules)
  start(last)
  last.lap=rules.tuning.laps
  last.hero.distance=(last.lap-1)*LENGTH+pads[0][0]
  last.charge=0
  step(last,coast,rules)
  check(last.charge===Math.min(1,rules.tuning.padCharge*(doubled?2:1)),'Last-lap bonus mismatch')
}

const slow = newRace(theme)
start(slow)
while(slow.stage==='racing' && slow.frame<HZ*120) step(slow,{...coast,brake:true},theme)
check(slow.stage==='lost' && !slow.hero.finish, 'Brake test did not time out')
check(Math.abs(slow.frame/HZ-slow.cutOff)<1/HZ, 'Wrong timeout')
check(Math.abs(Math.max(...slow.rivals.map(b=>b.finish))+theme.tuning.finishGrace-slow.cutOff)<1/HZ, 'Wrong grace period')

const draft = newRace(theme)
start(draft)
draft.charge=0
draft.hero.speed=25
draft.hero.lane=draft.rivals[0].lane
step(draft,coast,theme)
check(draft.draft>0 && draft.charge>0, 'No slipstream')

const early = newRace(theme)
start(early)
early.nitro=0.07
step(early,{...coast,boost:true},theme)
for(let i=0;i<6;i++) step(early,coast,theme)
check(early.boosts===1,'Early boost lost')
check(!early.events.includes('empty'),'Gave a refill hint while boosting')

const empty = newRace(theme)
start(empty)
empty.charge=0
step(empty,{...coast,boost:true},theme)
for(let i=0;i<15;i++) step(empty,coast,theme)
check(empty.events.filter(e=>e==='empty').length===1 && empty.boosts===0,'Refill hint not debounced')

const midBurst = newRace(theme)
start(midBurst)
midBurst.hero.distance=pads[0][0]
midBurst.nitro=.1
midBurst.charge=1-theme.tuning.padCharge
step(midBurst,coast,theme)
check(midBurst.charge===1 && !midBurst.events.includes('charged'),'Prompted during active burst')
for(let i=0;i<12;i++) step(midBurst,coast,theme)
check(midBurst.events.filter(e=>e==='charged').length===1,'Missing or repeated ready prompt')

const mirror = run(true,{...theme,twist:{...theme.twist,mirror:true}})
check(mirror.mirror===-1 && mirror.hero.finish>0,'Reversed corners failed')
console.log('race checks passed')
