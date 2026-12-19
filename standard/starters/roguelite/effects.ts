import { clamp, color, hero, palette, tau, type GameEvent, type Point } from './rules.ts'
import type { Stage } from './scene.ts'
import { project, view } from './layout.ts'

const fire = color(palette.fire), gold = color(palette.accent)
const red = color(palette.danger), green = color(palette.heal)
const ice = 0xb5c4ff

class Particle {
  x = 0
  y = 0
  vx = 0
  vy = 0
  rotation = 0
  size = 0
  life = 0
  duration = 0
  tint = 0
  shape = ''
}

class Caption {
  x = 0
  y = 0
  life = 0
  source?: number
  damage = 0
  big = false
  el = document.createElement('span')
}

export class Effects {
  sparks = Array.from({ length: 192 }, () => new Particle())
  labels = Array.from({ length: 20 }, () => new Caption())
  cursor = 0
  next = 0

  constructor() {
    const floats = document.getElementById('floats')!
    for (const c of this.labels) {
      c.el.hidden = true
      floats.append(c.el)
    }
  }

  reset() {
    for (const p of this.sparks) p.life = 0
    for (const c of this.labels) {
      c.el.hidden = true
      c.life = 0
    }
  }

  caption(at: GameEvent, label: string, tint: string, big = true) {
    // Twin flames can land in the same frame. Show one total per foe.
    const merge = at.source && this.labels.find(c => c.life > 0.53 && c.source === at.source)
    const c = merge || this.labels[this.next++ % this.labels.length]!
    c.source = at.source
    c.damage = at.value + (merge ? merge.damage : 0)
    c.big = big || !!(merge && merge.big)
    if (at.source) {
      label = String(c.damage)
      if (c.big) tint = palette.accent
    }
    const radius = (at.size || hero.size) * 0.62
    c.x = clamp(at.x, 100, view.width - 100)
    c.y = at.y - radius - 14
    if (c.y < 146) {
      c.y = at.y + 11
      c.x += at.x < view.width / 2 ? radius + 24 : -radius - 24
    }
    for (const other of this.labels) {
      if (other !== c && other.life > 0.27 && Math.abs(other.x - c.x) < 65 &&
        Math.abs(other.y - c.y) < 60) c.x += c.x < view.width / 2 ? 64 : -64
    }
    c.life = 0.72
    c.el.hidden = false
    c.el.style.color = tint
    c.el.className = c.big ? 'big' : ''
    c.el.textContent = label
  }

  add(at: Point, shape: string, tint: number, size: number, duration: number, rotation = 0, speed = 0) {
    const p = this.sparks[this.cursor++ % this.sparks.length]!
    p.shape = shape
    p.x = at.x
    p.y = at.y
    p.tint = tint
    p.size = size
    p.duration = p.life = duration
    p.rotation = rotation
    p.vx = Math.cos(rotation) * speed
    p.vy = Math.sin(rotation) * speed
  }

  burst(at: Point, tint: number, n: number, strength = 1) {
    for (let i = 0; i < n; i++) {
      const dash = i % 3 === 0
      const dir = tau * (i + Math.random()) / n
      const distance = strength * (0.45 + Math.random())
      this.add(at, dash ? 'streak' : 'sparkle', i % 4 === 1 ? 0xfffce5 : tint,
        (dash ? 43 : 14) * distance, 0.21 + Math.random() * 0.31, dir, distance * 370)
    }
  }

  react(s: Stage, e: GameEvent) {
    if (view.tall) e = { ...e, ...project(e), dir: e.dir + view.turn }
    switch (e.cue) {
      case 'fire':
        this.add(e, 'arc', fire, hero.size * 1.4, 0.17, e.dir)
        break
      case 'strike':
      case 'critical': {
        const crit = e.cue === 'critical'
        const tint = crit ? gold : fire
        this.add(e, 'glow', tint, crit ? 163 : 93, 0.15)
        this.add(e, 'sparkle', 0xffffff, crit ? 98 : 53, 0.16, -0.3)
        this.burst(e, tint, crit ? 16 : 7, crit ? 1.2 : 0.8)
        this.caption(e, String(e.value), crit ? palette.accent : '#ffffff', crit)
        if (crit) s.shake(4, 120)
        break
      }
      case 'fall':
        this.add(e, 'ring', gold, e.value * 1.53, 0.22)
        this.burst(e, gold, 15, 1.2)
        this.burst(e, red, 6, 0.7)
        s.shake(3)
        break
      case 'dash':
        this.add(e, 'ring', fire, 150, 0.3)
        this.burst(e, fire, 12, 0.95)
        break
      case 'ouch':
        this.add(e, 'glow', red, 210, 0.38)
        this.burst(e, red, 20, 1.35)
        this.caption(e, '−1', '#ff948d')
        s.flash(red, 0.27, 245)
        s.shake(10, 265)
        break
      case 'heal':
        this.caption(e, '+' + e.value, palette.heal)
        this.add(e, 'ring', green, 172, 0.5)
        this.burst(e, green, 12)
        break
      case 'reflect':
      case 'block': {
        const returning = e.cue === 'reflect'
        if (returning && e.value > 1) {
          const label = this.labels.find(c => c.life > 0 && c.el.textContent?.startsWith('Return'))
          if (label) {
            label.el.textContent = 'Return ×' + e.value
            label.life = 0.72
            break
          }
        }
        this.caption(e, returning ? 'Return!' : 'Ward', palette.accent)
        this.add(e, 'seal', gold, 163, 0.4)
        this.burst(e, gold, 12)
        break
      }
      case 'impact':
      case 'frost': {
        const tint = e.cue === 'impact' ? red : ice
        this.add(e, 'ring', tint, e.value * 2.2, 0.27)
        this.add(e, 'glow', tint, e.value * 2.7, 0.34)
        this.burst(e, tint, 18, e.value / 69)
        if (e.value > 100) s.shake(5, 200)
        break
      }
      case 'spawn':
        this.add(e, 'seal', red, 124, 0.54)
        break
      case 'rage':
        s.flash(red, 0.35, 465)
        s.shake(9, 365)
        this.burst(e, red, 42, 2.1)
        this.add(e, 'seal', red, 1060, 0.69)
        break
      case 'clear':
        this.add(e, 'seal', gold, 700, 0.73)
        this.burst(e, gold, 30, 1.75)
        break
      case 'release':
        this.add(e, 'shogun-flash', 0xffc15c, 238, 0.56)
        this.add(e, 'bar', 0xfffce5, 3280, 0.22, -0.22)
        break
      case 'win':
        this.burst(e, gold, 70, 4)
        this.add(e, 'ring', gold, 1460, 1.07)
        s.flash(0xffedb5, 0.65, 740)
        s.shake(10, 320)
        break
    }
  }

  paint(s: Stage, step: number) {
    for (const p of this.sparks) {
      if (p.life <= 0) continue
      const a = p.life / p.duration
      const scale = p.shape === 'ring' || p.shape === 'seal' ? 1 - a * a * 0.84 :
        p.shape === 'arc' ? 1.3 - a * 0.4 : 0.25 + 0.75 * a
      const h = p.shape === 'bar' ? 16 * a : 0
      s.draw('magic', p.shape, p.x, p.y, p.size * scale, h, p.tint, Math.min(0.87, a * 1.5), p.rotation, true)
      p.x += p.vx * step * a * a
      p.y += p.vy * step * a * a
      p.life -= step
    }
    for (const c of this.labels) {
      if (c.life <= 0) continue
      const t = 1 - c.life / 0.72
      const y = c.y - 54 * (1 - (1 - t) ** 2)
      const scale = s.reduced ? 1 : 1 + 0.35 * Math.sin(Math.PI * Math.min(1, t * 3))
      c.el.style.transform = 'translate(' + c.x + 'px,' + y + 'px) translate(-50%,-50%) scale(' + scale + ')'
      c.el.style.opacity = String(Math.min(1, (1 - t) * 3))
      c.life -= step
      if (c.life <= 0) c.el.hidden = true
    }
  }
}
