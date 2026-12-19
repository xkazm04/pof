import { clamp, direction, distance, translate, HZ, TAU, type Arena, type Attack, type Bot, type Kind, type Point } from './arena.ts'

function robot(g: Arena, kind: Kind, x: number, y: number): Bot {
  const hp = kind === 'boss' ? g.tuning.bossArmor : g.config.enemies[kind].health
  const b: Bot = {
    x, y, kind, id: ++g.serial, hp, max: hp, radius: { claw: 29, sting: 25, ram: 39, boss: 86 }[kind],
    face: x > g.hero.x ? 1 : -1, arrive: 25, hit: 0, wait: 0, wind: 0, duration: 0,
    attack: '', angle: 0, rush: 0, pattern: 0, open: false, kick: 0, lastDash: 0
  }
  g.bots.push(b)
  return b
}

// Positions in the clear part of the arena, in clockwise order.
const gates = [
  [.1, 0], [.36, 0], [.64, 0], [.9, 0], [1, .34], [1, .67],
  [.91, 1], [.62, 1], [.38, 1], [.1, 1], [0, .66], [0, .32]
]
const opening = [[.78, .43], [.21, .22], [.31, .87], [.89, .81], [.86, .08]]
const tallOpening = [[.85, .42], [.1, .34], [.15, .76], [.88, .73], [.54, .79]]
const species: Record<string, Kind> = { c: 'claw', s: 'sting', r: 'ram' }

function spawnPoint(g: Arena, p: number[]) {
  return {
    x: g.edge + (g.width - 2 * g.edge) * p[0],
    y: g.top + (g.bottom - g.top) * p[1]
  }
}

export function spawnPack(g: Arena, pack: string, first: boolean) {
  let gate = Math.floor(g.random() * gates.length)
  for (let i = 0; i < pack.length; i++) {
    if (g.bots.length >= 13) break
    const kind = species[pack[i]]
    if (!kind) continue
    const placed = first && i < opening.length
    let pos = spawnPoint(g, gates[gate])
    if (placed) pos = spawnPoint(g, (g.width < 1020 ? tallOpening : opening)[i])
    else {
      for (let n = 0; n < gates.length; n++) {
        if (distance(g.hero, pos) > 226 && g.bots.every(b => distance(pos, b) > 92)) break
        gate = (gate + 1) % gates.length
        pos = spawnPoint(g, gates[gate])
      }
    }
    const b = robot(g, kind, pos.x, pos.y)
    if (placed) b.arrive = 0
    if (kind !== 'claw') b.wait = 18 + i * 14
    gate = (gate + 4 + Math.floor(g.random() * 3)) % gates.length
  }
}

function telegraph(b: Bot, attack: Attack, frames: number, target: Point) {
  b.wind = b.duration = frames
  b.angle = direction(b, target)
  b.attack = attack
}

// Shared by the striped warning and the attack itself. A rush ends at the first wall.
export function rushDistance(g: Arena, b: Bot) {
  const inset = b.kind === 'boss' ? 65 : 0
  const dx = Math.cos(b.angle), dy = Math.sin(b.angle)
  const x = dx > 0 ? g.width - g.edge - inset : g.edge + inset
  const y = dy > 0 ? g.bottom - inset : g.top + inset
  const step = (b.open ? 820 : 690) * g.tuning.enemySpeed / HZ
  return Math.max(0, Math.min(
    Math.abs(dx) < .0001 ? Infinity : (x - b.x) / dx,
    Math.abs(dy) < .0001 ? Infinity : (y - b.y) / dy,
    step * (b.kind === 'boss' ? 33 : 37)
  ))
}

export function beginBoss(g: Arena) {
  const x = g.width / 2
  const y = g.top + (g.bottom - g.top) * (g.hero.y > g.height / 2 ? .29 : .68)
  const king = robot(g, 'boss', x, y)
  king.arrive = 0
  g.boss = king
  telegraph(king, 'land', 98, g.hero)
  g.cue('alarm', king)
}

export function barrel(b: Bot) {
  return b.kind === 'boss' ? { x: b.x + 23, y: b.y - 91 } : { x: b.x - 24 * b.face, y: b.y + 14 }
}

function fire(g: Arena, b: Bot) {
  const boss = b === g.boss
  const speed = g.tuning.enemyShotSpeed * (b.open ? 1.18 : 1)
  switch (b.attack) {
    case 'snap':
      if (distance(g.hero, b) < 76) g.hurt('claw', b)
      g.cue('slam', b, 0, 'snap')
      translate(b, b.angle, -69)
      g.confine(b)
      b.wait = 37
      break
    case 'rush':
      b.rush = boss ? 33 : 37
      g.cue('volley', b, b.angle)
      b.wait = boss ? 21 : 69
      break
    case 'ring':
    case 'fan': {
      const ring = b.attack === 'ring'
      const count = ring ? (b.open ? 18 : 13) : boss ? (b.open ? 7 : 5) : 3
      const origin = barrel(b)
      const spacing = ring ? TAU / count : boss ? .25 : .21
      for (let i = 0; i < count; i++) {
        const a = b.angle + (i - (count - 1) / 2) * spacing
        g.projectile(origin, a, speed, 1, 0, b.kind)
      }
      g.cue('volley', origin, b.angle)
      b.wait = boss ? (b.open ? 34 : 51) : 107
      break
    }
    case 'land':
      if (distance(g.hero, b) < 122) g.hurt('boss', b)
      g.cue('slam', b)
      b.wait = 54
      break
    case 'rain':
      b.wait = 34
      break
  }
  if (!b.rush) b.attack = ''
}

function planBoss(g: Arena, b: Bot) {
  const armored: Attack[] = ['fan', 'ring', 'rush', 'fan', 'rain']
  const exposed: Attack[] = ['rain', 'fan', 'rush', 'ring', 'fan', 'rush']
  const order = b.open ? exposed : armored
  const attack = order[b.pattern++ % order.length]
  telegraph(b, attack, attack === 'rush' ? 50 : attack === 'rain' ? 61 : 36, g.hero)
  if (attack === 'fan' || attack === 'ring') b.angle = direction(barrel(b), g.hero)
  if (attack === 'rain') {
    // One mark on Jack, the others surround him with space for an escape.
    for (let i = 0; i < (b.open ? 6 : 4); i++) {
      const mark = { x: g.hero.x, y: g.hero.y, countdown: b.duration + i * 6, radius: 71 }
      if (i) translate(mark, TAU * i / (b.open ? 5 : 3) + b.pattern, 191)
      g.confine(mark)
      if (g.marks.every(m => distance(m, mark) > 88)) g.marks.push(mark)
    }
  }
  g.cue('warn', b)
}

function stalk(g: Arena, b: Bot) {
  const d = distance(b, g.hero)
  const angle = direction(b, g.hero)
  b.face = b.x > g.hero.x ? 1 : -1
  const amount = g.tuning.enemySpeed / HZ
  if (b.kind === 'boss') {
    if (d < 80) g.hurt('boss', b)
    if (!b.wait) planBoss(g, b)
    else translate(b, angle + (b.pattern % 2 ? .75 : -.75), (b.open ? 77 : 50) * amount)
    g.confine(b, 72)
    return
  }
  const step = g.config.enemies[b.kind].speed * amount
  if (b.kind === 'claw') {
    if (!b.wait && d < 65) telegraph(b, 'snap', 23, g.hero)
    else translate(b, angle, step * (b.wait ? .55 : 1))
  } else if (b.kind === 'sting') {
    if (!b.wait && d < 510) {
      telegraph(b, 'fan', 36, g.hero)
      b.angle = direction(barrel(b), g.hero)
    } else {
      const drift = clamp((330 - d) / 128, -1, 1)
      translate(b, angle + (b.id % 2 ? 1 : -1) * (1 + drift) * Math.PI / 2, step)
    }
  } else if (!b.wait && d < 560) {
    telegraph(b, 'rush', 45, g.hero)
    g.cue('warn', b)
  } else translate(b, angle, step * (b.wait > 33 ? -.5 : 1))
  for (const other of g.bots) {
    if (b === other || other.arrive) continue
    const overlap = b.radius + other.radius + 12 - distance(b, other)
    if (overlap > 0) translate(b, direction(other, b), overlap * .14)
  }
  g.confine(b)
}

export function moveBots(g: Arena) {
  for (let i = g.marks.length - 1; i >= 0; i--) {
    const m = g.marks[i]
    if (--m.countdown === 0) {
      if (distance(g.hero, m) < m.radius) g.hurt('boss', m)
      g.cue('slam', m, 0, 'mark')
      g.marks.splice(i, 1)
    }
  }
  for (const b of g.bots) {
    if (b.hp <= 0 || g.ended) continue
    if (b.arrive > 0) { b.arrive--; continue }
    if (b.hit > 0) b.hit--
    if (b.rush) {
      const step = (b.open ? 820 : 690) * g.tuning.enemySpeed / HZ
      const length = rushDistance(g, b)
      translate(b, b.angle, Math.min(step, length))
      if (distance(g.hero, b) < b.radius + 11) g.hurt(b.kind, b)
      if (!--b.rush || length <= step) {
        b.rush = 0
        b.attack = ''
        g.cue('slam', b, 0, 'stop')
      }
    } else if (b.wind) {
      if (--b.wind === 0) fire(g, b)
    } else {
      if (b.wait) b.wait--
      stalk(g, b)
    }
  }
}
