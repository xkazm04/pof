import { valueAt } from '@pof-std/engine-core'
import { FLOOR, type Duel, type CombatEvent } from './duel.ts'
import { color } from './theme.ts'
import type { ScenePainter } from './scene.ts'

const blastFrames = Array.from({ length: 8 }, (_, i) =>
  ({ x: i % 4 * 228, y: Math.floor(i / 4) * 228, w: 228, h: 228 }))
const shards = [
  { x: 433, y: 189, w: 40, h: 33 }, { x: 513, y: 213, w: 32, h: 26 },
  { x: 339, y: 261, w: 23, h: 27 }, { x: 164, y: 196, w: 36, h: 39 },
]

interface Particle {
  age: number
  life: number
  image: string
  x: number
  y: number
  dx: number
  dy: number
  gravity: number
  size: number
  tint: number
  angle: number
}

export class Effects {
  private rng = 0
  private next = 0
  private pool: Particle[] = Array.from({ length: 170 }, () => ({
    age: 0, life: 0, image: 'dot', x: 0, y: 0, dx: 0, dy: 0, gravity: 0, size: 0, tint: 0, angle: 0,
  }))
  private random() { return valueAt(4189, this.rng++) }

  private spawn(image: string, tint: number, x: number, y: number, dx: number, dy: number, size: number, gravity: number, life: number) {
    const p = this.pool[this.next]
    this.next = (this.next + 1) % this.pool.length
    p.image = image
    p.tint = tint
    p.age = 0
    p.x = x
    p.y = y
    p.dx = dx
    p.dy = dy
    p.size = size
    p.gravity = gravity
    p.life = life
    p.angle = this.random() * Math.PI
  }

  private shower(x: number, y: number, n: number, power: number, tint: number) {
    for (let i = 0; i < n; i++) {
      const direction = this.random() * Math.PI * 2
      const speed = (0.25 + 0.75 * this.random()) * power
      this.spawn('spark', i % 3 ? tint : 0xfffce9, x, y,
        Math.sin(direction) * speed, Math.cos(direction) * speed - 1.6,
        2 + this.random() * 3, 0.24, 11 + this.random() * 17)
    }
  }

  private detonate(x: number, y: number, scale: number) {
    this.spawn('blast', 0xff9830, x, y, 0, -0.42, 212 * scale, -0.033, 31)
    this.shower(x, y, 34, 15 * scale, 0xffc955)
    this.spawn('flash', 0xfff3bd, x, y, 0, 0, 174 * scale, 0, 7)
  }

  react(e: CombatEvent, d: Duel, draw: ScenePainter) {
    const { x, y, cue } = e
    const blue = color(d.theme.palette.accent)
    const red = color(d.theme.palette.rival)
    switch (cue) {
      case 'shot':
      case 'burst': {
        const player = cue === 'shot'
        const dir = player ? 1 : -1
        this.spawn('flash', player ? blue : 0xff8938, x + dir * 12, y, 0, 0, player ? 95 : 75, 0, 7)
        this.shower(x, y, 5, 6, player ? blue : 0xffac44)
        this.spawn('shell', 0xffcc66, x - dir * 102, y + 10, -dir * (3 + this.random() * 3), -4, 9, 0.38, 64)
        if (player) draw.shake(1.7, 85)
        break
      }
      case 'strike':
        this.shower(x, y, e.critical ? 18 : 10, 10, e.critical ? 0xffdd52 : 0xff9f50)
        this.spawn('flash', e.critical ? 0xffff99 : blue, x, y, 0, 0, e.critical ? 110 : 75, 0, 9)
        break
      case 'launch':
        this.shower(x, y, 14, 8, 0xff8650)
        break
      case 'lance':
      case 'beam':
        draw.shake(7, 355)
        draw.flash(cue === 'beam' ? red : blue, 0.23, 200)
        this.shower(x, y, 24, 12, 0xffee8f)
        break
      case 'hurt':
        this.detonate(x, y, 0.75)
        draw.shake(8, 280)
        draw.flash(0xff263c, 0.3, 240)
        break
      case 'blast':
        this.detonate(x, y - 48, 1.06)
        draw.shake(5, 270)
        break
      case 'phase':
      case 'crash':
        this.detonate(x, y, 1.45)
        this.detonate(x + 76, y + 58, 1.15)
        if (cue === 'phase' || d.rival === 0) {
          for (let i = 0; i < 13; i++) {
            this.spawn('rival-' + d.theme.id, 0xffffff, x + this.random() * 70 - 30, y,
              this.random() * 19 - 13, this.random() * -13 - 3, 10 + this.random() * 20, 0.42, 60 + this.random() * 28)
          }
        }
        draw.shake(9, 440)
        draw.flash(0xffe6c1, 0.4, 220)
        break
      case 'land':
      case 'step':
      case 'jump':
        for (let i = 0; i < (cue === 'step' ? 3 : 15); i++) {
          const dir = i % 2 ? 1 : -1
          this.spawn('steam', 0xffdfca, x + dir * 65, y - 8, dir * (2 + 5 * this.random()), -this.random() * 2, 22 + this.random() * 21, -0.04, 18)
        }
        if (cue === 'land') draw.shake(4, 190)
        break
      case 'repair':
        this.shower(x, y, 20, 9, color(d.theme.palette.repair))
        if (!d.lance) draw.flash(color(d.theme.palette.repair), 0.13, 230)
        for (let i = 0; i < 9; i++) {
          this.spawn('heal', color(d.theme.palette.repair), x + this.random() * 190 - 95, y - this.random() * 100, 0, -3, 15, 0, 45)
        }
        break
    }
  }

  tick(d: Duel) {
    for (const p of this.pool) {
      if (p.age >= p.life) continue
      p.age++
      p.x += p.dx
      p.y += p.dy
      p.dy += p.gravity
      if (p.image === 'steam') p.dx *= 0.92
      if (p.y > FLOOR && p.gravity > 0) {
        p.y = FLOOR
        p.dy *= -0.43
        p.dx *= 0.73
      }
    }
    if (!d.ended && d.service && d.clock % 3 === 0) {
      this.spawn('steam', d.action === 'overheat' ? 0xff9868 : 0xc3ebff,
        d.px - 76, FLOOR - d.elevation - 211, -2 - this.random() * 2, -3, 44, -0.09, 28)
    }
    if ((d.phase === 2 || !d.rival || !d.hull) && (d.clock + d.ending) % 5 === 0) {
      this.spawn('steam', 0x38283f, (d.hull ? d.rx : d.px) + 44, FLOOR - (d.ended ? 120 : 228), 1.3, -2.6, 48, -0.05, 44)
    }
  }

  render(draw: ScenePainter) {
    for (const p of this.pool) {
      if (p.age >= p.life) continue
      const fade = 1 - p.age / p.life
      const { x, y, tint, size } = p
      switch (p.image) {
        case 'spark':
          draw.streak(x, y, x - p.dx * 1.72 * fade, y - p.dy * 1.72 * fade, size * fade, tint, fade * 2)
          break
        case 'flash':
          draw.glow(x, y, size * 2, size * 2, tint, draw.reduced ? fade * 0.35 : fade)
          draw.sprite('spark', x, y, size * fade * 1.8, size * fade * 1.15, { tint, angle: p.angle, add: true, opacity: draw.reduced ? 0.32 : 1 })
          draw.sprite('spark', x, y, size * fade, size * fade, { angle: 0.15, opacity: draw.reduced ? 0.5 : 1 })
          break
        case 'heal':
          draw.sprite('dot', x, y, size, size / 3, { tint, opacity: fade })
          draw.sprite('dot', x, y, size / 3, size, { tint, opacity: fade })
          break
        case 'shell':
          draw.sprite('dot', x, y, size, 4, { tint, angle: p.angle + p.age / 3, opacity: fade * 2 })
          break
        case 'blast': {
          const frame = blastFrames[Math.floor(8 * (1 - fade))]
          draw.glow(x, y, size * 1.6, size * 1.4, tint, fade ** 2)
          draw.sprite('blast', x, y, size, size, { frame, opacity: Math.min(1, fade * 4), angle: p.angle * 0.35 })
          break
        }
        case 'steam': {
          const s = size * (1.4 - fade * 0.8)
          draw.sprite('puff', x, y, s, s, { angle: p.angle, tint, opacity: fade * 0.55 })
          break
        }
        default: {
          const frame = shards[Math.floor(p.angle * 7) % shards.length]
          draw.sprite(p.image, x, y, size, size, { frame, angle: p.angle + p.age / 4, opacity: fade * 2 })
        }
      }
    }
  }
}
