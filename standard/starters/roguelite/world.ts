import { fireWall, patternFor } from './foes.ts'
import { clamp, color, distance, hero, palette, tau, type Foe, type Point, type Shot } from './rules.ts'
import { project, view } from './layout.ts'
import type { Run } from './run.ts'
import type { Stage } from './scene.ts'
import type { Effects } from './effects.ts'

const fire = color(palette.fire), gold = color(palette.accent)
const red = color(palette.danger), ink = color(palette.ink)
const foxTint = color(palette.heroTint)
const white = 0xfffcf1

function atmosphere(s: Stage, g: Run, t: number) {
  const bg = g.location.art
  const { width, height, tall } = view
  const snow = bg === 'snow'
  const garden = bg === 'bamboo'
  const maple = bg === 'maple'
  s.draw('ground', tall ? bg + '-tall' : bg, width / 2, height / 2, width + 18, height + 10, color(palette.arenaTint))
  if (g.raging) s.draw('ground', 'bar', width / 2, height / 2, width + 30, height + 30, red, 0.085, 0, true)
  // Soft pools of lantern light and falling leaves. Offsets are deterministic.
  const lanternX = tall ? width * 0.27 : garden ? 375 : maple ? 452 : snow ? 490 : 315
  for (const x of [lanternX, width - lanternX]) {
    const a = 0.23 + Math.sin(t * 3 + x) * 0.035 + Math.cos(t * 8 + x) * 0.023
    s.draw('ground', 'glow', x, 114, 223, 201, 0xff9a32, a, 0, true)
  }
  for (let i = 1; i <= (s.reduced ? 11 : snow ? 63 : 37); i++) {
    const drift = t * (s.reduced ? 0.2 : 1)
    const phase = i * 19.2 + drift
    const leaf = maple && i % 4 === 1
    const size = leaf ? 11 + i % 9 : 2 + i * 3 % 5
    const x = (i * 371.38 + Math.sin(phase * 0.7) * 37 + drift * 11) % width
    const y = ((i * 85.65 + drift * (20 + i % 15)) % (height + 60)) - 25
    const cy = leaf || snow ? y : height - y
    const alpha = leaf ? 0.75 : 0.4 + Math.sin(phase * 2.4) * 0.3
    const tint = snow ? 0xe9faff : leaf ? i % 3 ? 0xff4924 : 0xff9517 : garden ? 0xf6ff7c : 0xffbd51
    s.draw('sky', leaf ? 'leaf' : 'dot', x, cy, size, size * (leaf ? Math.sin(phase * 2) : 1),
      tint, alpha, phase, !leaf)
    if (!leaf && !snow) s.draw('sky', 'glow', x, cy, size * 5, 0, tint, alpha * 0.6, 0, true)
  }
}

function warning(s: Stage, e: Foe, raging: boolean) {
  const progress = 1 - clamp(e.time / e.duration)
  const tint = progress > 0.84 ? 0xff8049 : red
  const r = e.radius
  const { x, y } = project(e.target)
  const startPos = project(e)
  if (e.attack === 'wall') {
    const dir = e.aim + view.turn
    for (const lane of fireWall) {
      const orb = project({ x: lane, y: e.target.y })
      const d = 30 + progress * 24
      s.draw('floor', 'glow', orb.x, orb.y, 94, 0, red, 0.64, 0, true)
      s.draw('magic', 'ring', orb.x, orb.y, 45 - 15 * progress, 0, tint, 0.9)
      s.draw('magic', 'dot', orb.x, orb.y, 22 * progress, 0, 0xffcd6c)
      s.draw('floor', 'arrow', orb.x + Math.cos(dir) * d, orb.y + Math.sin(dir) * d, 17, 26, 0xffb873, 0.8, dir)
    }
  } else if (e.attack === 'rush') {
    const a = e.aim + view.turn, len = distance(e, e.target)
    const cx = (x + startPos.x) / 2, cy = (y + startPos.y) / 2
    s.draw('floor', 'bar', cx, cy, len, r * 2, red, 0.24, a)
    s.draw('floor', 'bar', startPos.x + Math.cos(a) * len * progress / 2, startPos.y + Math.sin(a) * len * progress / 2,
      len * progress, r * 2, tint, 0.27, a)
    for (const side of [-1, 1]) {
      s.draw('floor', 'bar', cx - side * Math.sin(a) * r, cy + side * Math.cos(a) * r, len, 3, tint, 1, a)
    }
    for (let i = 0; i < 3; i++) {
      const along = Math.max(0, len - 12 - i * 23)
      s.draw('floor', 'arrow', startPos.x + Math.cos(a) * along, startPos.y + Math.sin(a) * along,
        18, 30, 0xffc099, 0.88 - i * 0.16, a)
    }
  } else if (e.attack === 'slam') {
    s.draw('floor', 'dot', x, y, r * 2, 0, red, 0.23)
    s.draw('floor', 'dot', x, y, r * progress * 2, 0, red, 0.39)
    s.draw('floor', 'ring', x, y, r * 2.04, 0, tint, 1)
    s.draw('floor', 'seal', x, y, r * 2.04, 0, 0xffc488, 0.95, progress)
  } else {
    const { count, gap, start } = patternFor(e, raging)
    for (let i = 0; i < count; i++) {
      const dir = start + i * gap + view.turn
      const d = e.size * 0.45 + 19 + 10 * progress
      const cx = startPos.x + Math.cos(dir) * d, cy = startPos.y + Math.sin(dir) * d
      s.draw('floor', 'streak', cx, cy, 104, 7, tint, 0.92, dir)
      s.draw('magic', 'glow', cx, cy, 49, 0, red, 0.84, 0, true)
      s.draw('magic', 'dot', cx, cy, 6 + 8 * progress, 0, 0xffaa55)
    }
  }
  s.draw('floor', 'glow', startPos.x, startPos.y, e.size * 2.4, 0, red, 0.26 + 0.55 * progress, 0, true)
}

function foe(s: Stage, g: Run, e: Foe, t: number) {
  const boss = e.kind === 'shogun'
  const { x, y } = project(e)
  const target = project(e.target)
  const size = e.size
  const face = view.tall ? (g.p.y < e.y ? 1 : -1) : e.face
  const warn = e.state === 'warn'
  const leap = warn && e.attack === 'slam' ? clamp(1 - e.time / 0.42) : 0
  const progress = e.state === 'arrive' ? clamp(1 - e.time / e.duration) : 1
  const step = Math.abs(Math.sin(t * 10 + e.id * 3))
  const breath = Math.sin(t * 3.8 + e.id * 12)
  const rise = leap * leap
  const cx = x + (target.x - x) * rise
  const cy = y + (target.y - y) * rise
  const bob = s.reduced ? 0 : e.kind === 'lantern' ? 8 * breath - 8 : e.striding && g.started ? -step * 7 : 0
  const squash = (warn ? 0 : e.flash * 0.42) + 1 + breath * 0.019
  const h = size * squash * (1 - 0.72 * (1 - progress) ** 2)
  const sy = cy + bob - size * 0.085 - Math.sin(Math.PI * leap) * (boss ? 81 : 62)
  const pose = warn ? e.kind + '-up' : e.kind
  const lift = warn ? (e.kind === 'brute' ? 1.28 : 1.11) : 1
  const rotate = (warn ? -0.04 : e.state === 'rush' ? 0.28 : 0) * face
  const w = -face * h / squash ** 1.5 * (warn && e.kind === 'brute' ? 0.92 : 1)
  const top = sy - (lift - 1) * h / 2
  const alpha = progress * (distance(g.p, e) < e.size * 0.55 ? 0.72 : 1)
  s.draw('floor', 'shade', cx, cy + size * 0.37, size * 1.2, size * 0.37, 0x020515, 0.82 * progress)
  if (warn) warning(s, e, g.raging)
  if (boss && g.raging) {
    s.draw('floor', 'glow', x, y, 470, 0, red, 0.6, 0, true)
    s.draw('floor', 'seal', x, y + 50, 278, 121, red, 0.88, 0, true)
  }
  s.draw('cast', pose, cx, top, w, h * lift, e.freeze ? 0x8dd3ff : 0xffffff, alpha, rotate, false, -cy)
  if (e.flash > 0 || warn) {
    const a = e.flash > 0 ? e.flash * (boss ? 2.85 : 4.65) : 0.11 + 0.07 * Math.cos(t * 25)
    s.draw('cast', pose + '-flash', cx, top, w, h * lift, e.flash ? white : red, a, rotate, true, -cy - 0.01)
  }
  if (!boss && e.hp < e.max) {
    const bar = size * 0.63
    const barY = top - h * lift * 0.56 - 4
    s.draw('magic', 'bar', cx, barY, bar + 4, 9, ink)
    s.draw('magic', 'bar', cx - bar * (1 - e.hp / e.max) / 2, barY, bar * e.hp / e.max, 5, red)
  }
}

function player(s: Stage, g: Run, t: number) {
  const p = g.p
  const { x, y } = project(p)
  const { dash } = p
  const face = view.tall ? p.portraitFace : p.face
  const dir = p.dashDir + view.turn
  const stride = t * 5.2
  const bob = s.reduced ? 0 : p.moving ? Math.abs(Math.sin(stride * Math.PI)) * 7 : Math.sin(t * 4) * 1.8
  const size = hero.size
  const swing = p.fire > g.kit.interval - 0.115
  const run = Math.sin(stride * Math.PI) > 0 ? 'stride' : 'bound'
  const pose = hero.sprite !== 'fox' ? hero.sprite
    : dash ? 'dash' : swing && !p.moving ? 'cut'
    : p.moving && bob > 2 ? run : 'fox'
  const rotate = face * (dash ? 0.05 : p.moving ? 0.07 : 0)
  const h = size * (pose === 'dash' ? 0.78 : 1 + Math.sin(t * 4) * 0.018)
  const cy = y + size * 0.37 - bob - h / 2
  const w = size * face * (pose === 'cut' ? 1.16 : dash ? 1.1 : 0.97)
  const tint = p.hurt ? 0xff7b74 : foxTint
  s.draw('floor', 'shade', x, y + 32, 127, 40, 0x020519, 0.8)
  s.draw('floor', 'glow', x, y + 12, 208, 155, fire, dash ? 0.77 : 0.28, 0, true)
  s.draw('floor', 'seal', x, y + 32, 114, 45, fire, p.cooldown ? 0.35 : 0.93, 0, true)
  if (dash) {
    for (let i = 3; i > 0; i--) {
      const d = i * 28
      s.draw('cast', pose + '-flash', x - d * Math.cos(dir), cy - d * Math.sin(dir),
        w, h, fire, 0.42 - 0.09 * i, rotate, true, -1530)
    }
    s.draw('magic', 'arc', x, y, 192, 154, fire, 1, dir, true)
  }
  s.draw('cast', pose, x, cy, w, h, tint, p.inv > 0.3 && !dash ? 0.79 + Math.sin(t * 37) * 0.21 : 1,
    rotate, false, -1540)
  if (p.hurt > 0.12) s.draw('cast', pose + '-flash', x, cy, w, h, white, 0.35, rotate, true, -1541)
  for (let i = 0; i < 3; i++) {
    const a = t * 1.65 + i * tau / 3
    const fx = x + Math.cos(a) * size * 0.69, fy = y + Math.sin(a) * 39 - 6 + Math.cos(a * 3) * 4
    const z = Math.sin(a) > 0 ? -1542 : -1528
    s.draw('cast', 'glow', fx, fy, 49, 0, fire, 0.67, 0, true, z)
    s.draw('cast', 'ember', fx, fy, 24, 16, fire, 1, 1.18, true, z - 0.1)
    s.draw('cast', 'dot', fx + 2, fy + 5, 7, 0, white, 1, 0, false, z - 0.2)
  }
  if (g.kit.companion) {
    const pet = project(g.cub)
    s.draw('cast', 'cub', pet.x, pet.y + bob, 42, 0, 0xffffff, 1, -0.23, false, -1529)
  }
  if (g.kit.ward && !p.ward) s.draw('magic', 'ring', x, cy, 129, 0, 0x8acaff, 0.7, 0, true)
  if (g.slow > 0) s.draw('magic', 'seal', x, y, 179, 0, gold, clamp(g.slow * 9), t * 5, true)
}

function shot(s: Stage, b: Shot) {
  const { x, y } = project(b)
  const dir = b.dir + view.turn
  const bad = b.kind === 'enemy'
  const tint = bad ? red : b.kind === 'fire' ? fire : gold
  const size = bad ? 24 : b.kind === 'return' ? 29 : 19
  const trail = bad ? 32 : 54
  const dx = Math.cos(dir), dy = Math.sin(dir)
  s.draw('magic', 'glow', x, y, size * 3.7, 0, tint, 0.68, 0, true)
  s.draw('magic', 'streak', x - dx * trail * 0.45, y - dy * trail * 0.45, trail, size * 0.65, tint, 0.82, dir)
  if (bad) s.draw('magic', 'dot', x, y, size, 0, 0x9b1936)
  s.draw('magic', 'ember', x - dx * 5, y - dy * 5, size * 1.7, size, tint, 1, dir)
  s.draw('magic', 'dot', x + dx, y + dy, size * 0.6, 0, bad ? 0xffdb74 : white)
  if (!bad) s.draw('magic', 'sparkle', x, y, 32, 0, white, 1, dir, true)
}

export function paintWorld(s: Stage, g: Run, effects: Effects, t: number, elapsed: number, marker?: Point) {
  atmosphere(s, g, t)
  if (marker && g.started && g.mode === 'fight') {
    const opacity = clamp((distance(marker, project(g.p)) - 58) / 84)
    const size = s.reduced ? 48 : 46 + 5 * Math.sin(t * 9)
    s.draw('floor', 'seal', marker.x, marker.y, size, size * 0.6, fire, opacity, 0, true)
    s.draw('floor', 'dot', marker.x, marker.y, 7, 0, fire, opacity)
  }
  for (const drop of g.drops) {
    const { x, y } = project(drop)
    s.draw('floor', 'glow', x, y, 94, 0, color(palette.heal), 0.65, 0, true)
    s.draw('floor', 'heart', x, y + Math.sin(t * 6) * 5, 30)
  }
  for (const e of g.foes) foe(s, g, e, t)
  player(s, g, t)
  for (const b of g.shots) shot(s, b)
  effects.paint(s, elapsed)
  if (g.mode === 'win' && g.age < 1.6) {
    const { x, y } = project(g.spirit)
    const rise = clamp((g.age - 0.2) / 0.88)
    const cx = x + (view.width / 2 - x) * rise
    const cy = y + (view.height / 2 - 60 - y) * rise - Math.sin(Math.PI * rise) * 90
    const a = clamp((g.age - 0.16) * 4) * clamp((1.6 - g.age) * 5)
    s.draw('sky', 'glow', cx, cy, 460, 0, gold, a, 0, true)
    s.draw('sky', 'seal', cx, cy, 214, 0, gold, a, t, true)
    s.draw('sky', 'cub', cx, cy, 135 * (0.45 + 0.55 * a), 0, white, a, 0.28 * (1 - rise))
  }
  s.paint(elapsed)
}
