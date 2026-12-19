import type { Attack, Theme } from './theme.ts'

// Distances are in the 1280 × 720 arena. Timers count fixed 60 Hz simulation steps.
export const WIDTH = 1280
export const HEIGHT = 720
export const FLOOR = 565
export const HZ = 60
export const frames = (seconds: number) => Math.round(seconds * HZ)
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const MOVE_LIMIT = 700
export const CLEARANCE = 108
export const RESULT_TICK = 46
const GRACE = 8

export interface Controls {
  move?: number
  jump?: boolean
  shoot?: boolean
  reload?: boolean
}

export type Outcome = 'ready' | 'duel' | 'win' | 'loss'
export type Cue = 'shot' | 'strike' | 'jump' | 'land' | 'step' | 'hurt' | 'lance'
  | 'reload' | 'loaded' | 'overheat' | 'hot' | 'open' | 'phase' | 'drop' | 'repair'
  | 'warn' | 'launch' | 'blast' | 'burst' | 'beam' | 'dodge' | 'win' | 'loss' | 'crash'

export interface CombatEvent {
  cue: Cue
  x: number
  y: number
  amount: number
  critical: boolean
}

interface Shot {
  from: number
  y: number
  age: number
  duration: number
  damage: number
  hostile: boolean
}

interface Threat {
  kind: Attack
  age: number
  warning: number
  damage: number
  // The target follows the hero only until the missile leaves the pod.
  target: number
  source: number
  cycle: number
  hit: boolean
}

export interface Supply {
  age: number
  x: number
  y: number
  taken: boolean
}

// These offsets are measured on the sprite sheets from the center of the stance.
export const PORT = {
  player: { dx: 180, dy: -160 },
  rival: { dx: -185, dy: -149 },
  pod: { dx: 52, dy: -249 },
  eye: { dx: -42, dy: -193 },
  turbine: { dx: 29, dy: -181 },
  chest: { dx: -72, dy: -153 },
}

export const hasMissile = (kind: Attack) => kind === 'missile' || kind === 'crossfire'
export const gunTime = (a: Threat) => a.warning + (a.kind === 'crossfire' ? 45 : 0)
export const missileTime = (a: Threat) => a.warning - 68

export function missilePosition(a: Threat) {
  const t = clamp((a.age - missileTime(a)) / 68, 0, 1)
  const dx = a.target - a.source
  const x = a.source + dx * (2 * t - t * t)
  const y = FLOOR + PORT.pod.dy * (1 - t) - 729 * t * (1 - t) - 14 * t
  return { x, y, angle: Math.atan2(-PORT.pod.dy - 729 * (1 - 2 * t) - 14, dx * 2 * (1 - t)) }
}

export function shotPosition(s: Shot, duel: Duel) {
  const t = clamp(s.age / s.duration, 0, 1)
  const end = s.hostile ? duel.px + 38 : duel.rx + duel.target.dx
  return {
    x: s.from + (end - s.from) * t,
    y: s.hostile ? s.y : s.y + (FLOOR + duel.target.dy - s.y) * t * t,
  }
}

/** All game rules live here. A fresh duel is playable immediately and idles until the first input. */
export class Duel {
  theme: Theme
  mode: Outcome = 'ready'
  reason = ''
  clock = 0
  stop = 0
  ending = 0
  hull: number
  rival: number
  px = 226
  vx = 0
  elevation = 0
  rise = 0
  jumps = 0
  walk = 0
  rx = 1056
  rivalWalk = 0
  rivalVelocity = 0
  phase = 1
  exposed = 0
  exposedMax = 0
  phaseBreak = 0
  heat = 0
  ammo: number
  cooldown = 0
  service = 0
  serviceMax = 0
  action: 'ready' | 'reload' | 'lance' | 'overheat' = 'ready'
  lance = 0
  invincible = 0
  recoil = 0
  enemyRecoil = 0
  hit = 0
  enemyHit = 0
  landing = 0
  nextAttack = frames(2.6)
  pattern = 0
  threat?: Threat
  supply?: Supply
  shots: Shot[] = []
  events: CombatEvent[] = []
  stats = { hits: 0, lances: 0, overheats: 0, dodges: 0, repairs: 0, criticals: 0 }
  private jumpBuffer = 0
  private fireBuffer = 0
  private reloadBuffer = 0

  constructor(theme: Theme) {
    this.theme = theme
    this.hull = theme.tuning.hull
    this.rival = theme.tuning.rivalHull
    this.ammo = theme.tuning.magazine
  }

  get timeLeft() { return Math.max(0, this.theme.tuning.seconds - this.clock / HZ) }
  get hot() { return this.heat >= this.theme.twist.hotAt && !this.service }
  get clear() {
    return !!this.threat && Math.abs(this.px - this.threat.target) >= this.theme.tuning.missileRadius
  }
  get lancePower() { return this.theme.twist.lanceDamage + this.theme.twist.damagePerRound * this.ammo }
  get lanceDamage() { return this.hitDamage(this.lancePower) }
  get ended() { return this.mode === 'loss' || this.mode === 'win' }
  get resultVisible() { return this.ending >= RESULT_TICK }
  get target() { return this.exposed ? (this.phase === 1 ? PORT.eye : PORT.turbine) : PORT.chest }
  get limit() { return Math.min(MOVE_LIMIT, this.rx - 405) }

  private emit(cue: Cue, x: number, y: number, amount = 0, critical = false) {
    this.events.push({ cue, x, y, amount, critical })
  }

  private repair(amount: number, x: number, y: number) {
    const restored = Math.min(amount, this.theme.tuning.hull - this.hull)
    if (restored <= 0) return
    this.hull += restored
    this.emit('repair', x, y, restored)
  }

  step(input: Controls) {
    this.events.length = 0
    if (this.ended) {
      this.ending++
      // Let the hit flash, recoil and airborne stance settle behind the verdict.
      for (const key of ['hit', 'enemyHit', 'recoil', 'enemyRecoil', 'lance', 'exposed', 'landing'] as const) {
        if (this[key] > 0) this[key]--
      }
      if (this.elevation > 0) {
        this.rise = Math.min(0, this.rise) - 0.6
        this.elevation = Math.max(0, this.elevation + this.rise)
      }
      if (this.ending === 17 && this.reason !== 'timeout' && this.reason !== 'survived') {
        this.emit('crash', this.rival <= 0 ? this.rx : this.px, FLOOR - 127)
      }
      return
    }
    if (this.mode === 'ready') {
      if (!input.jump && !input.shoot && !input.move && !input.reload) return
      this.mode = 'duel'
    }
    // Buffer an early tap through hitstop, landings or the end of a reload.
    if (input.jump) this.jumpBuffer = GRACE
    if (input.shoot) this.fireBuffer = GRACE
    if (input.reload) this.reloadBuffer = GRACE
    if (this.stop > 0) { this.stop--; return }

    this.clock++
    for (const key of ['landing', 'recoil', 'enemyRecoil', 'hit', 'enemyHit', 'invincible', 'exposed', 'phaseBreak'] as const) {
      if (this[key] > 0) this[key]--
    }
    this.move(input.move ?? 0)
    this.weapons()
    if (this.rival > 0) this.direct()
    this.projectiles()
    if (this.hull > 0 && this.rival > 0) this.deliver()

    if (this.jumpBuffer > 0) this.jumpBuffer--
    if (this.fireBuffer > 0) this.fireBuffer--
    if (this.reloadBuffer > 0) this.reloadBuffer--
    if (this.rival <= 0) this.end(true, 'destroyed')
    else if (this.hull <= 0) this.end(false, 'wrecked')
    else if (this.timeLeft <= 0) {
      const survival = this.theme.goal.mode === 'survive'
      this.end(survival, survival ? 'survived' : 'timeout')
    }
  }

  private move(axis: number) {
    const t = this.theme.tuning
    const speed = t.speed / HZ
    const accel = speed / (this.elevation ? 12 : 7)
    this.vx += clamp(axis * speed - this.vx, -accel, accel)
    this.px = clamp(this.px + this.vx, 129, this.limit)
    if (this.px === 129 || this.px === this.limit) this.vx = 0

    if (this.jumpBuffer && (this.jumps === 0 || (this.theme.twist.doubleJump && this.jumps < 2 && this.rise < -2))) {
      this.jumpBuffer = 0
      this.jumps++
      this.rise = Math.sqrt(2 * 0.39 * (t.jumpHeight - this.elevation))
      this.emit('jump', this.px, FLOOR - this.elevation)
    }
    if (this.jumps) {
      this.elevation += this.rise - 0.195
      this.rise -= 0.39
      if (this.elevation <= 0) {
        this.elevation = this.rise = this.jumps = 0
        this.landing = 14
        this.emit('land', this.px, FLOOR)
      }
    } else {
      const step = Math.floor(this.walk / Math.PI)
      this.walk += this.vx * Math.PI / 75
      if (step !== Math.floor(this.walk / Math.PI)) this.emit('step', this.px, FLOOR)
    }
  }

  private reload(kind: 'reload' | 'lance' | 'overheat') {
    const { tuning: t, twist } = this.theme
    this.action = kind
    const duration = kind === 'lance' ? twist.lanceRecovery : kind === 'reload' ? t.reloadSeconds : t.overheatSeconds
    this.service = this.serviceMax = Math.max(1, frames(duration))
    this.cooldown = this.reloadBuffer = 0
    const y = FLOOR - this.elevation
    if (kind === 'lance') {
      this.stats.lances++
      this.lance = 27
      this.recoil = 12
      this.repair(twist.lanceHeal, this.px, y - 93)
      const damage = this.lancePower
      this.emit('lance', this.px + PORT.player.dx, y + PORT.player.dy, this.lanceDamage, this.exposed > 0)
      this.ammo = 0
      this.strike(damage, true)
    } else {
      if (kind === 'overheat') this.stats.overheats++
      this.emit(kind, this.px, y - 170)
    }
  }

  private weapons() {
    const t = this.theme.tuning
    if (this.lance > 0) this.lance--
    if (this.service) {
      this.heat *= 1 - 1 / this.service
      if (--this.service) return
      this.heat = 0
      this.ammo = t.magazine
      this.action = 'ready'
      this.emit('loaded', this.px, FLOOR - this.elevation - 170)
    }
    if (this.cooldown > 0) this.cooldown--
    // Let an R tap up to seven frames early catch the shot that crosses the hot line.
    const next = this.heat + t.heatPerShot
    const aboutToCharge = !this.hot && this.fireBuffer && this.ammo &&
      this.cooldown < this.reloadBuffer && next >= this.theme.twist.hotAt && next < 100
    if (this.reloadBuffer && this.ammo < t.magazine && !aboutToCharge) {
      this.reload(this.hot ? 'lance' : 'reload')
      return
    }
    if (this.cooldown) return
    if (!this.ammo) { this.reload('reload'); return }
    if (!this.fireBuffer) {
      this.heat = Math.max(0, this.heat - t.cooling / HZ)
      return
    }

    this.fireBuffer = 0
    this.ammo--
    this.cooldown = Math.max(1, frames(t.shotInterval))
    this.recoil = 8
    const from = this.px + PORT.player.dx
    const y = FLOOR + PORT.player.dy - this.elevation
    this.shots.push({ from, y, age: 0, duration: Math.max(5, Math.round((this.rx - 70 - from) / 42)), damage: t.shotDamage, hostile: false })
    this.emit('shot', from, y)
    const wasHot = this.hot
    this.heat = Math.min(100, this.heat + t.heatPerShot)
    if (this.heat >= 100) this.reload('overheat')
    else if (this.hot && this.reloadBuffer) this.reload('lance')
    else if (this.hot && !wasHot) this.emit('hot', this.px, FLOOR - this.elevation - 180)
  }

  private hitDamage(base: number) {
    return Math.round(base * (this.exposed ? this.theme.tuning.coreMultiplier : 1))
  }

  private strike(base: number, lance: boolean) {
    const critical = this.exposed > 0
    const damage = this.hitDamage(base)
    this.stats.hits++
    if (critical) this.stats.criticals++
    this.rival = Math.max(0, this.rival - damage)
    this.enemyHit = lance ? 14 : 6
    this.emit('strike', this.rx + this.target.dx, FLOOR + this.target.dy, damage, critical)
    if (lance) this.stop = 4
    if (this.rival > 0 && this.phase === 1 && this.rival <= this.theme.tuning.rivalHull * this.theme.tuning.phaseAt) {
      this.phase = 2
      this.pattern = 0
      this.phaseBreak = 126
      this.exposed = 126
      this.stop = 8
      this.nextAttack = this.clock + 131
      this.threat = undefined
      this.emit('phase', this.rx, FLOOR - 170)
    }
  }

  private hurt(amount: number) {
    if (this.invincible || this.hull <= 0) return
    if (this.threat) this.threat.hit = true
    this.hull = Math.max(0, this.hull - amount)
    this.hit = 15
    this.invincible = 53
    this.stop = 5
    this.vx = -6
    this.emit('hurt', this.px + 65, FLOOR - this.elevation - 145, amount)
  }

  private projectiles() {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      if (s.hostile && this.phaseBreak) {
        this.shots.splice(i, 1)
        continue
      }
      if (++s.age < s.duration) continue
      this.shots.splice(i, 1)
      if (!s.hostile) this.strike(s.damage, false)
      else if (this.elevation < CLEARANCE) this.hurt(s.damage)
    }
  }

  private attack() {
    const { attacks, tuning } = this.theme
    const pattern = this.phase === 1 ? attacks.first : attacks.second
    const kind = pattern[this.pattern++ % pattern.length] as Attack
    const spec = attacks[kind]
    const warning = frames(Math.max(hasMissile(kind) ? 1.4 : 0.85, spec.warning / Math.sqrt(tuning.attackRate)))
    const cycle = Math.max(warning + (kind === 'crossfire' ? 100 : 75),
      frames(spec.cycle / tuning.attackRate * (this.phase === 1 ? 1 : 0.88)))
    this.threat = {
      kind, age: 0, warning, cycle, hit: false, target: this.px, source: this.rx + PORT.pod.dx,
      damage: Math.round(spec.damage * tuning.damageTaken),
    }
    this.nextAttack = this.clock + cycle
    this.emit('warn', this.rx, FLOOR - 175)
  }

  private direct() {
    if (this.clock === this.nextAttack) this.attack()
    const a = this.threat
    // Close the distance between volleys. Cannon and launcher stay planted during the wind-up.
    const dest = [1106, 941, 1010, 927, 1082][this.pattern % 5]
    const canMove = !a || a.age > a.warning + 54
    const before = this.rx
    if (canMove && !this.phaseBreak) this.rx += clamp(dest - this.rx, -2.35, 2.35)
    this.rx = Math.max(this.rx, this.px + 405)
    this.rivalVelocity = this.rx - before
    this.rivalWalk += this.rivalVelocity * Math.PI / 74
    if (!a) return

    a.age++
    const { kind, age, warning } = a
    if (hasMissile(kind)) {
      if (age <= missileTime(a)) a.target = this.px
      if (age === missileTime(a)) this.emit('launch', a.source, FLOOR + PORT.pod.dy)
      if (age === warning) {
        this.emit('blast', a.target, FLOOR - 12)
        if (!this.clear) this.hurt(a.damage)
      }
    }
    const fire = gunTime(a)
    if (kind === 'beam') {
      if (age === fire) {
        this.enemyRecoil = 14
        this.emit('beam', this.rx + PORT.rival.dx, FLOOR + PORT.rival.dy)
      }
      if (age >= fire && age < fire + 15 && this.elevation < CLEARANCE) this.hurt(a.damage)
    } else if (kind !== 'missile') {
      if (age === fire || age === fire + 6 || age === fire + 12) {
        const from = this.rx + PORT.rival.dx
        const y = FLOOR + PORT.rival.dy
        this.shots.push({ from, y, age: 0, duration: 16, damage: a.damage, hostile: true })
        this.enemyRecoil = 6
        this.emit('burst', from, y)
      }
    }
    if (age === fire + 30) {
      const { coreSeconds, dodgeBonusSeconds } = this.theme.tuning
      this.exposedMax = Math.min(frames(coreSeconds + (a.hit ? 0 : dodgeBonusSeconds)), a.cycle - age - 12)
      this.exposed = this.exposedMax
      this.emit('open', this.rx + this.target.dx, FLOOR + this.target.dy)
      if (!a.hit) {
        this.stats.dodges++
        this.emit('dodge', this.px, FLOOR - this.elevation)
      }
    }
  }

  private deliver() {
    const t = this.theme.tuning
    if (!t.supplyEvery) return
    const interval = frames(t.supplyEvery)
    if (this.clock % interval === 1 && this.clock >= interval) {
      this.supply = { age: 0, x: this.px < 350 ? 513 : 199, y: 190, taken: false }
    }
    const s = this.supply
    if (!s) return
    s.age++
    if (s.age === 91) this.emit('drop', s.x, s.y)
    if (s.age > 90) {
      s.y = Math.min(FLOOR - 28, 190 + (s.age - 90) ** 2 * 0.22)
      if (!s.taken && this.hull < t.hull && Math.abs(this.px - s.x) < 93 && s.y > FLOOR - this.elevation - 200 && s.y < FLOOR - this.elevation + 17) {
        s.taken = true
        this.stats.repairs++
        this.repair(t.repair, s.x, s.y)
      }
    }
    if (s.age > 530 || (s.taken && s.age > 180)) this.supply = undefined
  }

  private end(win: boolean, reason: string) {
    this.reason = reason
    this.mode = win ? 'win' : 'loss'
    this.vx = this.rivalVelocity = 0
    this.emit(this.mode, win ? this.rx : this.px, FLOOR - 140)
    this.shots.length = 0
    this.threat = undefined
    this.supply = undefined
  }
}
