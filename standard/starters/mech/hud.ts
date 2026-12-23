import type { Action, TouchRegion } from '@pof-std/engine-input'
import { FLOOR, gunTime, hasMissile, missileTime, type Duel } from './duel.ts'
import type { Art } from './textures.ts'
import { variants } from './theme.ts'
import { bar, label, panel, poly } from './type.ts'
import { layoutFor, pads, paintCabinet, type Layout } from './cabinet.ts'
import { cutIn, verdict, verdictControls } from './verdict.ts'

const ink = '#08091b', white = '#fffcf2', grey = '#bdc6e0', gold = '#ffdc69'
const big = { stroke: 4, shadow: 3, slant: true }
type Ctx = CanvasRenderingContext2D
export interface InterfaceState {
  paused: boolean
  sound: boolean
  held: ReadonlyMap<Action, number>
  nextKit: string
  record: string
}
interface Popup {
  text: string
  age: number
  x: number
  y: number
  color: string
  scale: number
}

function key(g: Ctx, x: number, y: number, text: string, down: boolean, tone = white, w = 43) {
  y += down ? 4 : 0
  panel(g, x - w / 2 - 3, y - 22, w + 6, 48, ink)
  panel(g, x - w / 2, y - 20, w, 43, down ? tone : '#717d9b', 5)
  panel(g, x - w / 2 + 1, y - 20, w - 2, 38, down ? tone : '#e5e9f4', 4)
  bar(g, x - w / 2 + 5, y - 20, w - 10, 3, '#ffffff')
  label(g, text, x, y - 1, text.length > 1 ? 2 : 3, ink, { weight: text.length > 1 ? 1 : 2 })
}

function pilot(g: Ctx, art: Art, d: Duel, hero: boolean, delayed: number) {
  const x = hero ? 18 : 1146
  const p = d.theme.palette
  const fill = hero ? p.accent : p.rival
  const hp = hero ? d.hull : d.rival
  const max = hero ? d.theme.tuning.hull : d.theme.tuning.rivalHull
  const reaction = hero ? d.hit : d.enemyHit
  const align = hero ? 'left' : 'right'
  const other = hero ? 'right' : 'left'
  g.save()
  if (!hero) { g.translate(1280, 0); g.scale(-1, 1) }

  // A mirrored pair of steel rails. The white trailing strip shows recent damage.
  poly(g, ink, 95, 48, 575, 48, 551, 96, 95, 96)
  poly(g, '#8a8ca7', 97, 51, 570, 51, 550, 91, 97, 91)
  poly(g, '#2e344f', 97, 55, 568, 55, 550, 91, 97, 91)
  poly(g, ink, 98, 56, 561, 56, 545, 88, 98, 88)
  poly(g, '#27223d', 99, 59, 556, 59, 543, 85, 99, 85)
  g.save()
  g.clip()
  const pct = Math.max(0, hp / max)
  const w = 433 * pct
  bar(g, 123, 59, 433 * delayed / max, 26, '#fff3d4')
  bar(g, 123, 59, w, 26, fill)
  bar(g, 123, 59, w, 4, '#ffffff8a')
  bar(g, 123, 79, w, 6, '#090a374d')
  if (reaction > 4) bar(g, 123, 59, w, 26, '#fff6db80')
  for (let i = 1; i < 10; i++) {
    const bx = Math.round(124 + i * 43.1)
    poly(g, '#08091b82', bx, 59, bx + 3, 59, bx - 4, 85, bx - 7, 85)
  }
  g.restore()
  for (let i = 0; i < 3; i++) {
    const px = 555 + i * 10
    poly(g, ink, px, 92, px + 9, 92, px + 22, 65, px + 13, 65)
    poly(g, i === 0 ? fill : '#b0b4d2', px + 2, 90, px + 7, 90, px + 18, 68, px + 13, 68)
  }
  poly(g, ink, 133, 16, 200, 16, 190, 48, 123, 48)
  poly(g, fill, 136, 19, 195, 19, 187, 45, 128, 45)
  g.restore()
  label(g, hero ? 'P1' : 'CPU', hero ? 161 : 1119, 32, 2, ink, { slant: true, weight: 2 })
  label(g, hero ? d.theme.names.hero : d.theme.names.rival, hero ? 207 : 1073, 31, 4, white,
    { ...big, align, cap: 206, weight: 3 })
  label(g, hp + ' HP', hero ? 537 : 743, 34, 2, white, { align: other, stroke: 3, shadow: 2, weight: 1, cap: 108 })

  panel(g, x + 3, 18, 110, 108, ink, 12)
  g.drawImage(art.pilots, hero ? 0 : 272, 0, 272, 272, x + 9, 24, 98, 96)
  g.drawImage(art.frame, x, 14, 116, 116)
  if (reaction) {
    g.save()
    g.globalAlpha = Math.min(0.65, reaction / 20)
    panel(g, x + 11, 27, 94, 89, fill)
    g.restore()
  }
  poly(g, fill, x + 32, 120, x + 84, 120, x + 81, 125, x + 35, 125)
}

function timer(g: Ctx, d: Duel) {
  poly(g, ink, 535, 0, 745, 0, 696, 103, 584, 103)
  poly(g, '#9696b0', 540, 0, 740, 0, 694, 97, 586, 97)
  poly(g, '#363950', 544, 0, 736, 0, 692, 94, 588, 94)
  poly(g, ink, 551, 0, 729, 0, 687, 88, 593, 88)
  const urgent = d.timeLeft <= 10
  label(g, Math.ceil(d.timeLeft).toString().padStart(2, '0'), 640, 42, 7,
    urgent ? '#ff5060' : '#ffcf50', { cap: 103, sheen: urgent ? '#ffced4' : '#fff3ae', shadow: 4, weight: 5 })
  for (const dir of [-1, 1]) {
    bar(g, 638 + dir * 4, 71, 4, 12, grey)
    bar(g, 631 + dir * 21, 76, 18, 3, '#555d7c')
  }
}

function instruments(g: Ctx, art: Art, d: Duel, ui: InterfaceState, clock: number, layout: Layout) {
  const { palette: p, tuning: t, twist } = d.theme
  const isLocked = d.action === 'overheat'
  const accent = isLocked ? p.rival : d.hot ? gold : p.heat
  const hot = d.hot
  const pulse = Math.cos(clock / 5)
  const x = 640
  const y = 670
  const { held } = ui
  const keys = !layout.portrait && !layout.compact
  if (layout.portrait) {
    g.save()
    bar(g, 0, layout.consoleY, 1280, layout.dashboard, p.background)
    g.translate(640, layout.consoleY + layout.dashboard / 2)
    g.scale(2.54, layout.dashboard / 86)
    g.translate(-640, -670)
  }
  const depth = g.createLinearGradient(0, 618, 0, 720)
  depth.addColorStop(0, '#07091d88')
  depth.addColorStop(1, '#08091af2')
  if (!layout.portrait) bar(g, 0, 618, 1280, 102, depth)

  // Real button positions match the input regions in makeRegions.
  if (keys) {
    key(g, 51, y, 'A', held.has('menuLeft'), p.accent)
    key(g, 103, y, 'D', held.has('menuRight'), p.accent)
    label(g, 'MOVE', 143, y, 3, white, { align: 'left', weight: 1, stroke: 2 })
    key(g, 259, y, 'W', held.has('menuUp'), p.accent)
    label(g, 'JUMP', 296, y, 3, white, { align: 'left', weight: 1, stroke: 2 })
  }

  for (const bx of [395, x, 886]) {
    bar(g, bx, 641, 2, 59, '#4b4d6b')
    bar(g, bx + 2, 641, 2, 59, ink)
  }
  label(g, 'AMMO', 420, 652, 2, grey, { align: 'left' })
  label(g, d.ammo + '/' + t.magazine, 614, 651, 2, d.ammo ? white : p.rival, { align: 'right' })
  const cell = 197 / t.magazine
  for (let i = 0; i < t.magazine; i++) {
    const bw = Math.min(13, cell - 1)
    const bx = Math.round(418 + (i + 0.5) * cell - bw / 2)
    if (i >= d.ammo) g.globalAlpha = 0.23
    g.drawImage(art.round, bx, 668, bw, 30)
    g.globalAlpha = 1
  }
  const heat = Math.floor(d.heat)
  label(g, isLocked ? 'OVERHEAT' : 'HEAT', 665, 652, 2, isLocked ? p.rival : grey, { align: 'left' })
  label(g, heat + '%', 858, 651, 2, accent, { align: 'right' })
  const hx = 667, hy = 670, w = 190
  for (let i = 0; i < 20; i++) {
    const tx = Math.floor(hx + w * i / 20)
    const fill = i < heat / 5 ? (isLocked ? p.rival : i < twist.hotAt / 5 ? p.heat : gold) : '#363852'
    poly(g, fill, tx, hy, tx + 7, hy, tx + 3, hy + 24, tx - 4, hy + 24)
  }
  const threshold = Math.round(hx + w * twist.hotAt / 100)
  poly(g, gold, threshold - 5, hy - 7, threshold + 5, hy - 7, threshold, hy)
  bar(g, threshold - 4, hy + 27, hx + w - threshold, 2, p.heat)

  if (layout.portrait) g.restore()
  if (!keys) return
  key(g, 954, y, 'SPACE', held.has('press'), p.accent, 92)
  label(g, 'FIRE', 1014, y, 3, white, { align: 'left', stroke: 2, weight: 1 })
  if (hot) {
    g.globalAlpha = 0.72 + pulse * 0.23
    panel(g, 1093, 633, 178, 73, '#79501e')
    panel(g, 1096, 636, 172, 67, '#34212a')
    g.globalAlpha = 1
  }
  key(g, 1127, y, 'R', held.has('cancel') || hot, p.heat)
  if (hot) {
    label(g, d.theme.names.special, 1210, y - 10, 2, gold, { cap: 102 })
    label(g, d.lanceDamage + ' DMG', 1210, y + 11, 2, white, { cap: 102 })
  } else label(g, 'RELOAD', 1160, y, 3, white, { align: 'left', cap: 99, stroke: 2, weight: 1 })
  if (d.service) bar(g, 1104, 702, 150 * (1 - d.service / d.serviceMax), 4, isLocked ? p.rival : p.accent)
}

function target(g: Ctx, d: Duel) {
  const a = d.threat
  if (!a || !hasMissile(a.kind) || a.age > a.warning) return
  const x = Math.round(a.target), y = FLOOR + 4, w = d.theme.tuning.missileRadius
  const strength = a.age / a.warning
  g.save()
  const beam = g.createLinearGradient(0, y, 0, y - 305)
  beam.addColorStop(0, '#ff102b9a')
  beam.addColorStop(1, '#ff203400')
  bar(g, x - w, y - 305, 2 * w, 305, beam)
  g.strokeStyle = '#ff304b'
  g.fillStyle = '#ff20495c'
  g.lineWidth = 5
  g.beginPath()
  g.ellipse(x, y, w, 19, 0, 0, Math.PI * 2)
  g.fill()
  g.stroke()
  g.strokeStyle = '#ffe796'
  g.beginPath()
  g.ellipse(x, y, w - 4, 15, 0, -Math.PI * 0.5, (strength * 2 - 0.5) * Math.PI)
  g.stroke()
  if (a.age >= missileTime(a)) {
    for (const k of [-1, 1]) {
      bar(g, x + k * w - 2, y - 30, 4, 56, white)
      bar(g, x + k * w - 12, y, 24, 4, white)
    }
  }
  g.restore()
}

function plate(g: Ctx, text: string, y: number, tone: string, fill = ink, scale = 3) {
  const width = Math.min(490, Math.max(210, text.length * scale * 6.4 + 56))
  const x = Math.round(640 - width / 2)
  poly(g, fill, x, y - 21, 1280 - x, y - 21, 1266 - x, y + 21, x + 14, y + 21)
  for (let i = 0; i < 2; i++) {
    const a = x - 12 - i * 11
    poly(g, tone, a, y - 21, a + 7, y - 21, a + 21, y + 21, a + 14, y + 21)
    poly(g, tone, 1280 - a, y - 21, 1273 - a, y - 21, 1259 - a, y + 21, 1266 - a, y + 21)
  }
  label(g, text, 640, y, scale, tone, { slant: true, cap: width - 49, weight: 2 })
}

function guidance(g: Ctx, d: Duel, tick: number, l: Layout) {
  const { names, palette: p } = d.theme
  const a = d.threat
  if (!a && d.phase === 1) {
    const explain = !l.tip && d.clock > 60 && !d.stats.lances && d.ammo < d.theme.tuning.magazine
    const text = explain ? 'Reload at ' + d.theme.twist.hotAt + '% for ' + names.special : d.theme.goal.objective
    if (d.lance) label(g, names.special, 664, 162, 4, p.accent, { ...big, cap: 338, sheen: white })
    else label(g, text, 640, l.scores ? 88 : 139, l.scores ? 6 : 3, explain ? gold : white, { ...big, cap: l.scores ? 1050 : 558 })
    const x = d.px, y = FLOOR - d.elevation - 293 + Math.sin(tick / 10) * 4
    if (y > 150 && d.clock < 110 && !d.lance) {
      label(g, 'YOU', x, y - (l.portrait ? 21 : 13), l.portrait ? 4 : 2, p.accent, { stroke: 3, shadow: 2 })
      poly(g, ink, x - 16, y, x + 16, y, x, y + 17)
      poly(g, p.accent, x - 10, y + 3, x + 10, y + 3, x, y + 13)
    }
  } else if (d.phaseBreak) {
    plate(g, 'Phase 2', l.scores ? 82 : 146, p.rival, ink, 4)
    label(g, 'Armor broken', 640, l.scores ? 146 : 195, l.scores ? 5 : 3, white, { ...big, cap: 286 })
  } else if (a) {
    const until = gunTime(a) - a.age
    const missile = hasMissile(a.kind) && a.age <= a.warning
    if (missile || (until > 0 && a.kind !== 'missile')) {
      const dodge = missile ? a.age > missileTime(a) : until <= (a.kind === 'beam' ? 39 : 27)
      const safe = missile && d.clear
      const right = a.target < (129 + d.limit) / 2
      const act = !missile ? 'Jump!' : safe ? 'Clear' : right ? 'Move >' : '< Move'
      const warning = missile ? 'Missile lock' : a.kind === 'beam' ? 'Beam charging' : 'Gun charging'
      g.save()
      if (l.scores) {
        g.translate(640, 97)
        g.scale(1.86, 1.74)
        g.translate(-640, -157)
      }
      plate(g, dodge ? act : warning, 157, safe ? p.accent : dodge ? white : '#ffbfc0', dodge && !safe ? '#bd1237' : ink, dodge ? 4 : 3)
      const progress = missile ? a.age / a.warning : 1 - until / (a.kind === 'crossfire' ? 45 : a.warning)
      bar(g, 550, 183, 180, 7, ink)
      bar(g, 552, 185, 176 * progress, 3, dodge ? gold : p.rival)
      g.restore()
    } else if (d.exposed) {
      const x = d.rx + d.target.dx, y = FLOOR + d.target.dy
      const w = 28
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        bar(g, x + w * dx, y + w * dy, -12 * dx, -4 * dy, gold)
        bar(g, x + w * dx, y + w * dy, -4 * dx, -12 * dy, gold)
      }
      const factor = d.theme.tuning.coreMultiplier
      label(g, factor === 1 ? 'Core open' : 'Core open x' + factor,
        d.rx, 247, l.portrait ? 4 : 3, gold, { ...big, cap: 306 })
      bar(g, d.rx - 62, 268, 124, 6, ink)
      bar(g, d.rx - 60, 270, 120 * d.exposed / d.exposedMax, 2, gold)
      if (!a.hit && d.exposed > d.exposedMax - 38) {
        label(g, 'Dodged', 640, l.scores ? 88 : 144, l.scores ? 5 : 3, p.accent, big)
      }
    } else if (!l.tip && !d.stats.lances && d.stats.overheats && d.clock < 1100 && a.age > a.warning + 40) {
      label(g, 'Press R at ' + d.theme.twist.hotAt + '% heat', 640, 138, 3, gold, big)
    }
  }
  const y = 590
  if ((d.service || d.hot) && !l.tip) {
    const text = d.hot ? 'R  ' + names.special : d.action === 'lance' ? names.special : d.action === 'overheat' ? 'Overheat' : 'Reloading'
    const tone = d.action === 'overheat' ? '#ff7574' : d.action === 'reload' ? p.accent : gold
    label(g, text, d.px, y, 2, tone, { stroke: 3, shadow: 2, cap: 225 })
    if (d.service) {
      bar(g, d.px - 81, y + 11, 162, 7, ink)
      bar(g, d.px - 79, y + 13, 158 * (1 - d.service / d.serviceMax), 3, tone)
    }
  }
}

function pauseMenu(g: Ctx, d: Duel, ui: InterfaceState) {
  const { names, palette: p, goal } = d.theme
  const tone = p.accent
  panel(g, 308, 129, 664, 452, ink, 29)
  panel(g, 313, 134, 654, 442, '#596181', 26)
  panel(g, 316, 137, 648, 436, '#101327', 24)
  label(g, names.game, 640, 176, 3, grey, { slant: true, cap: 520 })
  label(g, 'Paused', 640, 245, 9, tone, { ...big, cap: 575, weight: 6 })
  label(g, goal.objective, 640, 320, 3, white, { cap: 585 })
  label(g, 'Reload at ' + d.theme.twist.hotAt + '% for ' + names.special, 640, 369, 2, gold, { cap: 580 })
  label(g, 'Move from missiles. Jump over fire.', 640, 405, 2, white, { cap: 580 })
  panel(g, 435, 447, 410, 59, tone, 10)
  label(g, 'P   Resume', 640, 477, 3, ink, { slant: true, weight: 2 })
  label(g, 'M   Sound ' + (ui.sound ? 'on' : 'off'), 640, 540, 2, white)
}

export class Hud {
  private text: Popup[] = []
  private delayed: number[] = [0, 0]
  private art: Art
  private g: Ctx
  private arena: HTMLCanvasElement
  private motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  private touch = matchMedia('(pointer: coarse)').matches
  layout: Layout
  tick = 0

  constructor(canvas: HTMLCanvasElement, art: Art, arena: HTMLCanvasElement) {
    this.art = art
    this.g = canvas.getContext('2d')!
    this.arena = arena
    this.layout = this.resize()
  }

  resize() {
    const canvas = this.g.canvas
    const l = this.layout = layoutFor(canvas.clientWidth, canvas.clientHeight)
    canvas.height = l.h
    this.arena.style.height = (720 * l.scaleY / l.h * 100) + '%'
    this.arena.style.top = (l.top / l.h * 100) + '%'
    this.g.imageSmoothingEnabled = false
    return l
  }

  update(d: Duel) {
    this.tick++
    const { tuning: t, palette: p } = d.theme
    this.delayed[0] = Math.max(d.hull, this.delayed[0] - (d.hit ? 0 : t.hull / 167))
    this.delayed[1] = Math.max(d.rival, this.delayed[1] - (d.enemyHit ? 0 : t.rivalHull / 330))
    for (let i = this.text.length - 1; i >= 0; i--) {
      if (++this.text[i].age >= 34) this.text.splice(i, 1)
    }
    for (const e of d.events) {
      const pop = (text: string, x: number, y: number, color: string, scale: number) =>
        this.text.push({ text, x, y, color, scale, age: 0 })
      if (e.cue === 'strike') {
        const x = d.rx - 158
        // A round and a hot reload can arrive on the same frame.
        const previous = this.text.find(t => t.x === x && t.text.startsWith('-') && t.age < 15)
        const damage = e.amount + (previous ? -Number(previous.text) : 0)
        if (previous) this.text.splice(this.text.indexOf(previous), 1)
        pop('-' + damage, x, FLOOR - 213, e.critical ? gold : white, damage >= 25 ? 4 : 3)
      }
      if (e.cue === 'hurt') pop('-' + e.amount, d.px + 107, e.y - 78, '#ff8b86', 4)
      if (e.cue === 'repair') pop('+' + e.amount + ' HP', e.x, Math.max(211, e.y - 179), p.repair, 3)
    }
  }

  paint(d: Duel, ui: InterfaceState) {
    const g = this.g
    const l = this.layout
    g.clearRect(0, 0, 1280, l.h)
    g.save()
    g.translate(0, l.top)
    g.scale(1, l.scaleY)
    const shadow = g.createLinearGradient(0, 0, 0, 140)
    shadow.addColorStop(0, '#090618c9')
    shadow.addColorStop(1, '#09061800')
    g.fillStyle = shadow
    g.fillRect(0, 0, 1280, 140)
    if (!l.scores) {
      pilot(g, this.art, d, true, this.delayed[0])
      pilot(g, this.art, d, false, this.delayed[1])
      timer(g, d)
    }
    if (!d.ended) {
      cutIn(g, this.art, d, this.motion)
      target(g, d)
      guidance(g, d, this.tick, l)
      // The sandboxed player cannot take keyboard focus on its own. Clicking
      // a live control still works immediately, even while this hint is shown.
      if (d.mode === 'ready' && !ui.paused && !this.touch && !document.hasFocus()) {
        label(g, 'Click or press Tab to use keys', 640, 578, 2, white, { stroke: 3, shadow: 2, weight: 1 })
      }
    }
    for (const p of this.text) {
      g.globalAlpha = Math.min(1, (34 - p.age) / 17)
      label(g, p.text, p.x - p.age * 0.68, p.y - p.age * 2.24, p.scale, p.color, { ...big, stroke: 3 })
    }
    if (!l.portrait && !d.resultVisible) instruments(g, this.art, d, ui, this.tick, l)
    g.restore()
    if (l.portrait && !d.resultVisible) instruments(g, this.art, d, ui, this.tick, l)
    paintCabinet(g, l, d, ui, this.art)
    if (d.resultVisible) verdict(g, this.art, l, d, ui.nextKit, this.motion, ui.record)
    if (ui.paused) {
      g.save()
      bar(g, 0, 0, 1280, l.h, '#05031688')
      g.translate(640, l.h / 2)
      g.scale(l.overlayScale, l.overlayScale)
      g.translate(-640, -360)
      pauseMenu(g, d, ui)
      g.restore()
    }
  }
}

export function makeRegions(d: Duel, ui: InterfaceState, l: Layout): TouchRegion[] {
  const rect = (action: Action, x: number, y: number, w: number, h: number): TouchRegion =>
    ({ action, x: x / 1280, y: y / l.h, w: w / 1280, h: h / l.h })
  if (d.ended) {
    const c = verdictControls(l)
    const kit = rect('menuRight', c.x - c.w / 2, c.kitY - 5, c.w, c.kitH + 10)
    return [...(variants.length > 1 ? [kit] : []), rect('confirm', 0, 0, 1280, l.h)]
  }
  if (ui.paused) return [
    rect('menuDown', 640 - 260 * l.overlayScale, l.h / 2 + 152 * l.overlayScale, 520 * l.overlayScale, 75 * l.overlayScale),
    rect('pause', 0, 0, 1280, l.h),
  ]
  const board = [
    rect('pause', 533, l.title, 214, l.scores || 106),
    rect('menuDown', 917, 0, 170, l.title),
    rect('pause', 1087, 0, 193, l.title),
    rect('press', 768, l.top + 111, 512, l.consoleY - l.top - 111),
  ]
  if (l.portrait || l.compact) return [
    ...pads(l).map(p => rect(p.action, p.x, p.y, p.w, p.h)),
    ...board,
  ]
  const y = l.top + 613
  return [
    rect('menuLeft', 0, y, 78, 107), rect('menuRight', 78, y, 145, 107),
    rect('menuUp', 223, y, 168, 107),
    rect('cancel', 1090, y, 190, 107),
    rect('press', 886, y, 204, 107),
    ...board,
  ]
}
