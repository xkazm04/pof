import type { Config, Upgrade } from './theme.ts'
import { moveBots, spawnPack, beginBoss } from './robots.ts'

export const HZ = 60
export const TAU = Math.PI * 2
export type Point = { x: number, y: number }
export type Move = Point & { dash?: boolean, aim?: Point }
export type Kind = 'claw' | 'sting' | 'ram' | 'boss'
export type Attack = 'snap' | 'fan' | 'rush' | 'ring' | 'rain' | 'land' | ''
export type Bot = Point & {
  id: number, kind: Kind, hp: number, max: number, radius: number, face: number,
  arrive: number, hit: number, wait: number, wind: number, duration: number,
  attack: Attack, angle: number, rush: number, pattern: number, open: boolean,
  kick: number, lastDash: number
}
export type Shot = Point & {
  vx: number, vy: number, age: number, damage: number, bounce: number, enemy?: Kind, super: boolean
}
export type Drop = Point & { age: number }
export type Mark = Point & { countdown: number, radius: number }
export type Cue = 'shoot' | 'hit' | 'burst' | 'hurt' | 'charge' | 'dash' | 'super' | 'reflect' | 'parry'
  | 'heal' | 'clear' | 'upgrade' | 'alarm' | 'slam' | 'break' | 'warn' | 'volley' | 'won' | 'lost'
export type Signal = Point & { cue: Cue, angle: number, text: string }
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const direction = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
export function translate(p: Point, angle: number, step: number) {
  p.x += Math.cos(angle) * step
  p.y += Math.sin(angle) * step
}

export class Arena {
  config: Config
  random: () => number
  width: number
  height: number
  hero = {
    x: 0, y: 0, hp: 0, max: 0, angle: 0, face: 1, grip: 0, run: 0, stride: 0,
    safe: 0, hit: 0, recoil: 0, reload: 0, shots: 0, charge: 0,
    dash: 0, dashAngle: 0, dashCount: 0, cooldown: 0, powered: false, parried: false
  }
  bots: Bot[] = []
  shots: Shot[] = []
  drops: Drop[] = []
  marks: Mark[] = []
  signals: Signal[] = []
  mods: string[] = []
  phase: 'wave' | 'choice' | 'boss' | 'won' | 'lost' = 'wave'
  started = false
  wave = 0
  ticks = 0
  time = 0
  score = 0
  kills = 0
  parries = 0
  combo = 0
  comboTime = 0
  bestCombo = 0
  serial = 0
  boss?: Bot
  cause = ''
  nextPack = 0
  freeze = 0
  private buffer = 0

  constructor(config: Config, width: number, height: number, random: () => number) {
    this.config = config
    this.random = random
    this.width = width
    this.height = height
    this.hero.x = width / 2
    this.hero.y = height / 2 + 25
    this.hero.max = this.hero.hp = config.tuning.hearts
    this.hero.angle = -.12
    this.sendPack()
  }

  get tuning() { return this.config.tuning }
  get round() { return this.config.waves[this.wave] }
  get choices() { return this.config.upgrades[this.wave] }
  get ended() { return this.phase === 'won' || this.phase === 'lost' }
  get charged() { return this.hero.charge >= this.config.twist.hitsToCharge }
  get limit() {
    if (this.phase === 'choice') return this.tuning.choiceSeconds * HZ
    return (this.boss ? this.config.goal.bossSeconds : this.round.seconds) * HZ
  }
  get left() { return Math.max(0, Math.ceil((this.limit - this.time) / HZ)) }
  get edge() { return this.width * .104 }
  get top() { return this.width < 835 ? 278 : Math.max(this.height * .16, 159) }
  get bottom() { return this.height - Math.max(this.height * .15, 128) }

  resize(w: number, h: number) {
    for (const p of [this.hero, ...this.bots, ...this.shots, ...this.drops, ...this.marks]) {
      p.x *= w / this.width
      p.y *= h / this.height
    }
    this.width = w
    this.height = h
    this.confine(this.hero)
  }

  confine(p: Point, inset = 0) {
    p.x = clamp(p.x, this.edge + inset, this.width - this.edge - inset)
    p.y = clamp(p.y, this.top + inset, this.bottom - inset)
  }

  cue(cue: Cue, p: Point = this.hero, angle = 0, text = '') {
    this.signals.push({ cue, x: p.x, y: p.y, angle, text })
  }

  private sendPack() {
    const index = this.nextPack++
    spawnPack(this, this.round.packs[index], this.wave === 0 && index === 0)
  }

  step(move: Move) {
    if (this.ended || !this.started) return
    this.ticks++
    if (move.dash && this.phase !== 'choice') this.buffer = 7
    if (this.freeze > 0) { this.freeze--; return }
    this.time++
    if (this.phase === 'choice') {
      if (this.tuning.choiceSeconds > 0 && this.time >= this.limit) this.choose(0)
      return
    }
    if (this.comboTime && --this.comboTime === 0) this.combo = 0
    if (this.phase === 'wave' && this.nextPack < this.round.packs.length &&
        this.time * this.round.packs.length >= this.limit * this.nextPack) this.sendPack()
    this.moveHero(move)
    if (this.ended) return
    moveBots(this)
    if (this.ended) return
    this.fire(move.aim)
    this.moveShots()
    if (this.ended) return
    this.collect()
    if (this.time >= this.limit) this.finishRound()
  }

  private finishRound() {
    if (this.boss) {
      const survived = this.config.goal.mode === 'survive'
      this.end(survived, survived ? '' : 'Time ran out')
      return
    }
    this.shots.length = this.bots.length = this.drops.length = 0
    this.combo = this.comboTime = this.buffer = 0
    this.hero.dash = this.hero.cooldown = this.hero.hit = this.hero.recoil = this.hero.run = 0
    this.time = 0
    if (this.wave === this.config.waves.length - 1) {
      this.phase = 'boss'
      beginBoss(this)
    } else if (this.choices?.length) {
      this.phase = 'choice'
      this.cue('clear')
    } else this.advance()
  }

  choose(index: number) {
    if (this.phase !== 'choice' || this.time < 12) return
    const option: Upgrade = this.choices[index]
    if (!option) return
    this.mods.push(option.id)
    if (option.id === 'heart') {
      this.hero.max += 2
      this.hero.hp += 2
    }
    this.cue('upgrade', this.hero, 0, option.label)
    this.advance()
  }

  private advance() {
    this.wave++
    this.phase = 'wave'
    this.time = this.nextPack = 0
    this.hero.safe = HZ
    this.sendPack()
  }

  private moveHero(move: Move) {
    const h = this.hero
    const speed = this.tuning.speed / HZ
    const len = Math.hypot(move.x, move.y)
    h.safe = Math.max(0, h.safe - 1)
    h.hit = Math.max(0, h.hit - 1)
    h.cooldown = Math.max(0, h.cooldown - 1)
    h.recoil = Math.max(0, h.recoil - 1)
    h.reload = Math.max(-.99, h.reload - 1)
    if (this.buffer > 0 && !h.cooldown && !h.dash) {
      this.buffer = 0
      h.dash = 11
      h.dashCount++
      h.parried = false
      h.dashAngle = len ? Math.atan2(move.y, move.x) : h.angle
      h.cooldown = Math.round(HZ * this.tuning.dashCooldown)
      h.safe = Math.max(h.safe, 21)
      h.powered = this.charged
      this.cue(h.powered ? 'super' : 'dash', h, h.dashAngle)
      if (h.powered) this.unleash()
    }
    this.buffer = Math.max(0, this.buffer - 1)
    if (h.dash > 0) {
      translate(h, h.dashAngle, this.tuning.dashDistance * h.dash / 66)
      this.confine(h)
      for (const b of this.bots) {
        if (b.arrive || b.attack === 'land' || b.lastDash === h.dashCount || distance(h, b) > b.radius + 32) continue
        b.lastDash = h.dashCount
        this.damage(b, h.powered ? 9 : 3, h.dashAngle)
      }
      h.dash--
    } else {
      h.run = Math.min(1, len)
      h.stride += h.run
      h.x += move.x * speed / Math.max(1, len)
      h.y += move.y * speed / Math.max(1, len)
      this.confine(h)
    }
  }

  private unleash() {
    const h = this.hero
    h.charge = 0
    const { effect, burstShots, burstDamage } = this.config.twist
    if (effect === 'heal') {
      this.heal(this.config.names.super)
    } else {
      for (let i = 0; i < burstShots; i++) {
        this.projectile(h, h.dashAngle + TAU * i / burstShots, 640, burstDamage, effect === 'ricochet' ? 2 : 0)
      }
    }
    this.freeze = 3
  }

  projectile(p: Point, angle: number, speed: number, damage = 1, bounce = 0, enemy?: Kind) {
    const vx = Math.cos(angle) * speed / HZ, vy = Math.sin(angle) * speed / HZ
    this.shots.push({ x: p.x, y: p.y, vx, vy, damage, bounce, age: 0, enemy, super: damage > 1 })
  }

  private fire(aim?: Point) {
    const h = this.hero
    if (h.dash || this.ended) return
    let nearest: Bot | undefined
    let best = Infinity
    for (const b of this.bots) {
      if (b.hp <= 0 || b.arrive > 0 || b.attack === 'land') continue
      const d = distance(b, aim ?? h) - b.radius
      if (d < best) { nearest = b; best = d }
    }
    const target = aim && best > 42 ? aim : nearest ?? aim
    if (!target || distance(target, h) < 1) return
    // Swing the arm out for vertical shots, so the barrel stays clear of the ears.
    const aimAngle = direction(h, target)
    if (Math.abs(Math.cos(aimAngle)) > .08) h.face = target.x < h.x ? -1 : 1
    h.grip = Math.max(0, -Math.sin(aimAngle)) ** 3 * h.face * 32
    h.angle = Math.atan2(target.y - h.y, target.x - h.x - h.grip)
    if (h.reload > 0) return
    const scatter = this.config.hero.weapon === 'scatter'
    const rate = this.tuning.fireRate * (scatter ? .7 : 1) *
      (this.mods.includes('rapid') ? 1.25 : 1) * (aim ? this.tuning.aimBonus : 1)
    h.reload += HZ / rate
    h.shots++
    h.recoil = 6
    const muzzle = { x: h.x + h.grip, y: h.y }
    translate(muzzle, h.angle, Math.min(52, distance(target, muzzle)))
    this.cue('shoot', muzzle, h.angle)
    this.projectile(muzzle, h.angle, this.tuning.shotSpeed)
    if (scatter) {
      this.projectile(muzzle, h.angle - .16, this.tuning.shotSpeed)
      this.projectile(muzzle, h.angle + .16, this.tuning.shotSpeed)
    }
    if (this.mods.includes('twin') && h.shots % 3 === 0) {
      translate(muzzle, h.angle + Math.PI / 2, 13)
      this.projectile(muzzle, h.angle, this.tuning.shotSpeed)
    }
  }

  private moveShots() {
    const h = this.hero
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      s.age++
      s.x += s.vx
      s.y += s.vy
      const side = s.x < this.edge - 32 || s.x > this.width - this.edge + 32
      const end = s.y < this.top - 48 || s.y > this.bottom + 44
      if ((side || end) && s.bounce > 0) {
        if (side) { s.vx *= -1; s.x += 2 * s.vx }
        if (end) { s.vy *= -1; s.y += 2 * s.vy }
        s.bounce--
        this.cue('reflect', s)
      } else if (side || end || s.age > 240) {
        this.shots.splice(i, 1)
        continue
      }
      if (s.enemy) {
        if (distance(h, s) < (h.dash ? 58 : 23)) {
          if (h.dash && this.config.twist.reflect) {
            const target = this.bots.find(b => b.kind === s.enemy && b.hp > 0)
            const a = target ? direction(s, target) : Math.atan2(-s.vy, -s.vx)
            this.projectile(s, a, 780, 4)
            // Return the entire volley, but award the bonus once per dash.
            if (!h.parried) {
              h.parried = true
              this.parries++
              const points = this.config.twist.parryPoints
              this.score += points
              this.cue('parry', s, a, this.config.names.parry + (points ? ' +' + points : '!'))
            } else this.cue('reflect', s)
          } else this.hurt(s.enemy, s)
          this.shots.splice(i, 1)
        }
      } else {
        for (const b of this.bots) {
          if (b.hp <= 0 || b.arrive || b.attack === 'land' || distance(s, b) > b.radius + 6) continue
          // A point-blank burst can land every pellet. The king resists splash damage.
          const power = b === this.boss && s.super ? Math.ceil(s.damage / 3) : s.damage
          this.damage(b, power, Math.atan2(s.vy, s.vx))
          if (!this.shots.length) return // Breaking the shell clears the arena.
          this.shots.splice(i, 1)
          break
        }
      }
      if (this.ended) return
    }
    for (let i = this.bots.length - 1; i >= 0; i--) {
      if (this.bots[i].hp <= 0) this.bots.splice(i, 1)
    }
  }

  damage(b: Bot, power: number, angle: number) {
    if (b.hp <= 0 || this.ended) return
    if (b.open && b.wind > 0) power *= 2
    b.hp = Math.max(0, b.hp - power)
    b.hit = 5
    b.kick = angle
    this.cue('hit', b, angle)
    const h = this.hero
    if (!this.charged) {
      h.charge = Math.min(this.config.twist.hitsToCharge, h.charge + (this.mods.includes('charge') ? 2 : 1))
      if (this.charged) this.cue('charge')
    }
    if (b.hp > 0) return
    if (b.kind === 'boss') {
      if (!b.open) {
        b.open = true
        b.hp = b.max = this.tuning.bossCore
        b.wind = b.rush = b.pattern = 0
        b.wait = 65
        b.attack = ''
        this.shots.length = this.marks.length = 0
        this.score += 1000
        this.freeze = 6
        this.cue('break', b)
      } else {
        this.score += 3000
        this.kills++
        this.end(true, '')
      }
      return
    }
    this.combo = Math.min(5, this.combo + 1)
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.comboTime = 100
    const points = this.config.enemies[b.kind].points * this.combo
    this.score += points
    this.kills++
    this.cue('burst', b, angle, '+' + points)
    this.freeze = Math.max(1, this.freeze)
    if (this.kills % this.tuning.carrotEvery === 0) {
      this.drops.push({ x: b.x, y: b.y, age: 0 })
    }
  }

  private heal(label: string) {
    const h = this.hero
    const healed = h.hp < h.max
    if (healed) h.hp++
    else this.score += 500
    this.cue('heal', h, 0, label + (healed ? ' +1' : ' +500'))
  }

  private collect() {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]
      d.age++
      const gap = distance(this.hero, d)
      if (gap < 112) translate(d, direction(d, this.hero), Math.min(9, gap))
      if (gap < 34) this.heal(this.config.names.pickup)
      else if (d.age < HZ * 7) continue
      this.drops.splice(i, 1)
    }
  }

  hurt(enemy: Kind, from: Point) {
    const h = this.hero
    if (h.safe || this.ended) return
    h.hp--
    h.hit = 15
    h.safe = Math.round(this.tuning.invincibleSeconds * HZ)
    this.combo = 0
    const a = direction(from, h)
    this.cue('hurt', h, a)
    this.freeze = 4
    translate(h, a, 24)
    this.confine(h)
    if (!h.hp) this.end(false, this.config.names[enemy] + ' got you')
  }

  private end(won: boolean, cause: string) {
    this.phase = won ? 'won' : 'lost'
    this.cause = cause
    if (won) this.shots.length = this.bots.length = this.marks.length = 0
    this.cue(this.phase, won && this.boss ? this.boss : this.hero)
  }
}
