import { valueAt } from '@pof-std/engine-core'
import { FLOOR, WIDTH, PORT, clamp, gunTime, hasMissile, missilePosition, missileTime, shotPosition, type Duel } from './duel.ts'
import { color } from './theme.ts'
import { Effects } from './effects.ts'
import type { ScenePainter } from './scene.ts'

const body = { x: 0, y: 0, w: 684, h: 468 }
const leftLeg = { x: 0, y: 468, w: 342, h: 396 }
const rightLeg = { x: 342, y: 468, w: 342, h: 396 }

// Original sheet-space pivot locations. Left and right refer to the displayed legs.
const rigs = {
  hero: { pivot: 480, hip: 692, foot: 1172, scale: 0.24, left: 346, right: 685, offset: 114 },
  rival: { pivot: 764, hip: 741, foot: 1190, scale: 0.248, left: 527, right: 922, offset: -61 },
}

export class Arena {
  effects = new Effects()
  time = 0

  tick(d: Duel, draw: ScenePainter) {
    this.time++
    this.effects.tick(d)
    for (const e of d.events) this.effects.react(e, d, draw)
  }

  private background(draw: ScenePainter, d: Duel) {
    const t = this.time
    const px = draw.reduced ? 0 : (d.px - 226) / 38
    draw.layer = 'sky'
    draw.sprite('harbor', WIDTH / 2 - px, 198, 1344, 672, { tint: color(d.theme.palette.skyTint) })
    draw.glow(640 - px, 270, 460, 466, 0xffc15d, 0.1 + 0.037 * Math.sin(t / 50))
    if (d.phase === 2) draw.sprite('dot', 640, 280, 1350, 620, { tint: 0x721358, opacity: 0.19 })
    // Distant lights and a formation of three planes passing the sun.
    for (const [x, y] of [[97, 309], [1100, 316], [1277, 126], [142, 344]]) {
      draw.glow(x - px, y, 14, 14, 0xff463c, 0.6 + Math.sin((t + x) / 20) * 0.56)
    }
    if (!draw.reduced) {
      for (let i = 0; i < 3; i++) {
        const x = ((t * 0.86 + 820) % 2110) - 335 - i * 36
        const y = 266 - x * 0.077 + [0, -17, 15][i]
        draw.streak(x - 9, y, x - 114, y + 9, 1.8, 0xfce6be, 0.36)
        draw.sprite('dot', x, y, 16, 3, { tint: 0x613053, angle: -0.07 })
        draw.streak(x - 2, y, x - 7, y - 5, 3, 0x613053)
      }
    }
    draw.layer = 'deck'
    draw.sprite('deck', 640, 627, 1344, 272, { tint: color(d.theme.palette.deckTint) })
    draw.sprite('dot', 640, 492, 1340, 4, { tint: 0xffae6a, opacity: 0.62 })
    draw.sprite('dot', 640, 497, 1340, 6, { tint: 0x180f25, opacity: 0.78 })
    for (let i = 0; i < 27; i++) {
      const wind = draw.reduced ? 0 : t * (0.25 + valueAt(1, i) * 0.6)
      const x = (valueAt(2, i) * WIDTH + wind) % WIDTH
      const y = 510 - ((valueAt(3, i) * 400 + wind * 0.52) % 400)
      draw.sprite('dot', x, y, 2 + i % 4, 2, { tint: 0xffdb94, opacity: 0.52 + Math.sin(t * 0.033 + i) * 0.38, angle: -0.45 })
    }
    draw.sprite('shadow', d.px, FLOOR + 2, 344 - d.elevation * 0.3, 48, { opacity: 1 - d.elevation / 400 })
    draw.sprite('shadow', d.rx, FLOOR + 1, 359, 54)
    this.supply(draw, d)
  }

  private supply(draw: ScenePainter, d: Duel) {
    const s = d.supply
    if (!s) return
    const tint = color(d.theme.palette.repair)
    const kit = 'kit-' + d.theme.id
    if (s.age < 180) {
      const x = s.age <= 90 ? s.x - (90 - s.age) ** 2 * 0.09 : s.x + (s.age - 90) ** 2 * 0.17
      const y = 145 + Math.cos(s.age / 8) * 4
      draw.sprite('drone', x, y, 109, 70)
      if (s.age < 91) draw.sprite(kit, x, y + 43, 53, 45)
    }
    if (!s.taken && s.age >= 91 && (s.age < 468 || s.age % 16 < 10)) {
      const y = s.y + 3 * Math.sin(s.age / 9)
      draw.glow(s.x, FLOOR, 148, 26, tint, 0.6)
      draw.glow(s.x, y, 150, 128, tint, 0.5)
      draw.sprite(kit, s.x, y, 62, 53)
      for (let i = 0; i < 6; i++) {
        const r = (s.age + i * 14) % 87
        draw.sprite('dot', s.x + 38 * Math.sin(i * 5), y + 15 - r, 4, 4, { tint, opacity: 1 - r / 95 })
      }
    }
  }

  private mech(draw: ScenePainter, d: Duel, side: 'hero' | 'rival') {
    const hero = side === 'hero'
    const rig = rigs[side]
    const { hip, pivot, foot, scale } = rig
    const palette = d.theme.palette
    const tint = color(hero ? palette.accent : palette.rival)
    const dir = hero ? 1 : -1
    const x = hero ? d.px : d.rx
    const lift = hero ? d.elevation : 0
    const hurt = hero ? d.hit : d.enemyHit
    const dead = (hero ? d.hull : d.rival) <= 0
    const death = dead ? clamp((d.ending - 13) / 18, 0, 1) : 0
    const recoil = hero ? d.recoil : d.enemyRecoil
    const stride = lift ? 0 : clamp(Math.abs(hero ? d.vx / 4.5 : d.rivalVelocity / 2.3), 0, 1)
    const swing = hero ? d.walk : d.rivalWalk
    const shock = hero ? Math.sin(d.landing * Math.PI / 14) ** 2 : 0
    const idle = Math.sin(this.time / 19 + dir) * 2.2
    const crouch = shock * 11 + Math.abs(Math.sin(swing)) * stride * 5 + death * 67
    const y = FLOOR - lift - (foot - hip) * scale + crouch
    const skin = side + '-' + d.theme.id
    const kick = (recoil * 1.05 + hurt * 0.65) * -dir
    const angle = dir * (hurt * -0.005 - recoil * 0.0025 - death * 0.27) + (hero ? d.vx * 0.007 : d.rivalVelocity * 0.009)
    const brightness = dead ? 0x504263 : 0xffffff
    // Keep the armor readable under rapid hits. A lance has a longer white impact.
    const flash = Math.min(0.86, hurt / (hero ? 17 : 10)) * (draw.reduced ? 0.35 : 1)
    const torsoX = x + kick
    const torsoY = y + idle + 2 + death * 19
    const jet = clamp(lift / 100, 0, 1)
    draw.layer = 'mechs'

    for (const left of hero ? [false, true] : [true, false]) {
      const footX = left ? rig.left : rig.right
      const frame = left ? leftLeg : rightLeg
      const ax = (footX + (left ? 0 : rig.offset - 627)) / 627
      const ay = (hip - 528) / 726
      const sign = left ? 1 : -1
      const raise = Math.max(0, -Math.cos(swing) * sign) * 23 * stride + jet * (left ? 24 : 9)
      const length = 1 - (raise + crouch) / ((foot - hip) * scale)
      const legAngle = sign * (stride * 0.18 * Math.sin(swing) + jet * 0.15)
      const jointX = x + (footX - pivot) * scale
      if (jet > 0) {
        const fx = x + (left ? -69 : 75)
        draw.glow(fx, FLOOR - lift - raise + 17, 72, 133, tint, jet)
        const height = 50 + 10 * Math.cos(this.time)
        draw.sprite('spark', fx, FLOOR - lift - raise + 7, 42, height * 2, { tint, opacity: jet, add: true })
      }
      const style = { frame, ax, ay, angle: legAngle, tint: brightness }
      draw.sprite(skin, jointX, y, 627 * scale, 726 * scale * length, style)
      if (hurt) draw.sprite(side + 'Flash', jointX, y, 627 * scale, 726 * scale * length, { ...style, opacity: flash * 0.72 })
    }
    const pose = { frame: body, ax: pivot / 1254, ay: hip / 858, angle, tint: brightness }
    const cracked = !hero && d.phase === 2
    const upper = cracked ? 'broken' : side
    draw.sprite(upper + '-' + d.theme.id, torsoX, torsoY, 1254 * scale, 858 * scale, pose)
    if (hurt) draw.sprite(upper + 'Flash', torsoX, torsoY, 1254 * scale, 858 * scale, { ...pose, opacity: flash })
    const eyeX = torsoX + (hero ? 14 : PORT.eye.dx)
    const eyeY = torsoY - 82
    if (!dead) {
      draw.glow(eyeX - Math.sin(angle) * -82, eyeY, 74, 28, hero ? tint : 0xff832e, 0.69 + Math.cos(this.time / 13) * 0.23)
      if (cracked) draw.glow(torsoX + PORT.turbine.dx, y - 70, 126, 118, 0xff851f, 0.28 + Math.cos(this.time / 7) * 0.12)
      if (!hero && d.exposed) {
        const cx = torsoX + d.target.dx, cy = FLOOR + d.target.dy + idle
        draw.glow(cx, cy, 111, 102, 0xffd75d, 0.66)
        draw.sprite('spark', cx, cy, 55, 55, { angle: this.time * 0.058, add: true })
      }
    }
    if (hero && (d.hot || d.action === 'overheat')) {
      draw.glow(torsoX - 72, torsoY - 76, 148, 181, 0xff5d20, 0.4 + Math.sin(this.time / 4) * 0.15)
      draw.glow(torsoX + 161, torsoY - 46, 118, 104, color(palette.heat), 0.8)
    }
  }

  private beam(draw: ScenePainter, x: number, y: number, end: number, ey: number, tint: number, power: number) {
    const r = Math.pow(power, 0.35)
    draw.streak(x, y, end, ey, 110 * r, tint, 0.17)
    draw.streak(x, y, end, ey, 57 * r, tint, 0.44)
    draw.streak(x, y, end, ey, 37 * r, tint)
    draw.streak(x, y, end, ey, 23 * r, 0xffffff)
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      const cx = x + t * (end - x), cy = y + t * (ey - y)
      draw.glow(cx, cy, 195, 190 * r, tint, 0.38)
      const k = Math.sin(t * 18 + this.time * 0.5) * 47 * r
      draw.streak(cx - 29, cy + k, cx + 29, cy + k + 5, 3, 0xffffff, 0.74)
    }
    for (const [mx, my] of [[x, y], [end, ey]]) {
      draw.glow(mx, my, 340, 310, tint, r)
      draw.sprite('spark', mx, my, 220 * r, 220 * r, { add: true, angle: this.time / 15 })
    }
  }

  private weapons(draw: ScenePainter, d: Duel) {
    draw.layer = 'action'
    const palette = d.theme.palette
    const warm = color(palette.heat)
    const cold = color(palette.accent)
    const muzzleX = d.rx + PORT.rival.dx, muzzleY = FLOOR + PORT.rival.dy
    let charging = 0
    const a = d.threat
    if (a) {
      const until = gunTime(a) - a.age
      const missile = hasMissile(a.kind)
      if (missile && a.age <= a.warning) {
        const m = missilePosition(a)
        if (a.age >= missileTime(a)) {
          draw.glow(m.x, m.y, 100, 100, 0xff6327, 0.88)
          for (let i = 1; i < 13; i++) {
            const tail = missilePosition({ ...a, age: a.age - i })
            draw.sprite('puff', tail.x, tail.y, 25 + i * 2, 25 + i * 2, { opacity: (13 - i) / 15, tint: i < 4 ? 0xffb03f : 0x61405b })
          }
          draw.sprite('missile', m.x, m.y, 73, 41, { angle: m.angle + Math.PI })
        } else draw.glow(a.source, FLOOR + PORT.pod.dy, 100, 100, 0xff3926, 0.86)
      }
      if (a.kind !== 'missile' && until > 0 && (!missile || until < 64)) {
        charging = 1 - until / (missile ? 64 : a.warning)
        draw.streak(-20, muzzleY, muzzleX, muzzleY, 6, 0xa9182d, 0.39 + 0.28 * charging)
        draw.streak(-20, muzzleY, muzzleX, muzzleY, 2, 0xffdd94, 0.84)
        draw.glow(muzzleX, muzzleY, 140, 140, 0xff2914, 0.81)
        draw.sprite('spark', muzzleX, muzzleY, 110 * charging, 110 * charging, { angle: this.time / 7, add: true })
      }
      if (a.kind === 'beam' && until <= 0 && until > -15) {
        this.beam(draw, muzzleX, muzzleY, -40, muzzleY, color(palette.rival), 1 + until / 15)
      }
    }
    for (const shot of d.shots) {
      const { x, y } = shotPosition(shot, d)
      const tail = shotPosition({ ...shot, age: shot.age - 2 }, d)
      const tint = shot.hostile ? 0xff662c : cold
      draw.glow(x, y, 122, 85, tint, 0.84)
      draw.streak(tail.x, tail.y, x, y, 16, tint, 0.36)
      draw.streak(tail.x, tail.y, x, y, 9, tint)
      draw.streak((x + tail.x) / 2, (y + tail.y) / 2, x, y, 5, 0xffffff)
    }
    if (d.lance > 0) this.beam(draw, d.px + PORT.player.dx, FLOOR + PORT.player.dy - d.elevation,
      d.rx + d.target.dx, FLOOR + d.target.dy, cold, d.lance / 27)
    draw.light('left', d.px + 95, FLOOR - d.elevation - 170, d.hot ? warm : cold, d.lance ? 1.4 : d.hot ? 0.55 : d.recoil / 7)
    draw.light('right', d.rx - 110, muzzleY, d.enemyHit ? warm : 0xff4534, d.enemyHit / 9 + d.enemyRecoil / 6 + charging)
  }

  paint(draw: ScenePainter, d: Duel, elapsed: number) {
    this.background(draw, d)
    this.mech(draw, d, 'rival')
    this.mech(draw, d, 'hero')
    this.weapons(draw, d)
    this.effects.render(draw)
    draw.submit(elapsed)
  }
}
