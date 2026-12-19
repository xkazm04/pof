// Run from the workspace as described in NOTES.md. No test framework required.
import { chooseOnWalk, follow, hereOf, historyOf, offered, startWalk, validateGame, type Walk } from '@pof-std/story-engine'
import { searchGameReadings } from '@pof-std/story-engine/gameSearch'
import { buildWeek, days, people, type Theme } from './story.ts'
import theme from './theme.json' with { type: 'json' }

function check(ok: unknown, detail: unknown): asserts ok {
  if (!ok) throw new Error(JSON.stringify(detail))
}

function verify(t: Theme) {
  const { game, stage } = buildWeek(t)
  const findings = validateGame(game)
  check(!findings.length, findings)
  const result = searchGameReadings(game, { maxStates: 50_000 })
  const { complete, stuck, unreached, neverOffered, readings } = result
  check(complete, 'Incomplete search. Reachability is unknown.')
  check(![stuck, unreached, neverOffered, readings.redone, readings.echoes].some(a => a.length), result)
  const endings: Record<string, number> = {}

  // Visit every complete sequence as well as the engine's distinct states. Check what
  // a reader actually sees, including flags that only change a line of dialogue.
  function visit(walk: Walk) {
    const { screen: id, flags } = hereOf(walk)!
    const screen = game.screens.find(s => s.id === id)!
    const day = stage[id].day
    const prev = walk.at(-2)
    if (prev) check([0,1].includes(day - stage[prev.screen].day), walk)
    const page = historyOf(game, { walk, line: Infinity, future: [] })
      .filter(h => h.kind === 'line' && h.step === walk.length - 1)
    check(page.length >= 1 && page.length <= 2, { id, flags, page })
    for (const p of people) check(Number(flags[p]) >= 0 && Number(flags[p]) <= t.tuning.hearts, flags)
    if (screen.ending) {
      check(day === days.length - 1 && stage[id].keepsake, id)
      const person = stage[id].cast
      if (person === 'both') {
        check(t.twist.groupCall && people.every(p => Number(flags[p]) >= t.tuning.groupHearts), flags)
      } else {
        check((screen.ending.kind === 'good') === (flags[person] === t.tuning.hearts), { id, flags })
      }
      endings[id] = (endings[id] ?? 0) + 1
      return
    }
    const options = offered(screen, flags)
    const children = options.length ? options.map(c => chooseOnWalk(game, walk, c.id)) : [follow(game, walk)]
    for (const next of children) {
      check(next !== walk && next.length <= game.screens.length, id)
      visit(next)
    }
  }
  visit(startWalk(game)!)
  check(Object.keys(endings).length === game.screens.filter(s => s.ending).length, endings)
  return { screens: game.screens.length, states: result.states, endings }
}

console.log('Active theme', verify(theme))
console.log('No bonuses', verify({
  ...theme, tuning: { ...theme.tuning, hearts: 5, startingHearts: 1, rainBonus: 0 },
  twist: { fridayEncore: false, groupCall: false },
}))
console.log('Harder date', verify({
  ...theme, tuning: { ...theme.tuning, hearts: 6, startingHearts: 1, memoryBonus: 2, rainBonus: 1, groupHearts: 4 },
  twist: { fridayEncore: true, groupCall: true },
}))
