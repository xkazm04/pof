import type { Action } from '@pof-std/engine-input'
import type { Duel } from './duel.ts'
import type { InterfaceState } from './hud.ts'
import type { Art } from './textures.ts'
import { bar, label, panel, poly } from './type.ts'

type Ctx = CanvasRenderingContext2D
const ink = '#08091b', white = '#fffdf5', grey = '#c9d4f1'

// Both drawing and engine-input use these same logical rectangles. The arena retains its
// side-on coordinates while the cabinet expands vertically on phones and square displays.
export function layoutFor(width: number, height: number) {
  const ratio = height / width
  // Use 4:3 displays' extra height for the title and audio controls. This keeps
  // the suits close to their original proportions without shrinking the arena.
  const portrait = ratio > 0.79
  const h = portrait ? Math.max(1100, Math.round(1280 * ratio)) : ratio > 0.64 ? 908 : 720
  const compact = !portrait && (width < 940 || matchMedia('(pointer:coarse)').matches)
  const title = h === 908 || h >= 1790 ? 188 : 0
  const scores = h >= 1440 ? 204 : 0
  const top = title + scores
  const scaleY = portrait ? Math.min(1.19, Math.max(1, h / 2030)) : 1
  const consoleY = Math.round(top + scaleY * 617)
  const dashboard = portrait ? h >= 1550 ? 214 : 158 : 0
  const tip = h >= 1930 ? 163 : 0
  const controlsY = consoleY + dashboard + tip
  const buttonH = (h - controlsY) / 2
  const overlayScale = portrait ? 1.72 : compact ? 1.17 : 1
  return { h, portrait, compact, title, scores, top, scaleY, consoleY, dashboard, tip, controlsY, buttonH, overlayScale }
}
export type Layout = ReturnType<typeof layoutFor>

interface Pad { action: Action, label: string, key: string, x: number, y: number, w: number, h: number }
export function pads(l: Layout): Pad[] {
  const y = l.controlsY, h = l.buttonH
  if (l.portrait) return [
    { action: 'menuUp', label: 'Jump', key: 'W', x: 0, y, w: 640, h },
    { action: 'cancel', label: 'Reload', key: 'R', x: 640, y, w: 640, h },
    { action: 'menuLeft', label: '<', key: 'A', x: 0, y: y + h, w: 320, h },
    { action: 'menuRight', label: '>', key: 'D', x: 320, y: y + h, w: 320, h },
    { action: 'press', label: 'Fire', key: 'Space', x: 640, y: y + h, w: 640, h },
  ]
  if (!l.compact) return []
  return [
    { action: 'menuLeft', label: '<', key: 'A', x: 0, y: y - 6, w: 127, h: 109 },
    { action: 'menuRight', label: '>', key: 'D', x: 127, y: y - 6, w: 127, h: 109 },
    { action: 'menuUp', label: 'Jump', key: 'W', x: 254, y: y - 6, w: 158, h: 109 },
    { action: 'cancel', label: 'Reload', key: 'R', x: 868, y: y - 6, w: 204, h: 109 },
    { action: 'press', label: 'Fire', key: 'Space', x: 1072, y: y - 6, w: 208, h: 109 },
  ]
}

function icon(g: Ctx, x: number, y: number, action: Action, color: string) {
  if (action === 'menuUp') {
    for (let i = 0; i < 2; i++) {
      const top = y - 53 + i * 48
      poly(g, color, x - 68, top + 39, x, top, x + 68, top + 39, x + 68, top + 68, x, top + 29, x - 68, top + 68)
    }
  } else if (action === 'cancel') {
    g.save()
    g.lineWidth = 19
    g.strokeStyle = color
    g.beginPath()
    g.arc(x, y, 52, 0.4, Math.PI * 1.84)
    g.stroke()
    g.restore()
    poly(g, color, x + 68, y - 57, x + 70, y - 3, x + 15, y - 9)
  } else {
    for (const n of [-1, 1]) {
      bar(g, x - 8, y + n * 79, 16, -n * 48, color)
      bar(g, x + n * 79, y - 8, -n * 48, 16, color)
      for (const m of [-1, 1]) {
        bar(g, x + m * 60, y + n * 60, -m * 31, -n * 15, color)
        bar(g, x + m * 60, y + n * 60, -m * 15, -n * 31, color)
      }
    }
    bar(g, x - 10, y - 10, 20, 20, color)
  }
}

function pad(g: Ctx, p: Pad, d: Duel, ui: InterfaceState, touch: boolean) {
  const { action, key, w, h } = p
  const accent = d.theme.palette.accent
  const hot = action === 'cancel' && d.hot
  const disabled = (action === 'press' || action === 'cancel') && d.service > 0
  const down = ui.held.has(action) && !disabled
  const fire = action === 'press'
  const color = hot ? d.theme.palette.heat : fire || down ? accent : white
  const size = touch ? 8 : 3
  const inset = touch ? 18 : 6
  const drop = down ? 0 : touch ? 14 : 6
  const x = p.x + inset, y = p.y + inset, pw = w - inset * 2, ph = h - inset * 2
  const cut = touch ? 26 : 10
  panel(g, x - 5, y - 5, pw + 10, ph + 10, ink, cut)
  panel(g, x, y, pw, ph, down || hot || fire ? color : '#6e7796', cut)
  panel(g, x + 3, y + 3, pw - 6, ph - 6 - drop, hot || fire ? color : down ? '#135568' : '#303752', cut)
  panel(g, x + 4, y + 4, pw - 8, ph - 8 - drop, down ? '#00000035' : '#00000000', cut)
  bar(g, x + cut, y + 4, pw - cut * 2, touch ? 6 : 3, '#ffffff57')
  const cx = x + pw / 2, cy = y + (ph - drop) / 2
  const text = hot ? d.theme.names.special : p.label
  const textColor = hot || fire ? ink : color
  const withKey = touch ? ph > 178 : true
  const dir = action === 'menuLeft' || action === 'menuRight'
  const withIcon = !dir && touch && ph > 336
  const shift = withIcon ? -54 : withKey ? (touch ? 26 : 14) : 0
  if (withIcon) icon(g, cx, cy - 83, action, textColor)
  if (dir) {
    const k = action === 'menuLeft' ? -1 : 1
    const a = touch ? 52 : 20
    const center = cy - shift
    poly(g, textColor, cx - k * a * 0.8, center - a, cx + k * a, center, cx - k * a * 0.8, center + a)
  } else label(g, text, cx, cy - shift, fire ? size + 1 : size, textColor, { weight: Math.ceil(size * 0.7), cap: pw - 24, slant: true })
  if (withKey) label(g, key, cx, cy + (withIcon ? 125 : touch ? 64 : 21), touch ? 4 : 2, hot || fire ? ink : grey)
  if (disabled) {
    panel(g, x, y, pw, ph, '#04051c59', cut)
    bar(g, x + cut, y + ph - drop - 15, (pw - 2 * cut) * (1 - d.service / d.serviceMax), 7, color)
  }
}

function title(g: Ctx, d: Duel, ui: InterfaceState) {
  const p = d.theme.palette
  for (let i = 0; i < 3; i++) {
    const x = 26 + 42 * i
    poly(g, p.accent, x + 34, 52, x + 69, 52, x + 35, 136, x, 136)
  }
  label(g, d.theme.names.game, 213, 94, 12, '#a7badb', {
    sheen: white, slant: true, weight: 9, align: 'left', cap: 686, shadow: 10,
  })
  for (const x of [1007, 1172]) {
    panel(g, x - 64, 30, 128, 128, '#576382', 12)
    panel(g, x - 60, 34, 120, 120, '#262c49', 11)
  }
  bar(g, 975, 77, 26, 34, white)
  poly(g, white, 994, 77, 1019, 59, 1019, 129, 994, 111)
  if (ui.sound) {
    g.strokeStyle = white
    g.lineWidth = 6
    g.beginPath()
    g.arc(1002, 94, 38, -0.78, 0.78)
    g.stroke()
  } else poly(g, p.rival, 971, 120, 1034, 55, 1045, 65, 982, 130)
  bar(g, 1146, 62, 18, 64, white)
  bar(g, 1182, 62, 18, 64, white)
  bar(g, 0, 181, 1280, 6, '#4d536e')
}

function scores(g: Ctx, art: Art, d: Duel, y: number) {
  const p = d.theme.palette
  for (const left of [true, false]) {
    const x = left ? 14 : 1092
    const hp = left ? d.hull : d.rival
    const fraction = hp / (left ? d.theme.tuning.hull : d.theme.tuning.rivalHull)
    const color = left ? p.accent : p.rival
    const edge = left ? 191 : 1089
    const align = left ? 'left' : 'right'
    g.drawImage(art.pilots, left ? 0 : 272, 0, 272, 272, x + 14, y + 30, 146, 146)
    g.drawImage(art.frame, x, y + 16, 174, 174)
    label(g, left ? d.theme.names.hero : d.theme.names.rival, edge, y + 53, 6, white, { align, cap: 333, slant: true })
    bar(g, left ? 190 : 766, y + 89, 324, 37, '#313753')
    bar(g, edge, y + 89, (left ? 324 : -324) * fraction, 37, color)
    bar(g, edge, y + 89, (left ? 324 : -324) * fraction, 6, '#ffffff6a')
    label(g, hp + ' HP', edge, y + 160, 4, color, { align, cap: 316 })
  }
  panel(g, 542, y + 26, 196, 152, '#56587c', 24)
  panel(g, 548, y + 32, 184, 140, ink, 20)
  label(g, Math.ceil(d.timeLeft).toString().padStart(2, '0'), 640, y + 95, 11, d.timeLeft <= 10 ? p.rival : '#ffe078', { cap: 158 })
  for (const x of [626, 646]) bar(g, x, y + 144, 9, 19, grey)
  bar(g, 0, y + 198, 1280, 6, '#50587d')
}

function hint(g: Ctx, d: Duel, y: number) {
  const { palette: p, twist, names } = d.theme
  let line = 'Reload at ' + twist.hotAt + '% for ' + names.special
  let color = white
  if (d.hot) { line = names.special + ' ready   ' + d.lanceDamage + ' DMG'; color = p.heat }
  else if (d.action === 'lance') { line = names.special + ' fired'; color = p.accent }
  else if (d.action === 'overheat') { line = 'Overheated! Cooling down'; color = p.rival }
  else if (d.exposed) { line = 'Core open! Fire now'; color = p.heat }
  else if (d.mode === 'duel' && d.stats.lances > 0 && twist.damagePerRound > 0) line = 'Spare rounds boost ' + names.special
  label(g, line, 640, y + 81, 5, color, { cap: 1152 })
}

export function paintCabinet(g: Ctx, l: Layout, d: Duel, ui: InterfaceState, art: Art) {
  if (l.title || l.scores) {
    bar(g, 0, 0, 1280, l.top, d.theme.palette.background)
    if (l.title) title(g, d, ui)
    if (l.scores) scores(g, art, d, l.title)
  }
  if (d.resultVisible) return
  if (l.portrait) {
    const y = l.consoleY + l.dashboard
    bar(g, 0, y, 1280, l.h - y, d.theme.palette.background)
    if (l.tip) hint(g, d, y)
    for (let i = 0; i < 2; i++) {
      const row = l.controlsY + l.buttonH * i
      bar(g, 0, row, 1280, l.buttonH, '#161b33')
      bar(g, 0, row, 1280, 5, '#464a68')
    }
  }
  for (const p of pads(l)) pad(g, p, d, ui, l.portrait)
}
