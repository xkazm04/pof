// Run with Node 24. No browser, test framework or engine installation needed.
import { banks, gate, lamps, winds } from '../level.ts'
import { Run, RETURN_FRAMES, type Controls } from '../run.ts'
import { themeFor, variants, type Theme } from '../theme.ts'

function check(condition: boolean, message: string) {
  if (!condition) throw Error(message)
}

const still: Controls = { direction: 0, held: false, jump: false, dash: false }
const right: Controls = { ...still, direction: 1 }

function advance(r: Run, frames: number, input = still) {
  for (let i = 0; i < frames; i++) r.step(input)
}

function movement() {
  const run = new Run(themeFor())
  advance(run, 600)
  check(run.elapsed === 0, 'clock started before the first move')
  run.step({ ...right, jump: true, held: true })
  check(run.vx > 0 && run.vy < 0 && run.bank === -1, 'input was delayed')
  run.step({ ...still, dash: true })
  check(!run.canDash && run.dash > 0, 'dash did not spend the charge')
  const last = run.lastDash
  advance(run, 27, { ...still, direction: -1 })
  run.step({ ...still, dash: true })
  check(run.lastDash === last, 'dash refilled without landing')

  const late = new Run(themeFor())
  while (late.bank === 0 && late.tick < 120) late.step(right)
  advance(late, 2, right)
  late.step({ ...right, jump: true, held: true })
  check(late.vy < 0, 'lost the grace jump')
  const initialJump = late.lastJump
  for (let i = 0; i < 80 && late.lastJump === initialJump; i++) {
    const justAbove = late.vy > 0 && banks[1].y - late.y < 24
    late.step({ ...right, held: true, jump: justAbove && !late.jumpBuffer })
  }
  check(late.lastJump !== initialJump, 'early jump was dropped on landing')

  const tap = new Run(themeFor())
  advance(tap, 46, right)
  tap.step({ ...right, held: true, jump: true })
  advance(tap, 6, { ...right, held: true })
  advance(tap, 39, right)
  check(tap.bank === 1, 'a brief press near the edge should clear the first climb')
}

function failure() {
  const practice = themeFor()
  practice.tuning.hearts = 2
  const fall = new Run(practice)
  while (fall.phase === 'playing' && fall.tick < 180) {
    fall.step({ ...right, jump: fall.y > 670 })
  }
  check(fall.reason === 'fall', 'ran across the first gap')
  advance(fall, RETURN_FRAMES)
  check(fall.bank === 0 && !fall.vy && fall.hearts === fall.theme.tuning.hearts - 1, 'return carried a stale jump')
  advance(fall, 1300, right)
  check(fall.phase === 'lost' && fall.hearts === 0, 'last heart should end the run')

  const timeout = new Run(themeFor())
  timeout.step(right)
  advance(timeout, Math.ceil(timeout.theme.tuning.seconds * 60))
  check(timeout.phase === 'lost' && timeout.reason === 'time', 'timer did not end the run')
}

function pickups() {
  const theme = themeFor()
  theme.tuning.hearts = 2
  theme.twist.healEvery = 3
  theme.twist.flamesRefillDash = true
  const run = new Run(theme)
  // Spend one heart. Jump through the first arc, dashing before the first pickup.
  while (run.phase === 'playing' && run.tick < 180) run.step(right)
  advance(run, RETURN_FRAMES)
  advance(run, 45, right)
  for (let i = 0; i < 43; i++) {
    run.step({ ...right, jump: i === 0, held: true, dash: i === 17 })
  }
  check(run.score === 3 && run.hearts === theme.tuning.hearts, 'no healing after a pickup streak')
  check(run.canDash && run.bank === -1, 'midair dash refill')
}

// Play through ordinary inputs only. The printed trace also drives tools/shot.mjs.
function cross(theme: Theme, route: 'dash' | 'jump' = 'dash') {
  const r = new Run(theme)
  const keys: string[] = []
  let jumped = -60, dashAt = -1, windCount = 0
  while (!r.finished && r.tick < 12000) {
    const b = banks[r.bank], next = banks[r.bank + 1]
    let jump = false, dash = false
    if (b) {
      const remaining = b.right - r.x
      if (next?.kind === 'wind') {
        if (remaining < 144 && r.canDash) dash = true
      } else if (next && remaining <= (next.gap > 250 ? 57 : 19) && !r.dash) {
        jump = true
        if (next.gap > 250) dashAt = r.tick + 21
      }
      const ahead = b.middle - r.x
      if ((b.kind === 'mask' || b.kind === 'thorns') && ahead > 0 && ahead < 145 && r.canDash) {
        if (route === 'jump') jump = true
        else dash = true
      }
    }
    const at = (0.5 + r.tick / 60).toFixed(3)
    if (r.tick === dashAt) dash = true
    if (jump) {
      jumped = r.tick
      keys.push('Space@' + at + ':0.43')
    }
    if (dash) keys.push('ShiftLeft@' + at + ':0.11')
    const flying = !!r.wind
    r.step({ direction: 1, jump, held: r.tick - jumped < 26, dash })
    if (!flying && r.wind) windCount++
    check(r.phase !== 'returning', theme.label + ' hit ' + r.reason + ' near ' + Math.round(r.x))
  }
  const sealed = r.score < theme.tuning.requiredFlames
  const expected = sealed ? r.phase === 'lost' && r.reason === 'flames' : r.phase === 'won'
  check(r.x === gate.x && expected, theme.label + ' finish failed with ' + r.reason)
  check(r.checkpoint === lamps.length - 1 && windCount === winds.length, 'missed a lamp or wind')
  const duration = r.elapsed / 60
  console.log(theme.label, route, duration.toFixed(2) + 's', r.score, 'pickups', r.phase)
  const trace = ['ArrowRight@0.500:' + (duration + 0.58).toFixed(2), ...keys].join(',')
  return { score: r.score, won: r.phase === 'won', trace }
}

movement()
failure()
pickups()
const direct = cross(themeFor())
const high = cross(themeFor(), 'jump')
check(direct.won || high.won, 'Neither route met the goal. Check tuning.requiredFlames.')
console.log(direct.won ? direct.trace : high.trace)
for (const v of variants) if (v.id !== themeFor().id) cross(themeFor(v.id))

const custom = themeFor()
custom.label = 'Pickup goal'
custom.tuning.requiredFlames = direct.score
cross(custom)
custom.tuning.requiredFlames++
cross(custom)
