import { banks, flames, gate, hazards, lamps, winds, windY, type Point, type Wind } from './level.ts'
import type { Theme } from './theme.ts'

export interface Controls {
  direction: number
  jump: boolean
  held: boolean
  dash: boolean
}

type Cue = 'jump' | 'land' | 'dash' | 'flame' | 'heal' | 'checkpoint' | 'break'
  | 'wind' | 'feather' | 'hurt' | 'return' | 'win' | 'loss' | 'warning'
export type Signal = (cue: Cue, x: number, y: number) => void
export type Phase = 'playing' | 'returning' | 'won' | 'lost'

const DT = 1 / 60
const DASH_FRAMES = 10
export const RETURN_FRAMES = 47
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const approach = (v: number, target: number, dv: number) => v + clamp(target - v, -dv, dv)

// The simulation runs entirely in fixed ticks. Draw and sound listen for one-shot cues.
// The position is the centre of the paws. Ears, scarf and tail never count as a hit.
export class Run {
  theme: Theme
  signal: Signal
  phase: Phase = 'playing'
  reason: 'fall' | 'mask' | 'thorns' | 'time' | 'flames' | '' = ''
  tick = 0
  elapsed = 0
  ended = 0
  recover = 0
  started = false
  hearts: number
  score = 0
  checkpoint = 0
  collected = new Set<number>()
  broken = new Set<number>()

  x = lamps[0].x
  y = lamps[0].y
  farthest = this.x
  vx = 0
  vy = 0
  facing = 1
  bank = 0
  air = 0
  jumpBuffer = 0
  dashBuffer = 0
  grace = 0
  canCut = false
  charged = true
  dash = 0
  cooldown = 0
  wind?: Wind
  lastLand = -100
  lastJump = -100
  lastDash = -100

  constructor(theme: Theme, signal: Signal = () => {}) {
    this.theme = theme
    this.signal = signal
    this.hearts = theme.tuning.hearts
  }

  get progress() { return clamp((this.farthest - lamps[0].x) / (gate.x - lamps[0].x), 0, 1) }
  get remaining() { return Math.max(0, this.theme.tuning.seconds - this.elapsed * DT) }
  get canDash() { return this.charged && this.cooldown === 0 && !this.wind }
  get finished() { return this.phase === 'won' || this.phase === 'lost' }

  private finish(reason: Run['reason']) {
    this.phase = reason ? 'lost' : 'won'
    this.reason = reason
    this.ended = this.tick
    this.signal(reason ? 'loss' : 'win', this.x, this.y - 36)
  }

  private hit(cause: 'fall' | 'mask' | 'thorns') {
    this.hearts--
    // A last attempt to save a fall must not launch the fox on respawn.
    this.jumpBuffer = this.dashBuffer = this.grace = 0
    this.reason = cause
    this.signal('hurt', this.x, Math.min(this.y - 30, 620))
    if (this.hearts <= 0) return this.finish(cause)
    this.phase = 'returning'
    this.recover = RETURN_FRAMES
  }

  private respawn() {
    const lamp = lamps[this.checkpoint]
    this.x = lamp.x
    this.y = lamp.y
    this.bank = banks.findIndex(b => b.left <= this.x && this.x < b.right)
    this.facing = 1
    this.air = this.vx = this.vy = this.dash = this.cooldown = 0
    this.charged = true
    this.canCut = false
    this.wind = undefined
    this.phase = 'playing'
    this.reason = ''
    this.signal('return', this.x, this.y - 20)
  }

  private collect(at: Point) {
    this.score++
    const { twist, tuning } = this.theme
    if (twist.flamesRefillDash) this.charged = true
    this.signal('flame', at.x, at.y)
    if (twist.healEvery > 0 && this.score % twist.healEvery === 0 && this.hearts < tuning.hearts) {
      this.hearts++
      this.signal('heal', this.x, this.y - 74)
    }
  }

  private touches() {
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i]
      if (Math.abs(f.x - this.x) > 46 || this.collected.has(i)) continue
      if (Math.abs(f.y - (this.y - 34)) > 52) continue
      this.collected.add(i)
      this.collect(f)
    }

    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i]
      const mask = h.kind === 'mask'
      if (Math.abs(this.x - h.x) > (mask ? 44 : 84) || this.broken.has(i)) continue
      if (this.y < h.y - (mask ? 78 : 32) || this.y > h.y + 44) continue
      if (!this.dash) return this.hit(h.kind)
      this.broken.add(i)
      this.signal('break', h.x, h.y - 35)
      if (mask) this.collect({ x: h.x, y: h.y - 36 })
    }

    const lamp = lamps[this.checkpoint + 1]
    if (lamp && this.x >= lamp.x - 24 && this.bank !== -1) {
      this.checkpoint++
      this.signal('checkpoint', lamp.x, lamp.y - 118)
    }
    if (this.y > 711) return this.hit('fall')
    if (this.x >= gate.x && this.bank === banks.length - 1) {
      this.x = gate.x
      this.dash = 0
      this.vx = 0
      this.finish(this.score < this.theme.tuning.requiredFlames ? 'flames' : '')
    }
  }

  private ride(w: Wind) {
    const step = this.theme.twist.windSpeed * DT
    const before = this.x
    this.x = Math.min(this.x + step, w.end + 48)
    this.y = approach(this.y, windY(w, this.x), 21)
    this.vx = this.theme.twist.windSpeed
    this.vy = 0
    this.bank = -1
    const distance = this.x - w.start
    if (Math.floor(distance / 170) > Math.floor((before - w.start) / 170)) {
      this.signal('feather', this.x, this.y - 32)
    }
    if (this.x >= w.end + 48) {
      this.wind = undefined
      this.dash = this.cooldown = 0
      this.vx = this.theme.tuning.runSpeed
      this.charged = true
      this.land(banks.findIndex(b => b.left === w.end))
    }
  }

  private land(index: number) {
    this.bank = index
    this.y = banks[index].y
    this.vy = 0
    this.canCut = false
    if (this.air > 5) {
      this.lastLand = this.tick
      this.signal('land', this.x, this.y)
    }
    this.air = 0
    if (!this.dash) this.charged = true
  }

  private move(input: Controls) {
    const { tuning: t } = this.theme
    if (this.wind) return this.ride(this.wind)
    if (this.bank !== -1) this.grace = t.graceFrames
    else if (this.grace > 0) this.grace--
    if (this.cooldown > 0) this.cooldown--
    if (!this.dash && input.direction) this.facing = input.direction

    if (this.jumpBuffer && !this.dash && (this.bank !== -1 || this.grace > 0)) {
      this.vy = -t.jumpSpeed
      this.grace = this.jumpBuffer = 0
      this.bank = -1
      this.lastJump = this.tick
      this.canCut = true
      this.signal('jump', this.x, this.y)
    }
    if (this.dashBuffer && this.canDash && !this.dash) {
      this.dash = DASH_FRAMES
      this.dashBuffer = 0
      this.cooldown = 24
      this.charged = false
      this.lastDash = this.tick
      this.signal('dash', this.x, this.y - 25)
    }

    const oldY = this.y
    if (this.dash) {
      this.vx = this.facing * t.dashLength / (DASH_FRAMES * DT)
      if (this.facing > 0) {
        const wind = winds.find(w => this.x >= w.start - 110 && this.x <= w.start + 260 && this.y <= w.fromY + 68)
        if (wind) {
          this.wind = wind
          this.signal('wind', this.x, this.y - 30)
          return this.ride(wind)
        }
      }
    } else {
      this.vx = approach(this.vx, t.runSpeed * input.direction, (this.bank === -1 ? 2300 : 3600) * DT)
      if (this.canCut && !input.held && this.tick - this.lastJump >= 6) {
        this.vy = Math.max(this.vy, -t.jumpSpeed * t.tapStrength)
        this.canCut = false
      }
      // A gentler apex leaves time to aim the dash.
      this.vy = Math.min(1200, this.vy + t.gravity * DT * (Math.abs(this.vy) < 112 ? 0.64 : 1))
      this.y += this.vy * DT
    }
    this.x = clamp(this.x + this.vx * DT, 44, gate.x + 64)
    this.bank = -1
    if (this.vy >= 0) {
      for (const b of banks) {
        if (b.left > this.x + 15) break
        if (b.right >= this.x - 15 && oldY <= b.y + 6 && this.y >= b.y) {
          this.land(b.id)
          break
        }
      }
    }
    if (this.bank === -1) this.air++
  }

  step(input: Controls) {
    this.tick++
    if (this.finished) return
    if (this.phase === 'returning') {
      if (--this.recover === 0) this.respawn()
      else return
    }
    if (!this.started) {
      if (!(input.direction || input.jump || input.dash)) return
      this.started = true
    }
    this.elapsed++
    if (this.remaining <= 0) return this.finish('time')
    if (this.remaining <= 10 && this.elapsed % 60 === 0) this.signal('warning', this.x, this.y)
    if (input.jump) this.jumpBuffer = 8
    if (input.dash) this.dashBuffer = 8
    this.move(input)
    this.farthest = Math.max(this.farthest, this.x)
    this.touches()
    if (this.jumpBuffer > 0) this.jumpBuffer--
    if (this.dashBuffer > 0) this.dashBuffer--
    if (this.dash && !this.wind && --this.dash === 0) {
      this.vx = this.facing * this.theme.tuning.runSpeed
      this.vy = Math.min(0, this.vy)
      if (this.bank !== -1) this.charged = true
    }
  }
}
