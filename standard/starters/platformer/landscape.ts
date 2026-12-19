import { color } from './art.ts'
import { banks, gate, lamps, winds, windY } from './level.ts'
import { clamp, type Run } from './run.ts'
import type { Stage } from './stage.ts'

export function landscape(s: Stage, run: Run) {
  const palette = run.theme.palette
  const skyTint = color(palette.background)
  s.put('morning', 'valley', 'sky', 0, 0, 1400, { tint: skyTint })
  s.put('night', 'moon', 'sky', 0, 0, 1400, { tint: skyTint })

  // Two slower rows of crags behind the playable silhouettes.
  for (let i = -1; i < 10; i++) {
    s.put('far' + i, 'falls', 'distance', i * 716 - 450, 41 + Math.sin(i * 5) * 74,
      i % 2 ? -514 : 572, { anchorY: 0, tint: 0x94dbff, alpha: 0.3 })
  }
  for (let i = -1; i < 15; i++) {
    s.put('near' + i, 'falls', 'hills', i * 813 - 386, 167 + Math.cos(i * 3.9) * 82,
      i % 2 ? 428 : -531, { anchorY: 0, tint: 0xb1e8ff, alpha: 0.58 })
  }
  s.put('haze', 'mist', 'fog', 0, 0, 2200, { height: 465, anchorY: 0, tint: 0x85e8e6, alpha: 0.46 })

  for (const b of banks) {
    const { left, right, y, id, middle, kind } = b
    const width = right - left
    const big = width > 490
    if (big || id % 3 === 2) {
      s.put('base' + id, 'cliff', 'rock', middle - 8, y + 34, width * 1.03, {
        anchorY: 0, height: Math.max(580, width * 0.94), tint: 0xb9c9e2,
      })
    }
    const slab = big ? 'bridge' : id % 2 ? 'island' : 'islet'
    const h = big ? clamp(width * 0.23, 154, 196) : width * 0.5
    s.put('ledge' + id, slab, 'turf', middle, y - h * 0.263, width + 15, { height: h, anchorY: 0 })

    if (kind === 'start') {
      s.put('red', 'maple', 'trees', 159, y + 23, 866, { anchorY: 1 })
      s.put('paper0', 'lantern', 'decor', 244, y - 294, 44, { anchorY: 0 })
      s.put('paper1', 'lantern', 'decor', 408, y - 321, 33, { anchorY: 0 })
      s.put('firstLamp', 'lamp', 'decor', 103, y + 9, 87, { anchorY: 1 })
      s.put('light', 'glow', 'decor', 103, y - 78, 140, { tint: 0xff9a22, add: true, alpha: 0.65 })
      s.put('arrow', 'sign', 'decor', 367, y + 2, 112, { anchorY: 1 })
      s.put('reed', 'grass', 'decor', 21, y + 10, 128, { anchorY: 1 })
    } else if (kind === 'lamp') {
      const next = banks[id + 1]
      const wind = next?.kind === 'wind'
      const wide = next?.gap > 250
      const canopy = Math.min(width - 22, wind ? 544 : wide ? 488 : 428)
      const x = wide ? left + 11 + canopy / 2 : right - 11 - canopy / 2
      s.put('tree' + id, 'maple', 'trees', x, y + 18, wide ? canopy : -canopy, {
        anchorY: 1, tint: wind ? 0xffe6ce : 0xdbbed1,
      })
      if (wide) s.put('sign' + id, 'sign', 'decor', right - 104, y + 6, 88, { anchorY: 1 })
      if (wind) {
        s.put('paperA' + id, 'lantern', 'decor', x + canopy * 0.11, y - canopy * 0.31, 33, { anchorY: 0 })
        s.put('paperB' + id, 'lantern', 'decor', x + canopy * 0.29, y - canopy * 0.27, 24, { anchorY: 0 })
      }
    } else if (kind === 'gate') {
      s.put('sacred', 'maple', 'trees', gate.x + 350, y + 12, -823, { anchorY: 1 })
      s.put('gateLight', 'glow', 'trees', gate.x, y - 64, 500, { tint: 0xffb836, add: true })
      s.put('torii', 'gate', 'decor', gate.x, y + 10, 420, { anchorY: 1 })
      for (const sign of [-1, 1]) {
        s.put('guardian' + sign, 'statue', 'decor', gate.x + sign * 242, y + 8, -sign * 107, { anchorY: 1 })
        s.put('gateLantern' + sign, 'lantern', 'decor', gate.x + sign * 141, y - 201, 49, { anchorY: 0 })
      }
    } else if (kind === 'rock' && (id === 2 || (id > 3 && id % 5 === 3))) {
      s.put('stone' + id, 'statue', 'decor', middle + 14, y + 6, 99, { anchorY: 1 })
    }
    if (kind !== 'start') {
      s.put('grass' + id, 'grass', 'decor', left + 56, y + 8, id % 2 ? 89 : -107, { anchorY: 1 })
      if (big) s.put('tuft' + id, 'grass', 'decor', right - 48, y + 9, -80, { anchorY: 1 })
    }
  }

  for (let i = 1; i < lamps.length; i++) {
    const lamp = lamps[i]
    s.put('lamp' + i, 'lamp', 'decor', lamp.x, lamp.y + 6, 122, { anchorY: 1 })
    s.put('lit' + i, 'glow', 'decor', lamp.x, lamp.y - 122, 200, { tint: 0xffad39, add: true, visible: false })
  }
  winds.forEach((w, index) => {
    for (let x = w.start; x < w.end; x += 170) {
      s.put('aura' + x, 'glow', 'items', x, windY(w, x) - 42, 136, { add: true, tint: 0x69fffa, alpha: 0.86 })
      s.put('wind' + x, 'feather', 'items', x, windY(w, x) - 42, 54, { rotation: 0.38 })
      s.put('float' + x, 'lantern', 'trees', x + 70, 542 + Math.sin(x) * 83, 27 + Math.cos(x) * 8, { alpha: 0.8 })
      if (index) s.put('fest' + x, 'lantern', 'trees', x - 100, 145 + Math.cos(x) * 60, 16, { alpha: 0.78 })
    }
  })

  // Lower edge foliage moves slightly faster than the platforms.
  for (let i = 0; i < 36; i++) {
    s.put('front' + i, 'grass', 'front', i * 851 + 105, 0,
      i % 2 ? -389 : 360, { tint: 0x1c3455, anchorY: 0 })
  }
  fitLandscape(s)
}

// Keep the bases below the screen even on a tall phone and after rotation.
export function fitLandscape(s: Stage) {
  const bottom = s.height / 2
  for (let i = 0; i < 36; i++) {
    s.set('front' + i, { y: bottom + 334 + Math.cos(i * 5.2) * 34 })
  }
  const cragHeight = s.art.pages.falls.height
  for (let i = -1; i < 10; i++) s.set('far' + i, { scaleY: Math.max(780, bottom + 131) / cragHeight })
  for (let i = -1; i < 15; i++) s.set('near' + i, { scaleY: Math.max(674, bottom + 81) / cragHeight })
  for (const b of banks) {
    const w = b.right - b.left
    if (w > 490 || b.id % 3 === 2) {
      s.set('base' + b.id, { scaleY: Math.max(580, w * 0.94, bottom + 35) / 692 })
    }
  }
  s.set('haze', { scaleY: Math.max(465, bottom + 30) / 128 })
}

export function paintSky(s: Stage, run: Run) {
  const time = run.tick / 60
  const start = run.theme.twist.nightfall
  const night = start === 0 ? 1 : clamp((run.progress - start) / 0.2, 0, 1)
  const push = night * night * (3 - 2 * night)
  const skyHeight = Math.max(s.height + 28, (s.width * (1 + 0.34 * push) + 95) * 941 / 1672)
  const x = (26 - run.progress * 63) * (1 - push) - push * (s.width * 0.154 + 8)
  const y = (skyHeight - s.height) / 2 - 12 + push * 10
  const scale = skyHeight / 941
  s.set('morning', { x, y, scaleX: scale, scaleY: scale, visible: night < 1 })
  s.set('night', { x, y, scaleX: scale, scaleY: scale, alpha: night, visible: night > 0 })
  s.set('haze', { alpha: 0.44 - night * 0.28 })
  if (s.left < 770) {
    s.set('paper0', { rotation: Math.sin(time * 1.5) * 0.075 })
    s.set('paper1', { rotation: Math.cos(time * 1.36) * 0.08 })
  }
  for (let i = 1; i < lamps.length; i++) {
    const lit = i <= run.checkpoint
    if (s.scene.sprites['lit' + i]?.visible !== lit || !s.scene.sprites['lamp' + i]) {
      s.set('lit' + i, { visible: lit })
      s.set('lamp' + i, { material: { albedo: 'lamp', blend: 'normal', tint: lit ? 0xffffff : 0x7394b3 } })
    }
  }
  if (s.left + s.width > gate.x - 1000) {
    s.set('gateLight', { alpha: 0.7 + 0.2 * Math.sin(time * 4) })
  }
}
