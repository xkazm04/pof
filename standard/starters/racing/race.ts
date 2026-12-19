import type { Settings } from './theme.ts'
import { clamp, corner, GRID, LENGTH, pads, padLane, WRAP } from './track.ts'

export const HZ = 60
const dt = 1 / HZ
export const PAD_LENGTH = 11
export const PAD_RADIUS = 0.29
export const SHOULDER = 0.88

export type Controls = { steer: number, brake: boolean, boost: boolean }
export type RaceEvent = 'launch' | 'bump' | 'rail' | 'pad' | 'charged' | 'boost' |
  'pass' | 'lap' | 'final' | 'won' | 'lost' | 'draft' | 'empty'
export type Stage = 'grid' | 'racing' | 'won' | 'lost'

function car(distance: number, lane: number) {
  return { distance, lane, speed: 0, lateral: 0, finish: 0, contact: 0 }
}
export type Car = ReturnType<typeof car>

export function newRace(theme: Settings) {
  return {
    stage: 'grid' as Stage, paused: false, frame: 0, lap: 1, position: 3,
    mirror: theme.twist.mirror ? -1 : 1,
    hero: car(GRID, 0), rivals: [car(GRID + 5.3, -0.58), car(GRID + 4.5, 0.58)],
    charge: 1, nitro: 0, surge: 0, turboBuffer: 0, padsHit: 0, boosts: 0,
    draft: 0, steer: 0, bend: 0, braking: false, skidding: false, outside: false,
    pad: -1, lapTimes: [] as number[], lastLine: 0, cutOff: 0,
    events: [] as RaceEvent[]
  }
}
export type Race = ReturnType<typeof newRace>

export function doublePads(r: Race, theme: Settings) {
  return theme.twist.lastLapDouble && r.lap === theme.tuning.laps
}

export function start(race: Race) {
  race.stage = 'racing'
  race.events.push('launch')
}

function approach(now: number, goal: number, rate: number) {
  return now + clamp(goal - now, -rate * dt, rate * dt)
}

function move(car: Car, frame: number, finish: number) {
  car.distance += car.speed * dt
  if (car.distance >= finish && !car.finish) {
    // Sub-frame interpolation keeps close finishes ordered independently of update order.
    car.finish = frame * dt - (car.distance - finish) / car.speed
  }
}

// Jett attacks the straights. Luna brakes less in corners. Both look ahead,
// hold different lines and leave room for a car alongside.
function driveRival(r: Race, theme: Settings, i: number) {
  const { topSpeed, rivalPace, acceleration, laps } = theme.tuning
  const bot = r.rivals[i]
  const bend = corner(bot.distance + 21) * r.mirror
  const gap = r.hero.distance - bot.distance
  const band = clamp(gap / 1200, -0.04, 0.04)
  const pace = i === 0 ? 1.01 - 0.105 * Math.abs(bend) : 0.944 - 0.024 * Math.abs(bend)
  const speed = topSpeed / 3.6 * (pace + band) * rivalPace
  const launch = i === 0 ? 1.02 : 0.94
  bot.speed = approach(bot.speed, speed, acceleration / 3.6 * launch)
  const line = i === 0 ? -0.22 : 0.29
  let target = line + 0.38 * bend + 0.14 * Math.sin(bot.distance * 0.018 + i)
  const other = r.rivals[1 - i]
  if (Math.abs(other.distance - bot.distance) < 6) {
    target = i ? Math.max(target, other.lane + 0.42) : Math.min(target, other.lane - 0.42)
  }
  if (gap > -1 && gap < 12 && Math.abs(r.hero.lane - target) < 0.44) {
    target = r.hero.lane + (bot.lane < r.hero.lane ? -0.51 : 0.51)
  }
  bot.lateral = clamp((clamp(target, -0.74, 0.74) - bot.lane) * 2.7, -0.64, 0.64)
  bot.lane += bot.lateral * dt
  move(bot, r.frame, LENGTH * laps)
}

// A glancing scrape separates the cars. A nitro pass can push a rival
// aside. Contact immunity prevents a single nudge costing multiple hits.
function contact(r: Race, bot: Car) {
  const p = r.hero
  bot.contact = Math.max(0, bot.contact - dt)
  const gap = bot.distance - p.distance
  if (bot.finish || Math.abs(gap) > 3.45 || Math.abs(bot.lane - p.lane) > 0.355) return
  const side = p.lane > bot.lane ? 1 : -1
  const overlap = 0.36 - Math.abs(bot.lane - p.lane)
  p.lane += side * overlap * 0.34
  bot.lane -= side * overlap * 0.66
  if (bot.contact > 0) return
  bot.contact = 1.05
  if (r.nitro <= 0 && gap > 0) {
    p.speed *= 0.9
    p.lateral = side * 0.96
  } else {
    bot.speed *= 0.91
    p.lateral = side * 0.45
  }
  r.events.push('bump')
}

function handle(r: Race, input: Controls, theme: Settings) {
  const t = theme.tuning
  const p = r.hero
  const top = t.topSpeed / 3.6
  const ratio = p.speed / top
  const bend = r.bend = corner(p.distance) * r.mirror
  r.steer += (input.steer - r.steer) * 0.235
  r.braking = input.brake
  p.contact = Math.max(0, p.contact - dt)

  const pull = bend * t.cornerPull * Math.min(1.15, ratio * ratio)
  const steering = input.steer * t.steering * (1.76 - 0.23 * clamp(ratio))
  const target = steering - pull - p.lane * (Math.abs(p.lane) > SHOULDER ? 0.35 : 0.16)
  p.lateral += (target - p.lateral) * 0.16
  p.lane += p.lateral * dt * clamp(0.24 + ratio)
  if (Math.abs(p.lane) > 1.07) {
    p.lane = Math.sign(p.lane) * 1.07
    if (!p.contact) {
      p.lateral = -Math.sign(p.lane) * 1.62
      p.speed *= 0.76
      p.contact = 1.1
      r.events.push('rail')
    }
  }
  r.outside = Math.abs(p.lane) > SHOULDER
  r.skidding = !r.outside && ratio > 0.75 && r.steer * bend > 0.43
  const fast = r.nitro > 0 ? t.boostSpeed : r.surge > 0 ? 1.16 : 1
  const limit = input.brake ? 0.48 : r.outside ? t.offRoadSpeed : fast
  const rate = limit < ratio ? (input.brake ? 41 : 26) : (fast > 1 ? 64 : t.acceleration / 3.6)
  p.speed = approach(p.speed, limit * top, rate)
}

function nitro(r: Race, input: Controls, theme: Settings) {
  const t = theme.tuning, p = r.hero
  const burning = r.nitro > 0
  r.nitro = Math.max(0, r.nitro - dt)
  r.surge = Math.max(0, r.surge - dt)
  const pending = r.turboBuffer > 0
  r.turboBuffer = input.boost ? 0.12 : Math.max(0, r.turboBuffer - dt)
  const before = r.charge
  const drafting = theme.twist.drafting && r.rivals.some(bot => {
    const gap = bot.distance - p.distance
    return !bot.finish && gap > 3.5 && gap < 32 && Math.abs(bot.lane - p.lane) < 0.32
  })
  r.draft = drafting && p.speed > 15 && !r.nitro ? r.draft + dt : 0
  if (r.draft > 0 && !r.outside && r.charge < 1) {
    if (r.draft > 0.24 && r.draft - dt <= 0.24) r.events.push('draft')
    r.charge += t.draftCharge * dt
  }
  const m = WRAP(p.distance)
  for (let i = 0; i < pads.length; i++) {
    if (m < pads[i][0] || m > pads[i][0] + PAD_LENGTH) continue
    const id = r.lap * pads.length + i
    if (r.pad === id || Math.abs(p.lane - padLane(i, r.mirror)) > PAD_RADIUS) continue
    r.pad = id
    r.padsHit++
    r.surge = 0.64
    r.charge += t.padCharge * (doublePads(r, theme) ? 2 : 1)
    r.events.push('pad')
  }
  r.charge = clamp(r.charge)
  if (pending && !r.turboBuffer && !r.nitro && r.charge < 1) r.events.push('empty')
  if (r.turboBuffer && !r.nitro && r.charge >= 1) {
    r.turboBuffer = 0
    r.charge = 0
    r.boosts++
    r.nitro = t.boostSeconds
    r.events.push('boost')
  } else if (!r.nitro && r.charge === 1 && (before < 1 || burning)) {
    // A pad can refill the reserve mid-burst. Wait until it can be used.
    r.events.push('charged')
  }
}

// Exactly one tick. Callers consume the events after each tick, even if
// several simulation steps are drawn together.
export function step(r: Race, input: Controls, theme: Settings) {
  if (r.stage !== 'racing' || r.paused) return
  const t = theme.tuning
  const p = r.hero
  r.frame++
  const now = r.frame * dt
  nitro(r, input, theme)
  handle(r, input, theme)
  move(p, r.frame, LENGTH * t.laps)
  for (let i = 0; i < 2; i++) {
    driveRival(r, theme, i)
    contact(r, r.rivals[i])
  }
  const old = r.position
  r.position = 1
  for (const bot of r.rivals) {
    if (bot.finish ? !p.finish || bot.finish < p.finish : bot.distance > p.distance) r.position++
  }
  if (r.position < old) r.events.push('pass')
  if (p.distance >= r.lap * LENGTH) {
    const at = p.finish || now - (p.distance - r.lap * LENGTH) / p.speed
    r.lapTimes.push(at - r.lastLine)
    r.lastLine = at
    if (p.finish) {
      r.stage = r.position <= t.winPlace ? 'won' : 'lost'
      r.events.push(r.stage)
    } else {
      r.lap++
      r.events.push(r.lap === t.laps ? 'final' : 'lap')
    }
  }
  if (!r.cutOff && r.rivals.every(bot => bot.finish)) r.cutOff = now + t.finishGrace
  if (!p.finish && r.cutOff && now >= r.cutOff) {
    r.stage = 'lost'
    r.events.push('lost')
  }
}
