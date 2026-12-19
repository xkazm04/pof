/** Run with Node 24 from the starter folder. No browser, Poof install or test framework required. */
import { Arena, HZ } from './arena.ts'
import { readTheme } from './theme.ts'

function check(condition: boolean, problem: string) {
  if (!condition) throw Error(problem)
}

const cfg = readTheme()
check(cfg.format === 'pof.starter-theme/1', 'Keep the starter theme format')
check(cfg.variants.some(item => item.id === cfg.variant), 'The selected variant is missing')
check(['repeater','scatter'].includes(cfg.hero.weapon), 'Unknown weapon')
check(['hare','fox'].includes(cfg.hero.costume), 'Unknown costume')
check(['defeat','survive'].includes(cfg.goal.mode) && cfg.goal.bossSeconds > 0, 'Check boss goal and time limit')
check(['ricochet','burst','heal'].includes(cfg.twist.effect), 'Unknown charged dash')
check(cfg.twist.parryPoints >= 0, 'Set parryPoints to zero or more')
check(cfg.waves.length > 0, 'At least one wave is needed')
for (const wave of cfg.waves) {
  check(wave.seconds > 0 && wave.packs.length > 0 && wave.packs.every(p => /^[csr]+$/.test(p)), 'Check wave length and pack letters')
}
for (const options of cfg.upgrades) {
  check(options.length === 2, 'Use two cards per choice')
  for (const card of options) {
    check(['heart','twin','rapid','charge'].includes(card.id), 'Check perk ' + card.label)
    check(['heart','bullet','gun','bolt'].includes(card.icon), 'Check icon ' + card.icon)
  }
}
for (const [k,v] of Object.entries(cfg.palette)) check(/^#[0-9a-f]{6}$/i.test(v), 'Use #RRGGBB for ' + k)
check(Number.isInteger(cfg.tuning.hearts) && cfg.tuning.hearts > 0, 'Hearts must be positive whole numbers')
check(cfg.tuning.fireRate > 0 && cfg.tuning.speed > 0 && cfg.twist.hitsToCharge > 0, 'Check rates and charge threshold')

const arena = (w = 1280, h = 720) => new Arena(cfg, w, h, () => .35)
const rest = { x: 0, y: 0 }
const test = arena()
test.step(rest)
check(test.ticks === 0, 'Idle preview advanced')
test.started = true
test.step({ x: 1, y: 0 })
check(test.hero.x > 640, 'Movement took more than one tick')
test.hero.cooldown = 6
test.hero.charge = cfg.twist.hitsToCharge
test.step({ x: 1, y: 0, dash: true })
for (let i = 0; i < 5; i++) test.step(rest)
check(test.hero.dashCount === 1 && test.hero.powered && !test.charged, 'Early dash failed to spend a charge')
test.hurt('claw', test.hero)
check(test.hero.hp === cfg.tuning.hearts, 'Dash failed to block damage')

// Two incoming shots in the same dash give one reward and two outgoing shots.
for (const reflect of [true, false]) {
  const volley = arena()
  volley.config = { ...cfg, twist: { ...cfg.twist, reflect } }
  volley.bots.length = 0
  volley.started = true
  for (let i = 0; i < 2; i++) volley.projectile(volley.hero, Math.PI, 100, 1, 0, 'sting')
  volley.step({ x: 1, y: 0, dash: true })
  check(volley.parries === Number(reflect), 'Unexpected parry count')
  check(volley.score === (reflect ? cfg.twist.parryPoints : 0), 'Incorrect parry bonus')
  check(volley.shots.length === (reflect ? 2 : 0) && volley.shots.every(s => !s.enemy), 'Failed to reflect the volley')
}

// Feed the same fixed-step moves in different display-frame batches. Skip each intermission after half a second.
function exercise(fps: number, w: number, h: number, move: boolean) {
  const g = arena(w, h)
  const events: string[] = []
  g.started = true
  const duration = cfg.waves.reduce((s, v) => s + v.seconds + 2, cfg.goal.bossSeconds) + 10
  for (let frame = 1; frame <= fps * duration && !g.ended; frame++) {
    while (g.ticks < Math.floor(frame * HZ / fps) && !g.ended) {
      if (g.phase === 'choice' && g.time === 30) g.choose(0)
      const k = Math.floor(g.ticks / 87) % 4
      g.step(move ? { x: [1,0,-1,0][k], y: [0,1,0,-1][k], dash: g.ticks % 193 === 72 } : rest)
      for (const e of g.signals) {
        if (['clear','alarm','break','lost','won'].includes(e.cue)) events.push(e.cue + '@' + g.ticks)
      }
      g.signals.length = 0
    }
  }
  check(g.ended, 'Run failed to finish')
  return [events.join(' '), g.score, g.hero.hp, g.hero.dashCount].join(' / ')
}

for (const [w,h] of [[1280,720],[720,1280]]) {
  for (const moving of [false,true]) {
    const result = exercise(60, w, h, moving)
    for (const fps of [30,120]) check(exercise(fps, w, h, moving) === result, 'Different result at ' + fps + ' fps')
    console.log(w + '×' + h, moving ? 'moving' : 'still', result)
  }
}
console.log('Simulation checks passed')
