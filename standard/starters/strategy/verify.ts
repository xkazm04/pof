// Optional, headless regression test. The browser never loads this during play.
import { hereOf, validateGame, type Walk } from '@pof-std/story-engine'
import { decide, inspect, newSeason, resources, type Resource } from './kingdom.ts'
import theme from './theme.json' with { type: 'json' }

function check(ok: unknown, detail: string) {
  if (!ok) throw new Error(detail)
}

// Follow every choice, including the ones that lose immediately. Count a short
// loss with its full probability rather than weighting it as one eight-week run.
export function verify(base = theme) {
  return base.variants.map(({ id }, index) => {
    const season = newSeason(base, index)
    const { game, config, start } = season
    const findings = validateGame(game)
    check(!findings.length, JSON.stringify(findings))
    const { goal, tuning, twist } = config
    const effects: Record<string, Partial<Record<Resource, number>>> = tuning.effects
    const visited = new Set<string>()
    const witnesses: Record<string, string> = {}
    let paths = 0, wins = 0, allLit = 0, odds = 0

    check(resources.every(key => start[0]!.flags[key] === tuning[key]), 'Wrong starting supplies in ' + id)
    function visit(walk: Walk, presses: string, chance: number) {
      const { screen, flags, choices, week, weeks, speech } = inspect(season, walk)
      const place = id + '/' + presses
      visited.add(screen.id)
      check(presses.length <= weeks, 'Loop at ' + place)
      check(speech.length, 'Empty speech at ' + place)
      const counters = resources.map(key => Number(flags[key]))
      check(counters.every(n => Number.isInteger(n) && n >= 0 && n <= tuning.capacity), 'Bounds at ' + place)
      const depleted = Math.min(...counters) < goal.minimum
      check(depleted === (screen.ending?.kind === 'bad'), 'Resource floor at ' + place)
      if (screen.ending) {
        paths++
        check(!choices.length, 'Choice after ending at ' + place)
        witnesses[screen.title] ??= presses
        if (!depleted) {
          check(week === weeks, 'Early victory at ' + place)
          wins++
          odds += chance
          if (counters.every(n => n >= goal.lanternAt)) allLit++
        }
        return
      }
      check(choices.length === 3, 'Expected three decrees at ' + place)
      check(decide(game, walk, 'missing') === walk, 'Invalid choice taken at ' + place)
      choices.forEach(({ id, next, changes, full, danger }, i) => {
        const after = hereOf(next)!
        check(next.length === walk.length + 2, 'Stranded after ' + id)
        visited.add(next[walk.length]!.screen)
        // Check the theme directly as well as the preview. A mistake building
        // the story could otherwise make engine and forecast agree on a bad cost.
        const cost = effects[id]!
        for (const key of resources) {
          const upkeep = key === 'grain' && week >= twist.week ? twist.grainPerWeek : 0
          const amount = Number(flags[key]) + (cost[key] ?? 0) - upkeep
          const expected = Math.min(tuning.capacity, Math.max(0, amount))
          check(after.flags[key] === expected, 'Wrong ' + key + ' after ' + id + ' at ' + place)
          const capped = amount > tuning.capacity && flags[key] === tuning.capacity
          check(full.includes(key) === capped, 'Wrong capacity notice for ' + key + ' after ' + id)
          const delta = changes.find(c => c.key === key)?.value ?? 0
          check(Number(flags[key]) + delta === after.flags[key], 'Bad forecast for ' + id)
        }
        check(danger === resources.some(k => Number(after.flags[k]) < goal.minimum), 'Bad warning for ' + id)
        visit(next, presses + (i + 1), chance / choices.length)
      })
    }

    visit(start, '', 1)
    const missing = game.screens.filter(s => !visited.has(s.id))
    check(!missing.length, 'Unreachable screens in ' + id + ' · ' + missing.map(s => s.title).join(', '))
    check(allLit > 0, 'No route earns all three lanterns in ' + id)
    return { id, paths, wins, allLit, randomWinPercent: +(100 * odds).toFixed(2), witnesses }
  })
}
