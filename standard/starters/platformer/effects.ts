import type { Stage } from './stage.ts'
import type { Picture } from './art.ts'
import { color, fox } from './art.ts'
import type { Run, Signal } from './run.ts'

// The renderer keeps these sprites. A new burst reuses slots from a circular pool.
const LIMIT = 80
const WHITE = 0xfff9d1
type Particle = {
  id: string, born: number, life: number, x: number, y: number, vx: number, vy: number, size: number,
  art: Picture, spin: number, gravity: number, tint: number
}

export class Effects {
  stage: Stage
  run: Run
  accent: number
  trail: number
  pool: Particle[] = []
  cursor = 0

  constructor(s: Stage, run: Run) {
    this.stage = s
    this.run = run
    this.accent = color(run.theme.palette.accent)
    this.trail = color(run.theme.palette.trail)
    for (let i = 0; i < LIMIT; i++) {
      const id = 'fx' + i
      this.pool.push({ id, born: -1, life: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, art: 'spark', spin: 0, gravity: 0, tint: WHITE })
      s.put(id, 'spark', 'sparks', 0, 0, 20, { visible: false })
    }
    for (let i = 0; i < 5; i++) {
      s.put('ghost' + i, 'fox', 'wake', 0, 0, 1, { ...fox.dash, tint: this.trail, add: true, visible: false })
    }
    for (let i = 0; i < 29; i++) {
      const leaf = i < 13
      s.put('mote' + i, leaf ? 'leaf' : 'spark', 'air', 0, 0, leaf ? 12 + i % 4 * 3 : 7, {
        add: !leaf, tint: leaf ? 0xffffff : WHITE, alpha: 0.88,
      })
    }
  }

  private burst(x: number, y: number, n: number, tint: number, power = 1, leaf = false) {
    if (this.stage.reduced) n = Math.ceil(n / 3)
    for (let i = 0; i < n; i++) {
      const p = this.pool[this.cursor++ % LIMIT]
      const angle = i * 2.4 + this.cursor
      const speed = (2.1 + (i * 3 % 7) * 0.62) * power
      p.born = this.run.tick
      p.life = (leaf ? 36 : 20) + (i * 5 % 13)
      p.art = leaf && i % 2 ? 'leaf' : i % 3 ? 'spark' : 'glow'
      p.x = x
      p.y = y
      p.size = p.art === 'glow' ? 45 : 10 + i % 4 * 4
      p.vx = Math.cos(angle) * speed
      p.vy = Math.sin(angle) * speed - (leaf ? 4 : 1)
      p.gravity = leaf ? 0.105 : 0.048
      p.spin = (i % 5 - 2) * 0.11
      p.tint = p.art === 'leaf' ? 0xffffff : i % 4 ? tint : WHITE
    }
  }

  private ring(x: number, y: number, size: number, tint: number) {
    const p = this.pool[this.cursor++ % LIMIT]
    p.born = this.run.tick
    p.life = 19
    p.art = 'ring'
    p.x = x
    p.y = y
    p.size = size
    p.tint = tint
    p.vx = p.vy = p.spin = p.gravity = 0
  }

  signal: Signal = (event, x, y) => {
    const s = this.stage
    switch (event) {
      case 'jump':
      case 'land':
        this.burst(x, y, event === 'jump' ? 6 : 8, 0xffd57f, 0.52, true)
        this.ring(x, y, 92, WHITE)
        break
      case 'dash':
        this.burst(x, y, 13, this.trail)
        this.ring(x, y, 122, this.trail)
        s.pulse(3, this.trail, 0.07)
        break
      case 'wind':
        this.burst(x, y, 25, this.trail, 1.65)
        s.pulse(6, WHITE, 0.22)
        break
      case 'feather':
        this.burst(x, y, 9, this.trail)
        this.ring(x, y, 144, this.trail)
        break
      case 'flame':
        this.burst(x, y, 9, this.accent, 0.83)
        this.ring(x, y, 79, this.accent)
        break
      case 'checkpoint':
      case 'return':
      case 'heal':
        this.ring(x, y, 215, WHITE)
        this.burst(x, y, 24, this.accent, 1.3)
        break
      case 'break':
      case 'hurt':
        this.burst(x, y, 34, 0xff4433, 1.45, true)
        this.ring(x, y, 187, event === 'break' ? this.trail : 0xff4034)
        s.pulse(event === 'break' ? 7 : 12, event === 'break' ? this.trail : 0xff3028, 0.3)
        break
      case 'win':
        this.burst(x, y, 62, this.accent, 2.35, true)
        this.ring(x, y, 485, WHITE)
        s.pulse(7, WHITE, 0.7)
    }
  }

  draw() {
    const { stage: s, run: r } = this
    const t = r.tick
    if (r.phase === 'won' && (t - r.ended) % 18 === 0 && t - r.ended < 150) {
      this.burst(r.x + Math.sin(t) * 291, r.y - 245 - Math.cos(t) * 115, 23, this.accent, 1.7)
    }
    const fast = r.phase === 'playing' && (r.dash > 0 || r.wind)
    if (fast && !s.reduced) {
      this.burst(r.x - r.facing * 43, r.y - 20, 2, this.trail, 0.5)
    }
    for (const p of this.pool) {
      if (p.born < 0) continue
      const age = t - p.born
      if (age >= p.life) {
        s.set(p.id, { visible: false })
        p.born = -1
        continue
      }
      const k = 1 - age / p.life
      const ring = p.art === 'ring'
      const scale = p.size / s.art.pages[p.art].width * (ring ? 1 - k * k : Math.sqrt(k))
      s.set(p.id, {
        x: p.x + p.vx * age, y: p.y + p.vy * age + age * age * p.gravity, rotation: p.spin * age,
        scaleX: scale, scaleY: ring && p.size === 92 ? scale * 0.22 : scale, visible: true, alpha: k,
        material: { albedo: p.art, tint: p.tint, blend: p.art === 'leaf' ? 'normal' : 'add' },
      })
    }
    for (let i = 0; i < 5; i++) {
      const id = 'ghost' + i
      if (fast) {
        s.set(id, { visible: true, x: r.x - r.facing * (i + 1) * 27, y: r.y, scaleX: 0.45 * r.facing, scaleY: 0.39, alpha: (5 - i) * 0.095 })
      } else if (s.scene.sprites[id]?.visible) s.set(id, { visible: false })
    }
    const clock = s.reduced ? 0 : t
    for (let i = 0; i < 29; i++) {
      const phase = i * 47 + clock * 0.028
      const w = s.width + 84, h = s.height + 70
      s.set('mote' + i, {
        x: (i * 381.42 + clock * 0.77 - 0.47 * s.left + 300 * w) % w - w / 2 + 23 * Math.sin(phase),
        y: (i * 221.23 + clock * (i < 13 ? 0.9 + i * 0.04 : 0.32)) % h - h / 2,
        rotation: phase, alpha: i < 13 ? 0.78 : 0.48 + 0.46 * Math.cos(phase),
      })
    }
  }
}
