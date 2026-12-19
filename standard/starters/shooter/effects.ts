import { valueAt } from '@pof-std/engine-core'
import { color } from './assets.ts'
import { TAU, type Arena, type Signal, type Point } from './arena.ts'
import { Stage, reduced } from './scene.ts'

type Particle = Point & {
  asset: string, vx: number, vy: number, age: number, life: number, size: number, tint: number,
  angle: number, ground: boolean, expand: boolean
}

export class Effects {
  private pool: Particle[] = []
  private head = 0
  private counter = 0
  private stride = 0
  private random() { return valueAt(800, this.counter++) }

  private add(p: Point, asset: string, size: number, tint: number, life: number,
    angle = 0, speed = 0, ground = false, expand = false) {
    const vx = Math.cos(angle) * speed
    const vy = Math.sin(angle) * speed
    const fx = this.pool[this.head] ??= {} as Particle
    fx.x = p.x
    fx.y = p.y
    fx.angle = angle
    fx.asset = asset
    fx.age = 0
    fx.vx = vx
    fx.vy = vy
    fx.tint = tint
    fx.size = size
    fx.life = life
    fx.ground = ground
    fx.expand = expand
    this.head = (this.head + 1) % 192
  }

  emit(s: Stage, g: Arena, event: Signal) {
    const p = g.config.palette
    const gold = color(p.gold), teal = color(p.accent), danger = color(p.danger)
    const { cue, angle } = event
    const shake = (strength: number, ms: number) => {
      s.commands.push({ op: 'effect', effect: { kind: 'shake', durationMs: ms, intensity: g.tuning.shake * strength } })
    }
    const flash = (color: number, intensity: number) => {
      if (!reduced.matches) s.commands.push({ op: 'effect', effect: { kind: 'flash', durationMs: 200, color, intensity } })
    }
    const spray = (count: number, size: number, tint: number, speed: number) => {
      const n = reduced.matches ? Math.ceil(count / 3) : count
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n + this.random() * .6
        this.add(event, i % 3 ? 'tail' : 'spark', size * (.5 + this.random()), i % 2 ? tint : 0xfffada,
          .16 + this.random() * .29, a, speed * (.45 + this.random()))
      }
    }
    switch (cue) {
      case 'shoot':
        this.add(event, 'flash', 41, 0xffffb1, .085, angle, 150)
        this.add(event, 'glow', 70, gold, .1)
        break
      case 'hit':
        this.add(event, 'flash', 47, 0xfff8d7, .12, angle + Math.PI)
        spray(5, 14, gold, 253)
        break
      case 'burst':
        shake(3, 83)
        this.add(event, 'disc', 70, 0x974126, 2.4, angle, 0, true)
        this.add(event, 'ring', 143, 0xffffce, .28, 0, 0, false, true)
        this.add(event, 'flash', 98, 0xffac20, .19, angle)
        this.add(event, 'flash', 74, 0xffffd6, .16, angle + .4)
        spray(15, 23, gold, 427)
        for (let i = 0; i < 7; i++) {
          this.add(event, 'line', 6 + this.random() * 7, i % 2 ? 0x602638 : 0xe83423, .6, this.random() * TAU, 410)
        }
        break
      case 'hurt':
        shake(11, 280)
        flash(danger, .32)
        spray(13, 27, danger, 452)
        break
      case 'dash': case 'super': case 'charge':
        if (cue === 'super') { shake(8, 205); flash(teal, .26) }
        this.add(event, 'ring', cue === 'super' ? 485 : 186, teal, .35, 0, 0, false, true)
        spray(cue === 'super' ? 25 : 9, 22, teal, 329)
        break
      case 'reflect':
        this.add(event, 'spark', 33, 0xffffff, .21, angle)
        break
      case 'parry':
        this.add(event, 'spark', 104, 0xffffe0, .26, angle)
        this.add(event, 'ring', 143, teal, .31, 0, 0, false, true)
        spray(11, 25, teal, 421)
        break
      case 'heal': case 'upgrade':
        this.add(event, 'ring', 188, 0xffffff, .36, 0, 0, true, true)
        spray(22, 21, cue === 'heal' ? 0x9cff36 : teal, 372)
        break
      case 'break': case 'won': case 'lost':
        flash(0xffebae, .5)
        shake(14, 412)
        this.add(event, 'ring', 555, 0xfffbba, .4, 0, 0, false, true)
        for (let i = 0; i < 16; i++) this.add(event, 'flash', 101, i % 2 ? 0xff8832 : gold, .48, TAU * i / 16, 491)
        spray(35, 40, gold, 787)
        break
      case 'slam': {
        const small = event.text === 'snap' || event.text === 'stop'
        const size = small || event.text === 'mark' ? 156 : 270
        shake(small ? 2 : 6, 172)
        this.add(event, 'disc', size, danger, .19, 0, 0, true)
        this.add(event, 'ring', size, 0xfff9df, .21, 0, 0, true)
        spray(small ? 6 : 14, 25, 0xff5d0b, 443)
        break
      }
      case 'volley':
        this.add(event, 'flash', 65, danger, .15, angle)
        break
    }
  }

  paint(s: Stage, g: Arena, ms: number, clock: number) {
    const h = g.hero
    const dt = ms / 1000
    if (!reduced.matches && !g.ended && (h.dash || Math.abs(h.stride - this.stride) >= 3)) {
      this.stride = h.stride
      const feet = { x: h.x + this.random() * 29 - 15, y: h.y + 23 }
      this.add(feet, 'disc', 28, 0xffebac, .35, -this.random() * Math.PI, 69, true, true)
      if (h.dash) {
        this.add(h, 'dive-flash', 102, color(g.config.palette.accent), .16, h.dashAngle, 0, true)
      }
    }
    for (const fx of this.pool) {
      if (fx.age >= fx.life) continue
      const t = fx.age / fx.life
      fx.x += fx.vx * dt
      fx.y += fx.vy * dt
      fx.vx *= Math.exp(-5 * dt)
      fx.vy *= Math.exp(-5 * dt)
      fx.age += dt
      const w = fx.size * (fx.expand ? .18 + .82 * (2 * t - t * t) : 1 - .63 * t)
      const height = fx.asset === 'disc' && fx.ground ? w * .49 : fx.asset === 'line' ? w * .68 : 0
      const angle = fx.asset === 'line' ? fx.angle + t * 9 : fx.asset === 'disc' ? 0 : fx.angle
      s.sprite(fx.ground ? 'dust' : 'effects', fx.asset, fx.x, fx.y, w, height, angle,
        (1 - t) * (fx.ground ? .52 : 1), fx.tint)
    }
    // Dust motes and glints off the ore keep the canyon alive before the first input.
    if (!reduced.matches) for (let i = 0; i < 18; i++) {
      const x = (valueAt(13, i) * g.width + clock * 24) % g.width
      const y = valueAt(97, i) * g.height + 16 * Math.cos(clock * 2 + i)
      s.sprite('dust', 'disc', x, y, 3.5 + Math.sin(i), 0, 0, .56, 0xfff6bd)
    }
  }
}
