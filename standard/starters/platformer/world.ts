import { color, fox, gallop } from './art.ts'
import { Effects } from './effects.ts'
import { landscape, paintSky } from './landscape.ts'
import { banks, flames, gate, hazards, lamps } from './level.ts'
import { clamp, RETURN_FRAMES, type Run } from './run.ts'
import type { Stage } from './stage.ts'

const LANE = 0.31

export class World {
  stage: Stage
  run: Run
  fx: Effects
  fallCamera = 0
  fade = 0
  still = 0
  stride = 0

  constructor(s: Stage, r: Run) {
    this.stage = s
    this.run = r
    s.clear()
    s.left = 0
    landscape(s, r)
    hazards.forEach((h, i) => {
      const mask = h.kind === 'mask'
      s.put('redGlow' + i, 'glow', 'danger', h.x, h.y - 20, 178, { tint: 0xff2411, add: true })
      s.put('danger' + i, h.kind, 'danger', h.x, h.y + 3, mask ? 113 : 186, { anchorY: 1 })
    })
    flames.forEach((f, i) => {
      s.put('halo' + i, 'glow', 'items', f.x, f.y, 100, { add: true, tint: color(r.theme.palette.flame), alpha: 0.9 })
      s.put('fire' + i, 'flame', 'items', f.x, f.y, 29)
    })
    s.put('shade', 'shadow', 'wake', 0, 0, 83, { height: 15, tint: 0x14142e })
    this.fx = new Effects(s, r)
    s.put('fox', 'fox', 'hero', r.x, r.y, 1, { ...fox.idle })
    for (let i = 0; i < 17; i++) {
      s.put('floating' + i, 'lantern', 'festival', 0, 0, i % 3 * 16 + 18, { visible: false })
    }
    s.put('veil', 'veil', 'air', 0, 0, 2048, { height: 4096, visible: false, tint: color(r.theme.palette.ink) })
    s.put('beacon', 'lamp', 'air', 0, 0, 122, { visible: false, anchorY: 1 })
  }

  follow() {
    const { run: r, stage: s } = this
    this.still = r.bank >= 0 && !r.vx ? this.still + 1 : 0
    if (r.bank >= 0 && !r.dash) this.stride = (this.stride + Math.abs(r.vx) / 60) % 96
    const cap = gate.x - s.width * 0.62
    const offset = s.width * LANE
    this.fade = 0
    if (r.phase === 'returning') {
      const age = RETURN_FRAMES - r.recover
      const p = clamp((age - 11) / 35, 0, 1)
      const target = Math.max(0, lamps[r.checkpoint].x - offset)
      if (p === 0) this.fallCamera = s.left
      // Skip fast reverse scrolling on long returns. Move the camera under the fade.
      if (s.reduced || Math.abs(target - this.fallCamera) > s.width * 0.72) {
        this.fade = clamp(Math.min(age - 5, 40 - age) / 14, 0, 1)
        if (age >= 22) s.left = target
      } else {
        s.left = this.fallCamera + (target - this.fallCamera) * p * p * (3 - 2 * p)
      }
    } else {
      const ahead = !s.reduced && r.facing < 0 && r.vx < 0 ? 0.55 * s.width : offset
      const target = r.phase === 'won' && s.height >= s.width ? gate.x - s.width / 2 : clamp(r.x - ahead, 0, cap)
      s.left += (target - s.left) * (r.wind ? 0.27 : 0.144)
    }
  }

  private actors() {
    const { stage: s, run: r } = this
    const now = r.tick
    if (this.fade || s.scene.sprites.veil?.visible) {
      // The lantern stays in place as its platform comes back into view.
      const lamp = lamps[r.checkpoint]
      const start = r.checkpoint === 0
      const scale = (start ? 87 : 122) / s.art.pages.lamp.width
      s.set('veil', { visible: !!this.fade, alpha: this.fade })
      s.set('beacon', {
        visible: !!this.fade, alpha: this.fade,
        x: (start ? 103 : Math.min(lamp.x, s.width * LANE)) - s.width / 2,
        y: lamp.y - 360 + (start ? 9 : 6), scaleX: scale, scaleY: scale,
      })
    }
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i]
      if (h.x < s.left - 134 || h.x > s.left + s.width + 134) continue
      const visible = !r.broken.has(i)
      const pulse = Math.sin(now / 11)
      s.set('danger' + i, { visible, y: h.kind === 'mask' ? h.y + pulse * 7 : h.y + 4 })
      s.set('redGlow' + i, { visible, alpha: 0.52 + pulse * 0.28 })
    }
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i]
      if (f.x < s.left - 60 || f.x > s.left + s.width + 60) continue
      const visible = !r.collected.has(i)
      const pulse = Math.sin(now / 12 + i * 0.77)
      const y = f.y + pulse * 4
      s.set('halo' + i, { y, visible, alpha: 0.77 + pulse * 0.2 })
      s.set('fire' + i, { y, visible, rotation: Math.sin(now * 0.16 + i) * 0.077, scaleY: 0.31 + 0.022 * pulse })
    }
    const fast = r.dash || r.wind
    const unsupported = r.bank < 0
    const moving = Math.abs(r.vx) > 10
    const idle = this.still % 335
    const pose = r.phase === 'won' ? fox.sit
      : fast ? fox.dash
      : unsupported ? (r.vy < 70 ? fox.rise : fox.fall)
      : moving ? gallop[Math.floor(this.stride / 16)]
      : idle > 266 && idle < 320 ? fox.look
      : idle >= 163 && idle < 170 ? fox.blink
      : fox.idle
    const squash = Math.max(0, 1 - (now - r.lastLand) / 8)
    const breath = moving ? 0 : Math.sin(now / 16) * 0.022
    const visible = r.phase !== 'returning' && (r.phase !== 'lost' || r.reason === 'time' || r.reason === 'flames')
    const scale = r.phase === 'won' ? 0.424 : 0.395
    s.set('fox', {
      ...pose, visible, x: r.x, y: r.y + 2,
      scaleX: scale * r.facing * (1 + 0.14 * squash), scaleY: scale * (1 + breath - 0.2 * squash),
    })
    const below = banks.find(b => b.left <= r.x && r.x <= b.right && b.y >= r.y - 5)
    s.set('shade', { x: r.x, y: below?.y, visible: visible && !!below, alpha: below ? clamp(0.7 - (below.y - r.y) / 280, 0.19, 0.7) : 0 })

    if (r.phase === 'won') {
      for (let i = 0; i < 17; i++) {
        const age = now - r.ended
        s.set('floating' + i, {
          visible: true,
          x: s.width * ((i * 7 % 17) / 17 - 0.5) + Math.sin(age / 41 + i) * 22,
          y: (s.height + 160) / 2 - (Math.max(0, age - i * 3) * (1.3 + i % 6 * 0.53)) % (s.height + 160),
          rotation: Math.sin(now / 24 + i) * 0.14,
        })
      }
    }
  }

  draw(frames: number) {
    paintSky(this.stage, this.run)
    this.actors()
    this.fx.draw()
    this.stage.submit(frames)
  }
}
