// Run with Node 24: node --test duel.test.ts
// The balance checks below intentionally exercise the shipped theme.
import { Duel, HZ, frames, gunTime, hasMissile, missileTime, type Controls } from './duel.ts'
import { loadTheme, variants } from './theme.ts'

function check(test: boolean, message: string) {
  if (!test) throw new Error(message)
}

function advance(d: Duel, count: number, input: Controls = {}) {
  for (let i = 0; i < count; i++) d.step(input)
}

function test(name: string, run: () => void) {
  run()
  console.log('passed', name)
}

test('ready is safe and the first tick responds', () => {
  const d = new Duel(loadTheme())
  const x = d.px
  advance(d, 2700)
  check(!d.clock && !d.threat, 'idle timer or attack')
  d.step({ move: 1, jump: true, shoot: true })
  check(d.elevation > 0 && d.px > x && d.shots.length === 1, 'missed first frame')
})

test('normal reload, early release and hot reload', () => {
  const cold = new Duel(loadTheme())
  cold.step({ shoot: true })
  cold.step({ reload: true })
  check(cold.action === 'reload', 'cold reload')
  advance(cold, cold.service)
  check(!cold.heat && cold.ammo === cold.theme.tuning.magazine, 'reload incomplete')

  const d = new Duel(loadTheme())
  const interval = frames(d.theme.tuning.shotInterval)
  advance(d, 6 * interval - 5, { shoot: true })
  check(!d.hot && d.heat === 60, 'incorrect precharge')
  d.step({ shoot: true, reload: true })
  advance(d, 5, { shoot: true })
  check(d.lance > 0 && d.ammo === 0 && d.stats.lances === 1, 'lost buffered lance')
  check(d.events.some(e => e.cue === 'lance' && e.amount === 48), 'spare round damage')
  const hp = d.rival
  advance(d, d.stop)
  check(d.rival === hp && d.lance === 27, 'hitstop advanced the fight')
  advance(d, d.service)
  check(!d.service && !d.heat && d.ammo === 12, 'lance failed to reset')
})

test('overheat locks the weapon but leaves movement available', () => {
  const d = new Duel(loadTheme())
  advance(d, 145, { shoot: true })
  check(d.heat === 100 && d.action === 'overheat' && !d.hot, 'heat cap')
  const n = d.ammo
  d.step({ reload: true, shoot: true, jump: true })
  check(d.ammo === n && !d.lance && d.elevation > 0, 'thermal lock scope')
  // The first volley hits during the cooldown. Five hitstop ticks do not count as cooling.
  const finish = d.clock + d.service
  advance(d, d.service + 5)
  check(d.clock === finish && d.stats.overheats === 1 && d.ammo === 12 && d.heat === 0, 'cooldown')
})

test('empty magazines reload independently of heat', () => {
  const t = loadTheme()
  t.tuning.magazine = 3
  const d = new Duel(t)
  advance(d, 49, { shoot: true })
  check(d.action === 'reload' && !d.ammo && d.heat === 30, 'dry gun')
})

test('the hot reload preview matches the actual critical strike', () => {
  const d = new Duel(loadTheme())
  d.step({ move: 1 })
  advance(d, 197)
  // The first volley hits for five frames of hitstop inside this firing window.
  advance(d, 6 * frames(d.theme.tuning.shotInterval) + 1 + 5, { shoot: true })
  check(d.hot && d.exposed > 0, 'missed opening')
  const preview = d.lanceDamage
  const before = d.rival
  d.step({ reload: true })
  check(preview === 67 && before - d.rival === preview, 'incorrect lance damage')
  check(d.events.some(e => e.cue === 'lance' && e.critical && e.amount === preview), 'incorrect effect')
})

test('a jump pressed just before landing is buffered', () => {
  const d = new Duel(loadTheme())
  d.step({ jump: true })
  advance(d, 60)
  d.step({ jump: true })
  advance(d, 7)
  check(d.rise > 0 && d.elevation > 0, 'lost second jump')
})

test('a burst cannot hit three times and a clean jump earns a longer opening', () => {
  function burst(jump: boolean) {
    const d = new Duel(loadTheme())
    advance(d, 330, {})
    for (let i = 0; i < 300; i++) {
      const a = d.threat
      d.step({ shoot: i === 0, jump: jump && a && gunTime(a) - a.age === 18 })
      if (d.exposed) break
    }
    return d
  }
  const hit = burst(false), clear = burst(true)
  check(hit.hull === 112 && hit.stats.dodges === 0, 'damage grace')
  check(clear.hull === 120 && clear.stats.dodges === 1, 'jump failed')
  check(clear.exposed - hit.exposed === 30, 'no dodge bonus')
})

test('a locked missile stays put and either direction works at spawn', () => {
  for (const dir of [-1, 0, 1]) {
    const t = loadTheme()
    t.attacks = { ...t.attacks, first: ['missile'] }
    const d = new Duel(t)
    const start = d.px
    d.step({ shoot: true })
    advance(d, d.nextAttack - 1)
    const a = d.threat!
    advance(d, missileTime(a) - a.age)
    advance(d, a.warning - a.age, { move: dir })
    check(a.target === start, 'late tracking')
    check((dir === 0) === (d.hull < t.tuning.hull), 'incorrect missile hit')
  }
})

test('supply does not disappear at full health or pay twice', () => {
  const d = new Duel(loadTheme())
  d.supply = { x: d.px, y: 537, age: 144, taken: false }
  d.step({ shoot: true })
  check(!d.supply.taken && !d.stats.repairs, 'wasted pickup')
  d.hull -= 22
  advance(d, 3)
  check(d.hull === 114 && d.stats.repairs === 1, 'incorrect repair')
})

test('Siphon shows the actual heal and never spends a drone pickup', () => {
  for (const missing of [0, 2, 8]) {
    const d = new Duel(loadTheme('bulwark'))
    const full = d.hull
    d.hull -= missing
    advance(d, 104, { shoot: true })
    check(d.hot, 'Siphon unavailable')
    d.step({ reload: true })
    const amount = Math.min(missing, d.theme.twist.lanceHeal)
    const heals = d.events.filter(e => e.cue === 'repair')
    check(d.hull === full - missing + amount && !d.stats.repairs, 'wrong repair source')
    check(heals.length === Number(amount > 0) && (heals[0]?.amount ?? 0) === amount, 'misleading popup')
  }
})

test('Wisp can jump once on the way down and resets on landing', () => {
  const d = new Duel(loadTheme('wisp'))
  d.step({ jump: true })
  advance(d, 15)
  d.step({ jump: true })
  check(d.jumps === 1, 'double jump too early')
  advance(d, 30)
  d.step({ jump: true })
  check(d.jumps === 2 && d.rise > 0, 'missed jump')
  advance(d, 23)
  d.step({ jump: true })
  check(d.jumps === 2 && d.rise < 0, 'third jump')
  advance(d, 35)
  check(d.jumps === 0 && !d.elevation, 'not grounded')
})

test('breaking armor cancels a missile in flight and resets the boss pattern', () => {
  const t = loadTheme()
  t.attacks = { ...t.attacks, first: ['missile'] }
  t.tuning.rivalHull = 2 * t.tuning.shotDamage
  const d = new Duel(t)
  d.step({ move: 1 })
  advance(d, d.nextAttack - 1)
  const missile = d.threat!
  advance(d, missileTime(missile) + 2)
  d.step({ shoot: true })
  advance(d, 24)
  check(d.phase === 2 && d.phaseBreak > 0 && !d.threat, 'missile still armed')
  advance(d, d.nextAttack - d.clock)
  check(d.threat?.kind === t.attacks.second[0], 'incorrect second phase')
  check(d.hull === t.tuning.hull, 'canceled missile hit')
})

test('timeout respects the selected goal', () => {
  for (const mode of ['destroy', 'survive']) {
    const t = loadTheme()
    t.tuning.seconds = 2
    t.goal.mode = mode
    const d = new Duel(t)
    advance(d, 2 * HZ, { shoot: true })
    check(d.mode === (mode === 'survive' ? 'win' : 'loss'), 'timer condition')
    const clock = d.clock
    advance(d, 120, { shoot: true, jump: true })
    check(d.clock === clock && d.shots.length === 0 && !d.threat, 'live threat behind ending')
  }
})

// Fixed-step drive, indexed by game state. No browser, timers, simulation shortcuts or random input.
function drive(id: string, rate: number, fight: boolean) {
  const d = new Duel(loadTheme(id))
  let steps = 0
  for (let refresh = 1; refresh < rate * 121 && !d.ended; refresh++) {
    while (steps < Math.floor(refresh * HZ / rate) && !d.ended) {
      const a = d.threat
      const missile = a && hasMissile(a.kind)
      const move = missile && a.age >= missileTime(a) && a.age < missileTime(a) + 35
      const jump = a && a.kind !== 'missile' && gunTime(a) - a.age === (a.kind === 'beam' ? 20 : 10)
      if (a) check(a.warning >= 18, 'short telegraph')
      d.step(fight ? { shoot: true, reload: d.hot, move: move ? (a.target < 350 ? 1 : -1) : 0, jump }
        : { move: steps === 0 ? 1 : 0 })
      steps++
      check(d.heat >= 0 && d.heat <= 100 && d.ammo >= 0 && d.ammo <= d.theme.tuning.magazine, 'resource bounds')
      check(d.px <= d.limit && d.px >= 129 && d.elevation >= 0, 'arena bounds')
    }
  }
  return { mode: d.mode, phase: d.phase, steps, hull: d.hull, ...d.stats }
}

test('idle loss and active wins are repeatable at 30, 60 and 120 Hz', () => {
  const loss = drive('standard', 60, false)
  check(loss.mode === 'loss' && loss.steps >= 60 * HZ && loss.steps <= 120 * HZ, 'idle loss timing')
  for (const kit of variants) {
    const win = drive(kit.id, 60, true)
    check(win.mode === 'win' && win.phase === 2 && win.lances > 0 && win.dodges > 0, kit.id + ' cannot win')
    for (const rate of [30, 120]) {
      check(JSON.stringify(win) === JSON.stringify(drive(kit.id, rate, true)), 'refresh dependence')
    }
    console.log(kit.label, win.steps, 'ticks,', win.hull, 'HP,', win.lances, 'lances')
  }
})
