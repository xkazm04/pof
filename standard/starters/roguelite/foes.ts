import { angle, clamp, constrain, distance, dt, enemies, move, tau, tuning, type Attack, type Foe } from './rules.ts'
import type { Run } from './run.ts'

// The guardian borrows one move from each room, then interleaves them
// with rings of fire. Its second phase has a shorter recovery.
const calm: Attack[] = ['volley', 'rush', 'slam', 'nova', 'rush']
const fury: Attack[] = [tuning.fireWall ? 'wall' : 'nova', 'rush', 'volley', 'slam', 'nova', 'rush']

// Three one-lane gaps keep a path open even without reflection.
export const fireWall = Array.from({ length: 23 }, (_, i) => 112 + i * 48)
  .filter((_, i) => i % 6 !== 5)

function change(e: Foe, state: Foe['state'], time: number) {
  e.state = state
  e.duration = e.time = time
  e.striding = false
}

function windUp(run: Run, e: Foe) {
  const boss = e.kind === 'shogun'
  const pattern = run.raging ? fury : calm
  e.attack = boss ? pattern[e.turn % pattern.length]!
    : e.kind === 'imp' ? 'rush' : e.kind === 'lantern' ? 'volley' : 'slam'
  e.turn++
  e.aim = angle(e, run.p)
  e.target.x = e.x
  e.target.y = e.y
  e.push = 0
  if (e.attack === 'wall') {
    const fromTop = run.p.y > 390
    e.target.y = fromTop ? 183 : 599
    e.aim = fromTop ? Math.PI / 2 : -Math.PI / 2
    change(e, 'warn', Math.max(0.82, 1.15 * tuning.warningTime))
    return
  } else if (e.attack === 'rush') {
    e.radius = boss ? 67 : 36
    move(e.target, e.aim, boss ? Math.min(distance(e, run.p) + 115, 690) : 252)
    constrain(e.target, boss ? 46 : 0)
    e.aim = angle(e, e.target)
  } else if (e.attack === 'slam') {
    e.radius = boss ? 141 : 114
    e.target.x = run.p.x
    e.target.y = run.p.y
    if (!boss && distance(e, e.target) > 85) {
      e.target.x = e.x
      e.target.y = e.y
      move(e.target, e.aim, 85)
    }
  } else {
    e.radius = boss ? 103 : 48
  }
  const time = enemies[e.kind].warning * tuning.warningTime
  change(e, 'warn', Math.max(0.42, time * (run.raging ? 0.81 : 1)))
}

export function patternFor(e: Foe, raging: boolean) {
  const boss = e.kind === 'shogun'
  const ring = e.attack === 'nova'
  const count = ring ? (raging ? 18 : 13) : boss ? (raging ? 9 : 7) : e.turn === 1 ? 1 : 3
  const gap = ring ? tau / count : boss ? 0.26 : 0.29
  const start = ring ? e.aim : e.aim - (count - 1) * gap * 0.5
  return { count, gap, start }
}

function fire(run: Run, e: Foe) {
  const { count, gap, start } = patternFor(e, run.raging)
  for (let i = 0; i < count; i++) {
    run.shots.push({ x: e.x, y: e.y, dir: start + gap * i, kind: 'enemy',
      life: 5, speed: tuning.projectileSpeed * (run.raging ? 1.15 : 1),
      damage: 1, source: e.kind })
  }
  run.emit('volley', e)
}

function strike(run: Run, e: Foe) {
  const boss = e.kind === 'shogun'
  if (e.attack === 'wall') {
    for (const x of fireWall) {
      run.shots.push({ x, y: e.target.y, dir: e.aim, kind: 'enemy', source: e.kind,
        life: 4, speed: tuning.projectileSpeed * 0.79, damage: 1 })
    }
    run.emit('volley', e)
    change(e, 'rest', 1.03)
    return
  }
  if (e.attack === 'rush') {
    change(e, 'rush', boss ? 0.35 : 0.29)
    run.emit('impact', e, 49, e.aim)
    return
  }
  if (e.attack === 'slam') {
    e.x = e.target.x
    e.y = e.target.y
    constrain(e, boss ? 46 : 5)
    run.emit('impact', e.target, e.radius)
    if (distance(run.p, e.target) <= e.radius) run.hurt(e.kind, angle(e.target, run.p))
  } else fire(run, e)
  change(e, 'rest', boss ? (run.raging ? 0.38 : 0.62) : 1.1)
}

export function act(run: Run, e: Foe) {
  const p = run.p
  const boss = e.kind === 'shogun'
  const shooter = e.kind === 'lantern'
  if (boss && !run.raging && e.hp / e.max <= tuning.enrageAt) {
    run.raging = true
    run.shots = run.shots.filter(b => b.kind !== 'enemy')
    e.turn = 0
    run.emit('rage', e)
    change(e, 'rest', 0.8)
  }
  const step = e.freeze > 0 ? dt * 0.55 : dt
  e.time -= step
  e.freeze = Math.max(0, e.freeze - dt)
  e.flash = Math.max(0, e.flash - dt)
  if (e.push > 0) {
    move(e, e.pushAngle, e.push * dt)
    e.push = Math.max(0, e.push * 0.85 - 4)
    constrain(e)
  }
  switch (e.state) {
    case 'arrive':
    case 'rest':
      if (e.time <= 0) change(e, 'move', boss ? 0.43 : 0.45 + run.random() * 0.6)
      break
    case 'move': {
      const d = distance(p, e)
      if (Math.abs(p.x - e.x) > 15) e.face = p.x > e.x ? 1 : -1
      const range = boss || shooter ? 1500 : e.kind === 'imp' ? 215 : 175
      if (e.time <= 0 && d < range) {
        windUp(run, e)
        break
      }
      const speed = step * enemies[e.kind].speed * tuning.enemySpeed
      let dir = angle(e, p)
      if (shooter) dir += d < 260 ? Math.PI : d < 430 ? (e.id % 2 ? 1.55 : -1.55) : 0
      if (boss && d < 245) dir += Math.PI * 0.72
      e.striding = shooter || boss || d > 66
      if (e.striding) move(e, dir, speed)
      constrain(e, boss ? 46 : 0)
      break
    }
    case 'warn':
      if (e.time <= 0) strike(run, e)
      break
    case 'rush': {
      const t = clamp(step / Math.max(step, e.time + step))
      e.x += (e.target.x - e.x) * t
      e.y += (e.target.y - e.y) * t
      if (distance(e, p) < e.radius) run.hurt(e.kind, e.aim)
      if (e.time <= 0) change(e, 'rest', boss ? 0.52 : 0.86)
      break
    }
  }
}

// Only move roaming foes. A committed attack must stay on its warning.
export function separate(foes: Foe[]) {
  for (const a of foes) {
    if (a.state !== 'move') continue
    for (const b of foes) {
      if (b === a || b.hp <= 0) continue
      const overlap = (a.size + b.size) * 0.47 - distance(a, b)
      if (overlap > 0) move(a, angle(b, a), overlap * 0.22)
    }
    constrain(a, a.kind === 'shogun' ? 46 : 0)
  }
}
