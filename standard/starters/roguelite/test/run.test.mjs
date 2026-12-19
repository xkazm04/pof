// Run from the starter with Node 24 or newer. No browser or installation needed.
import { Run } from '../run.ts'
import { fireWall } from '../foes.ts'
import { destination, project, view } from '../layout.ts'
import { blessings, description, dt, enemies, hero, offers, rooms, stats, tuning, twist } from '../rules.ts'

function check(condition, message) {
  if (!condition) throw Error(message)
}

const stationary = { x: 0, y: 0, dash: false }
const east = { ...stationary, x: 1 }

function run() {
  // A fixed deck and stable spawn order for regression checks.
  return new Run(() => 0.41)
}

function movement() {
  const g = run()
  for (let i = 0; i < 180; i++) g.tick(stationary)
  check(g.time === 0 && g.p.hp === hero.hearts, 'Unsafe while reading controls')
  const x = g.p.x
  g.tick(east)
  check(Math.abs(g.p.x - x - hero.speed * dt) < 0.01, 'First movement not applied immediately')
  check(g.events.some(e => e.cue === 'fire'), 'No opening shot')
  g.tick({ ...east, dash: true })
  g.tick({ ...east, dash: true })
  check(g.p.dashCount === 1 && g.p.inv > 0, 'Dash cooldown or immunity broken')
  g.hurt('imp', 0)
  check(g.p.hp === hero.hearts, 'Hit during dash')
}

function destinations() {
  for (const tall of [true, false]) {
    view.tall = tall
    view.width = tall ? 720 : 1280
    for (const p of [{ x: 640, y: 390 }, { x: 810, y: 215 }]) {
      const expected = project(p)
      const actual = destination(expected)
      check(actual.x === expected.x && actual.y === expected.y, 'Valid point moved')
    }
    const edge = destination({ x: 0, y: 0 })
    const second = destination(edge)
    check(edge.x > 0 && edge.y > 0 && edge.x === second.x && edge.y === second.y, 'Unreachable corner')
  }
}

function draft() {
  const shown = []
  const picks = []
  for (let i = 0; i < 3; i++) {
    const cards = offers(shown, picks, () => 0.5)
    check(cards.length === 3 && !cards.some(id => shown.includes(id)), 'Unexpected repeated offer')
    shown.push(...cards)
    picks.push(cards[i])
  }
  for (const id of Object.keys(blessings)) {
    check(shown.includes(id), 'Missing offer ' + id)
    check(!/[{}]/.test(description(id)), 'Unfilled number in ' + id)
  }
  check(stats(['peach']).hearts === hero.hearts + blessings.peach.hearts, 'Peach has wrong value')
  check(stats(['blade']).dashDamage === hero.dashDamage * blessings.blade.multiplier, 'Wrong blade damage')
}

function powers() {
  const g = run()
  g.kit = stats(['moon', 'cub', 'twin'])
  g.hurt('imp', 0)
  check(g.p.hp === hero.hearts && g.p.ward === blessings.moon.seconds, 'Ward failed')
  g.p.inv = 0
  g.hurt('imp', 0)
  check(g.p.hp === hero.hearts - 1, 'Ward blocked again during cooldown')
  g.drops.push({ x: g.p.x, y: g.p.y })
  g.collect(false)
  check(g.drops.length === 0 && g.p.hp === hero.hearts, 'Heart failed to heal')
  g.p.shots = blessings.twin.every - 1
  g.player(stationary)
  const flames = g.shots.filter(b => b.kind === 'fire')
  check(flames.length === 2 && flames[0].dir !== flames[1].dir, 'Twin flames did not split')
  check(g.shots.filter(b => b.kind === 'cub').length === 1, 'Spirit cub did not fire')
}

function wall() {
  if (!tuning.fireWall) return
  const g = run()
  g.stage = rooms.length
  g.enter()
  const boss = g.foes[0]
  boss.hp = Math.floor(boss.max * tuning.enrageAt)
  for (let i = 0; i < 300 && boss.state !== 'warn'; i++) g.tick(east)
  check(boss.attack === 'wall' && boss.state === 'warn', 'Missing wall warning')
  const origin = boss.target.y
  const direction = boss.aim
  for (let i = 0; i < 300 && boss.state === 'warn'; i++) g.tick(stationary)
  const line = g.shots.filter(b => b.kind === 'enemy')
  check(line.length === fireWall.length, 'Wrong fireball count')
  check(line.every((b, i) => b.x === fireWall[i] && b.dir === direction), 'Fireballs missed their markers')
  check(line.every(b => Math.abs(b.y - origin) < tuning.projectileSpeed * dt), 'Untelegraphed advance')
  check(fireWall.filter((x, i) => x - fireWall[i - 1] > 80).length === 3, 'Closed escape routes')
}

function guardian() {
  const g = run()
  g.stage = rooms.length
  g.enter()
  const boss = g.foes[0]
  check(g.final && boss.kind === 'shogun', 'Guardian room missing')
  boss.hp = Math.floor(boss.max * tuning.enrageAt)
  g.tick(east)
  check(g.raging, 'Guardian skipped second phase')
  const b = { x: g.p.x, y: g.p.y, dir: 0, life: 4, speed: 10, source: 'shogun', damage: 1, kind: 'enemy' }
  g.p.dash = 0.1
  g.p.inv = 0.2
  g.projectile(b)
  check(g.p.hp === hero.hearts && (b.kind === 'return') === twist.reflect, 'Wrong reflection behavior')
  check(g.reflections === Number(twist.reflect), 'Wrong return count')
  if (twist.reflect) {
    g.projectile({ ...b, x: g.p.x, y: g.p.y, kind: 'enemy' })
    check(g.dashReturns === 2, 'Second return missed')
    check(g.events.some(e => e.cue === 'reflect' && e.value === 2), 'Missing return combo')
  }
  g.p.hp = 1
  g.p.inv = g.p.dash = 0
  g.shots = [{ ...b, x: boss.x, y: boss.y, kind: 'fire', damage: boss.hp },
    { ...b, x: g.p.x, y: g.p.y, kind: 'enemy', speed: 10 }]
  g.freeze = g.slow = 0
  g.tick(stationary)
  check(g.mode === 'win', 'Guardian kill did not end run')
  check(!g.resultVisible, 'Release skipped')
  for (let i = 0; i < 90; i++) g.tick(stationary)
  check(g.resultVisible, 'Player cannot restart')
}

function play(moving) {
  const g = run()
  const cues = new Set()
  const cycle = [east, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]
  for (let frame = 0; frame < 60 * 180; frame++) {
    if (g.mode === 'choose' && g.age >= 0.25) {
      const count = g.picks.length
      g.choose(moving ? 0 : 1)
      g.choose(2)
      check(g.picks.length === count + 1, 'Duplicate pick')
    }
    const dir = cycle[Math.floor(frame / 90) % 4]
    g.tick(moving ? { ...dir, dash: frame % 145 === 0 } : frame === 0 ? east : stationary)
    for (const e of g.events) cues.add(e.cue)
    g.events.length = 0
    check(g.p.hp >= 0 && g.p.hp <= g.kit.hearts, 'Health out of range')
    for (const e of g.foes) {
      check(e.state !== 'warn' || e.duration >= 0.3, 'Unreactable warning')
      check(Number.isFinite(e.x + e.y + e.hp), 'Invalid enemy')
    }
    if (['win','loss'].includes(g.mode)) break
  }
  check(g.mode === (moving ? 'win' : 'loss'), 'Check the outcome after changing the balance')
  if (moving) {
    check(g.cleared === rooms.length && g.picks.length === rooms.length, 'Room or choice skipped')
    check(cues.has('guard') && cues.has('release'), 'Guardian missing')
  } else check(g.p.hp === 0 && enemies[g.cause], 'No cause of defeat')
  console.log(g.mode, Math.round(g.time) + 's', g.kills, 'defeated', g.picks)
}

movement()
destinations()
draft()
powers()
wall()
guardian()
play(true)
play(false)
