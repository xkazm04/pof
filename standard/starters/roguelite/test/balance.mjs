// Run with Node 24+. Try a small sample while editing theme.json or pass
// 100 for the original 2,700-run pacing check. No renderer or wall clock.
import { Run } from '../run.ts'
import { rooms } from '../rules.ts'

const samples = Number(process.argv[2] ?? 10)
if (!Number.isInteger(samples) || samples < 1) throw Error('Pass a positive number of runs per path')

function simulate(seed, policy, picks, dash) {
  // A local, repeatable random stream so consecutive balance passes agree.
  const g = new Run(() => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  for (let frame = 0; frame < 60 * 200; frame++) {
    const t = frame / 60
    const input = { x: 0, y: 0, dash: dash && frame % 115 === 0 }
    if (policy === 0) {
      // Walk a rectangle.
      const k = t % 6
      if (k < 1.6) input.x = 1
      else if (k < 3) input.y = 1
      else if (k < 4.6) input.x = -1
      else input.y = -1
    } else if (policy === 1) {
      input.x = Math.cos(t * 1.35)
      input.y = Math.sin(t * 1.35)
    } else {
      input.x = t % 6 < 3 ? 1 : -1
    }
    if (g.mode === 'choose' && g.age >= 2) g.choose(picks[g.stage] ?? 0)
    g.tick(input)
    g.events.length = 0
    if (g.mode === 'loss' || g.mode === 'win') return { result: g.mode, seconds: Math.round(t) }
  }
  return { result: 'timeout', seconds: 200 }
}

const times = []
let seed = 17, losses = 0, timeouts = 0
const depth = Math.min(3, rooms.length)
for (let plan = 0; plan < 3 ** depth; plan++) {
  const picks = Array.from({ length: depth }, (_, i) => Math.floor(plan / 3 ** i) % 3)
  const wins = []
  for (let i = 0; i < samples; i++) {
    seed += 9193
    const run = simulate(seed, i % 3, picks, i % 2 === 0)
    if (run.result === 'win') wins.push(run.seconds)
    else if (run.result === 'loss') losses++
    else timeouts++
  }
  times.push(...wins)
  const path = picks.map(n => n + 1).join(' → ')
  const average = wins.length ? Math.round(wins.reduce((a, b) => a + b) / wins.length) + 's average' : ''
  console.log(path, '   ', wins.length + '/' + samples, 'wins', average)
}

times.sort((a, b) => a - b)
console.log({
  wins: times.length, losses, timeouts,
  medianSeconds: times[Math.floor(times.length / 2)],
  p95Seconds: times[Math.floor(times.length * 0.95)],
  under60: times.filter(t => t < 60).length,
  over120: times.filter(t => t > 120).length,
})
