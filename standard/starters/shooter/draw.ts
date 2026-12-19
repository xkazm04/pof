import { distance, type Arena, type Bot, type Point } from './arena.ts'
import { barrel, rushDistance } from './robots.ts'
import { color } from './assets.ts'
import { Stage, reduced } from './scene.ts'
import { Effects } from './effects.ts'
import { colorOf, rgbOf } from '@pof-std/engine-render'

function mix(from: number, to: number, t: number) {
  const a = rgbOf(from), b = rgbOf(to)
  return colorOf([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
}

export class View {
  stage: Stage
  effects = new Effects()
  private clock = 0

  constructor(stage: Stage) { this.stage = stage }

  frame(g: Arena, ms: number, cursor?: Point) {
    const s = this.stage
    const p = g.config.palette
    const w = g.width, h = g.height
    this.clock += ms / 1000
    const dusk = g.boss ? Math.min(1, g.time / 77) : 0
    const tint = mix(color(p.sand), color(p.showdown), dusk)
    s.sprite('yard', w > h ? 'yard' : 'gulch', w / 2, h / 2, w + 20, h + 18, 0, 1, tint)
    if (g.boss) {
      const b = g.boss
      const pulse = .29 + Math.cos(this.clock * 4) * .06
      s.sprite('yard', 'shade', w / 2, h / 2, w + 20, h + 18, 0, dusk)
      s.sprite('yard', 'glow', g.hero.x, g.hero.y, 329, 289, 0, .35 * dusk, color(p.accent), 0, true)
      if (!g.ended) {
        s.sprite('yard', 'glow', b.x, b.y, 571, 435, 0, pulse * dusk, color(b.open ? p.gold : p.danger), 0, true)
      }
    }
    for (const mark of g.marks) this.zone(g, mark, mark.radius, mark.countdown / 90)
    for (const b of g.bots) this.robot(g, b)
    for (const d of g.drops) {
      const t = this.clock * 6 + d.x
      const y = d.y - 5 * Math.sin(t)
      this.shadow(d.x, d.y + 15, 40)
      s.sprite('dust', 'glow', d.x, d.y, 94, 80, 0, .88, 0xffff99, 0, true)
      s.sprite('bodies', 'carrot', d.x, y - 6, 43, 0, .12 * Math.cos(t), d.age < 350 || d.age % 16 < 10 ? 1 : .45)
      s.sprite('effects', 'spark', d.x - 15, y - 19, 16 + Math.sin(t * 3) * 8)
    }
    if (g.phase !== 'lost') this.jack(g)
    for (const shot of g.shots) {
      const angle = Math.atan2(shot.vy, shot.vx)
      const x = shot.x, y = shot.y
      const tint = color(shot.enemy ? p.danger : p.accent)
      const length = shot.enemy ? 29 : shot.super ? 50 : 34
      s.sprite('shots', 'tail', x - Math.cos(angle) * length * .64, y - Math.sin(angle) * length * .64,
        length, shot.enemy ? 17 : 10, angle, .7, tint)
      if (shot.enemy) {
        s.sprite('shots', 'orb', x, y, 24)
      } else {
        if (shot.super) s.sprite('shots', 'glow', x, y, 72, 0, 0, .7, tint, 0, true)
        s.sprite('shots', 'bolt', x, y, shot.super ? 38 : 28, 0, angle)
      }
    }
    this.effects.paint(s, g, ms, this.clock)
    if (cursor && !g.ended && g.phase !== 'choice') {
      for (let i = 0; i < 2; i++) {
        const c = i ? color(p.cream) : color(p.ink)
        s.sprite('effects', 'ring', cursor.x, cursor.y, 36 - i * 2, 0, 0, 1, c)
        s.sprite('effects', 'disc', cursor.x, cursor.y, 7 - i * 3, 0, 0, 1, c)
        for (let j = 0; j < 4; j++) {
          const a = j * Math.PI / 2
          s.sprite('effects', 'line', cursor.x + Math.cos(a) * 17, cursor.y + Math.sin(a) * 17,
            14 - 3 * i, 5 - 2 * i, a, 1, c)
        }
      }
    }
    s.finish(ms)
  }

  private shadow(x: number, y: number, size: number) {
    this.stage.sprite('dust', 'disc', x + size * .09, y, size, size * .34, -.08, .42, 0x5d1b32)
    this.stage.sprite('dust', 'glow', x, y, size * 1.4, size * .55, 0, .52, 0x501524)
  }

  private zone(g: Arena, p: Point, radius: number, fraction: number) {
    const danger = color(g.config.palette.danger)
    const s = this.stage
    const d = radius * 2
    s.sprite('danger', 'disc', p.x, p.y, d, d, 0, .18 + .21 * (1 - fraction), danger)
    s.sprite('danger', 'ring', p.x, p.y, d, d, 0, 1, danger)
    s.sprite('danger', 'ring', p.x, p.y, Math.max(2, d * (1 - fraction)), 0, 0, .93, 0xfff3cc)
  }

  private warning(g: Arena, b: Bot) {
    const s = this.stage
    const fraction = b.wind / b.duration
    const danger = color(g.config.palette.danger)
    if (b.attack === 'snap' || b.attack === 'land') {
      this.zone(g, b, b.kind === 'boss' ? 122 : 76, fraction)
    } else if (b.attack === 'rush') {
      const width = b.kind === 'boss' ? 165 : 78
      const length = rushDistance(g, b)
      const dx = Math.cos(b.angle), dy = Math.sin(b.angle)
      const x = b.x + dx * length / 2, y = b.y + dy * length / 2
      s.sprite('danger', 'line', x, y, length, width, b.angle, .17 + .22 * (1 - fraction), danger)
      for (const side of [-1, 1]) {
        s.sprite('danger', 'line', x - dy * side * width / 2, y + dx * side * width / 2,
          length, 3.5, b.angle, .95, danger)
      }
      const arrows = Math.ceil(length / 85)
      for (let i = 0; i < arrows; i++) {
        const d = length * (i + 1 - fraction) / arrows
        for (const side of [-1, 1]) {
          s.sprite('danger', 'line', b.x + dx * d + dy * side * 6, b.y + dy * d - dx * side * 6,
            20, 6, b.angle + side * .7, .85, 0xfff3ca)
        }
      }
    } else {
      const muzzle = barrel(b)
      const size = 22 + (1 - fraction) * 22
      if (b.attack === 'fan') {
        s.sprite('danger', 'line', muzzle.x + Math.cos(b.angle) * 285, muzzle.y + Math.sin(b.angle) * 285,
          570, 3, b.angle, .69, danger)
      }
      s.sprite('effects', 'glow', muzzle.x, muzzle.y, size * 2, 0, 0, .95, danger)
      s.sprite('effects', 'orb', muzzle.x, muzzle.y, size * .63)
    }
  }

  private robot(g: Arena, b: Bot) {
    const s = this.stage
    const p = g.config.palette
    const boss = b.kind === 'boss'
    const flying = b.kind === 'sting'
    const beat = this.clock * (boss ? 5 : flying ? 19 : 14) + b.id * 123
    const entering = b.arrive / 25
    const landing = b.attack === 'land'
    const size = boss ? 246 : flying ? 77 : b.kind === 'claw' ? 82 : 111
    if (b.hp <= 0) return
    if (b.wind) this.warning(g, b)
    const ground = b.y + (flying ? 45 : boss ? 71 : b.radius * .76)
    if (landing) {
      const progress = 1 - b.wind / b.duration
      s.sprite('dust', 'king-flash', b.x, b.y, 99 + progress * 183, 0, 0, .6 * progress, color(p.ink))
      s.sprite('danger', 'dashed', b.x, b.y, 264, 0, this.clock * 2, .95, color(p.cream))
    } else this.shadow(b.x, ground, size * (flying ? .66 : .88) * (1 - .5 * entering))
    if (landing && b.wind > 23) return
    const spring = reduced.matches ? 0 : (b.wind ? .12 : 1) * Math.sin(beat)
    const recoil = b.hit * (boss ? .42 : 1.3)
    const rise = entering * entering * 108 + (landing ? (b.wind / 23) ** 2 * 580 : 0)
    const x = b.x + Math.cos(b.kick) * recoil
    const y = b.y - rise + Math.sin(b.kick) * recoil + spring * (flying ? 5 : 2) - (boss ? 41 : 5)
    const w = size * (boss ? 1 : b.face) * (1 + spring * .015 + (b.wind && !landing ? .045 : 0))
    const h = size * (boss ? .95 : flying ? .89 : .742) * (1 - spring * .035 - (b.wind && !landing ? .05 : 0))
    const tilt = boss ? 0 : (spring * .045 + (b.rush ? -.15 : 0)) * b.face
    const art = b.open ? 'core' : boss ? 'king' : b.kind
    s.sprite('bodies', art, x, y, w, h, tilt, 1 - entering, 0xffffff, ground)
    if (b.hit > 0) s.sprite('bodies', art + '-flash', x, y, w, h, tilt, b.hit / (boss ? 14 : 6), 0xfff8d3, ground + .1)
    if (b.open && b.wind) s.sprite('effects', 'glow', x, y + 34, 96, 0, 0, .83, 0xffde55, 0, true)
    if (!boss && b.hp < b.max) {
      const len = size * .59
      const yy = ground + 11
      s.sprite('effects', 'line', b.x, yy, len + 5, 9, 0, 1, color(p.ink))
      s.sprite('effects', 'line', b.x - len * (1 - b.hp / b.max) / 2, yy, len * b.hp / b.max, 4, 0, 1, color(p.danger))
    }
  }

  private jack(g: Arena) {
    const h = g.hero, s = this.stage, p = g.config.palette
    const dash = h.dash > 0
    const running = h.run > .08 && !dash
    const dir = dash ? (Math.cos(h.dashAngle) < 0 ? -1 : 1) : h.face
    const hop = running ? Math.sin(h.stride / 2.7) : Math.sin(this.clock * 5)
    const passing = g.config.hero.costume === 'fox' ? 'jack' : 'crouch'
    const pose = dash ? 'dive' : running ? (hop < -.56 ? passing : 'stride') : 'jack'
    const tint = color(g.charged ? p.gold : p.accent)
    const y = h.y + (reduced.matches ? 0 : -hop * (running ? 4 : 1.7))
    const ground = h.y + 29
    this.shadow(h.x, ground, 74)
    s.sprite('dust', 'ring', h.x, ground, 92, 37, 0, .95, color(p.ink))
    s.sprite('dust', 'ring', h.x, ground, 89, 34, 0, 1, tint)
    if (g.charged) {
      s.sprite('dust', 'glow', h.x, y, 176, 176, 0, .68, tint, 0, true)
      s.sprite('dust', 'dashed', h.x, ground, 107, 48, 0, .95, 0xffffff)
    }
    // Keep Jack readable even when the much taller boss passes in front of him.
    const depth = g.height + 1
    const crossing = g.bots.some(b => !b.arrive && distance(b, h) < b.radius + (b === g.boss ? 106 : 53))
    const alpha = h.safe > 0 && !dash && h.safe % 10 < 4 ? .78 : 1
    const width = dash ? 118 : pose === 'crouch' ? 86 : 96
    const height = dash ? 88 : pose === 'crouch' ? 96 : 105
    const x = h.x - dir * (dash ? 0 : 7)
    const cy = y - (dash ? 13 : pose === 'crouch' ? 17 : 22)
    const tilt = dash ? Math.asin(Math.sin(h.dashAngle)) * dir : h.hit ? -.14 * dir : 0
    if (crossing) {
      s.sprite('bodies', pose + '-flash', x, cy, (width + 10) * dir, height + 10, tilt, 1, color(p.accent), depth - .1)
    }
    s.sprite('bodies', pose, x, cy, width * dir, height, tilt, alpha, 0xffffff, depth)
    if (h.hit || dash) s.sprite('bodies', pose + '-flash', x, cy, width * dir, height, tilt,
      h.hit ? h.hit / 23 : .28, h.hit ? 0xff3555 : color(p.accent), depth + .1)
    if (!dash) this.gun(g, y, dir, depth + .2)
  }

  private gun(g: Arena, y: number, dir: number, depth: number) {
    const h = g.hero
    const a = h.angle - dir * h.recoil * .018
    const reach = 25 - h.recoil * 1.1
    const x = h.x + h.grip + Math.cos(a) * reach - Math.sin(a) * dir * 7
    const cy = y + Math.sin(a) * reach + Math.cos(a) * dir * 7
    this.stage.sprite('bodies', 'gun', x, cy, 56, 41 * dir, a, 1, 0xffffff, depth)
  }
}
