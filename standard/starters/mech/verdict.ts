import { RESULT_TICK, type Duel } from './duel.ts'
import type { Art } from './textures.ts'
import { loadTheme, variants } from './theme.ts'
import { bar, label, panel, poly } from './type.ts'
import type { Layout } from './cabinet.ts'

const ink = '#08091b', white = '#fffcf2', grey = '#c9d1e8'
type Ctx = CanvasRenderingContext2D

// The same crop is used for the rival's phase change and the pilot's first successful lance.
// The banner ends above the action and yields immediately to an incoming attack.
export function cutIn(g: Ctx, art: Art, d: Duel, motion: boolean) {
  const boss = d.phaseBreak > 0
  if (!boss && (d.stats.lances !== 1 || !d.lance || d.threat)) return
  const age = boss ? 126 - d.phaseBreak : 27 - d.lance
  const life = boss ? 90 : 27
  if (age >= life) return
  const slide = motion ? Math.min(1, (age + 1) / 8, (life - age) / 9) : 1
  const accent = boss ? d.theme.palette.rival : d.theme.palette.accent
  g.save()
  g.translate(boss ? 1280 : 0, 130)
  if (boss) g.scale(-1, 1)
  g.translate(-510 * (1 - slide) ** 2, 0)
  poly(g, ink, 0, 0, 430, 0, 382, 122, 0, 122)
  poly(g, accent, 0, 5, 422, 5, 378, 117, 0, 117)
  for (let i = 0; i < 3; i++) {
    const x = 440 + i * 18
    poly(g, accent, x, 6, x + 10, 6, x - 34, 116, x - 44, 116)
  }
  g.save()
  poly(g, ink, 0, 10, 414, 10, 373, 112, 0, 112)
  g.clip()
  if (boss) { g.translate(420, 0); g.scale(-1, 1) }
  const drift = motion ? age * 0.18 : 0
  g.drawImage(art.pilots, boss ? 284 + drift : 65 + drift, boss ? 105 : 89, 190, 46, 0, 10, 421, 102)
  g.restore()
  for (let i = 0; i < 9; i++) {
    const len = 42 + (i * 43 + (motion ? age * 7 : 0)) % 130
    bar(g, 0, 10 + (i * 23) % 97, len, i % 2 ? 2 : 4, '#ffffff6a')
  }
  g.restore()
}

function wing(g: Ctx, x: number, y: number, color: string) {
  for (let i = 0; i < 3; i++) {
    const a = x + i * 16
    poly(g, color, a, y, a + 10, y, a + 3, y + 22, a - 7, y + 22)
  }
}

export function verdictControls(l: Layout) {
  if (l.portrait) {
    if (l.h >= 1580) {
      const extra = Math.min(60, Math.round((l.h - 1580) * 0.06))
      const y = Math.round(l.h / 2 + 360 + extra * 2)
      return { x: 640, y, w: 1056, h: 135 + extra, kitY: y + 173 + extra, kitH: 116 + extra }
    }
    const y = l.h / 2 + 219
    return { x: 640, y, w: 938, h: 127, kitY: y + 151, kitH: 113 }
  }
  const y = 536 + (l.h - 720) / 2
  return { x: 640, y, w: 442, h: 68, kitY: y + 84, kitH: 63 }
}

function outcome(d: Duel) {
  const { names, tuning } = d.theme
  return {
    reason: d.reason === 'destroyed' ? names.rival + ' destroyed' : d.reason === 'wrecked' ? names.hero + ' destroyed'
      : d.reason === 'survived' ? 'Held the line' : 'Time ran out',
    stats: d.mode === 'win' ? Math.ceil(d.clock / 60) + ' seconds   ' + d.hull + ' HP left'
      : names.rival + '   ' + d.rival + '/' + tuning.rivalHull + ' HP',
  }
}

// Every word of this game is drawn on a canvas. This is the line a screen reader gets.
export function spoken(d: Duel, paused: boolean, record = '') {
  if (paused) return 'Paused. P to resume.'
  if (!d.resultVisible) return ''
  const { goal } = d.theme
  const { reason, stats } = outcome(d)
  return [d.mode === 'win' ? goal.victory : goal.defeat, reason, stats.replace(/ {2,}/g, ', '), record, 'Enter for a rematch'].filter(Boolean).join('. ') + '.'
}

export function verdict(g: Ctx, art: Art, l: Layout, d: Duel, kitId: string, motion: boolean, record: string) {
  const { names, palette: p, goal, tuning: t } = d.theme
  const win = d.mode === 'win'
  const color = win ? p.accent : p.rival
  const { reason, stats } = outcome(d)
  const tall = l.portrait
  const f = motion ? Math.min(1, Math.max(0, d.ending - RESULT_TICK) / 16) : 1
  const enter = (1 - f) ** 3
  const base = tall ? l.h / 2 - 54 : 309
  const cx = tall ? 640 : win ? 819 : 461
  const size = tall ? Math.min(770, Math.floor(l.h / 2 - 132), Math.max(533, l.h * 0.29)) : 434
  const x = (tall ? 640 : win ? 243 : 1037) - size / 2 + (win ? -1 : 1) * 552 * enter
  const floor = tall ? base - 70 : 475
  const top = tall ? floor - size + 117 : 150
  const bottom = tall ? base + 181 : 481
  g.save()
  bar(g, 0, 0, 1280, l.h, '#050316a8')
  g.save()
  if (!tall) g.translate(0, (l.h - 720) / 2)
  bar(g, 0, top, 1280, bottom - top, '#0f1126f5')
  bar(g, 0, top, 1280, 5, color)
  bar(g, 0, bottom - 6, 1280, 6, color)
  g.save()
  if (!win) { g.translate(1280, 0); g.scale(-1, 1) }
  g.beginPath()
  g.rect(0, top + 6, 1280, bottom - top - 12)
  g.clip()
  const edge = tall ? 1110 : 501
  g.globalAlpha = 0.8
  poly(g, color, 0, top, edge + 75, top, edge - 105, bottom, 0, bottom)
  g.globalAlpha = 0.64
  poly(g, ink, 0, top, edge + 52, top, edge - 128, bottom, 0, bottom)
  for (let i = 0; i < 40; i++) {
    const len = 113 + i * 77 % edge
    const y = top + (i * 59) % (bottom - top)
    g.globalAlpha = 0.12 + (i % 5) * 0.052
    bar(g, 0, y, len, i % 6 + 1, color)
    bar(g, 1280, y, -len / 4, 3, color)
  }
  g.restore()
  g.drawImage(art.aces, win ? 0 : 576, 0, 576, 563, x, floor - size * 0.977, size, size * 0.977)
  if (tall) bar(g, 0, floor - 1, 1280, bottom - floor - 6, '#101327')
  else {
    wing(g, cx - 173, 183, color)
    wing(g, cx + 131, 183, color)
    label(g, names.game, cx, 195, 3, grey, { slant: true, cap: 228 })
  }
  const titleY = tall ? base - 51 : 274
  label(g, win ? goal.victory : goal.defeat, cx, titleY, tall ? 17 : 12, color, {
    sheen: white, slant: true, shadow: 8, stroke: 5, weight: tall ? 12 : 8, cap: tall ? 1180 : 624,
  })
  label(g, reason, cx, tall ? base + 52 : 353, tall ? 6 : 4, white, { cap: tall ? 1150 : 644, weight: tall ? 4 : 2 })
  const kept = record && '   ' + record
  label(g, tall ? stats + kept : stats, cx, tall ? base + 121 : 405, tall ? 5 : 3, grey, { cap: tall ? 1120 : 604 })
  if (!tall) {
    const count = (n: number, name: string) => n + ' ' + name + (n === 1 ? '' : 's')
    const report = count(d.stats.lances, 'lance') + '   ' + count(d.stats.dodges, 'dodge') + kept
    label(g, report, cx, 445, 2, '#ffdc69', { cap: 538 })
  } else if (l.h >= 1580) {
    const y = base + 266 + (l.h - 1580) * 0.05
    const totals = [d.stats.lances, d.stats.dodges, d.stats.repairs]
    for (const [i, name] of ['Lances', 'Dodges', 'Repairs'].entries()) {
      const x = 640 + (i - 1) * 346
      if (i) bar(g, x - 174, y - 28, 4, 104, '#39405e')
      label(g, totals[i], x, y, 9, white, { weight: 5 })
      label(g, name, x, y + 67, 5, grey)
    }
  }
  g.restore()
  const c = verdictControls(l)
  const left = c.x - c.w / 2
  panel(g, left - 5, c.y - 5, c.w + 10, c.h + 12, ink, 18)
  panel(g, left, c.y, c.w, c.h, color, 14)
  bar(g, left + 14, c.y + 2, c.w - 28, 4, '#ffffff70')
  // A phone has no Enter key to name.
  const touch = matchMedia('(pointer: coarse)').matches
  label(g, touch ? 'Rematch' : 'Enter   Rematch', c.x, c.y + c.h / 2, tall ? 8 : 4, ink, { slant: true, weight: tall ? 5 : 3 })
  if (variants.length > 1) {
    const next = loadTheme(kitId)
    const kit = variants.find(v => v.id === next.id)
    const size = tall ? 6 : 2
    const perk = next.twist.doubleJump ? 'Double jump' : next.twist.lanceHeal
      ? next.names.special + ' +' + next.twist.lanceHeal + ' HP' : next.names.special
    panel(g, left, c.kitY, c.w, c.kitH, '#212640', 12)
    label(g, 'V   Kit   ' + (kit?.label ?? next.names.hero) + '  >', c.x, c.kitY + c.kitH * 0.33, size,
      next.palette.accent, { cap: c.w - 40 })
    label(g, next.tuning.hull + ' HP   ' + perk, c.x, c.kitY + c.kitH * 0.73, size, white, { cap: c.w - 40 })
  }
  if (l.tip) {
    const advice = d.stats.lances === 0 ? 'Reload at ' + d.theme.twist.hotAt + '% for ' + names.special
      : d.stats.repairs === 0 && t.supplyEvery ? 'Collect repair kits for +' + t.repair + ' HP'
      : 'Move from missiles. Jump over fire.'
    label(g, advice, 640, (c.kitY + c.kitH + l.h) / 2, 5, grey, { cap: 1152 })
  }
  g.restore()
}
