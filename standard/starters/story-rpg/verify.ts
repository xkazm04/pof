// Optional authoring check. Import this file from the running game frame, never at boot.
import { validateGame, type Walk } from '@pof-std/story-engine'
import theme from './theme.json' with { type: 'json' }
import { createJourney } from './journey.ts'

export function verify(config = theme) {
  const journey = createJourney(config)
  const { game } = journey
  const problems = new Set(validateGame(game).map(f => f.message))
  const outcomes = new Map(journey.endings.map(end => [end.id, { title: end.title, routes: 0, example: '' }]))
  const seen = new Set<string>()
  const used = new Set<string>()
  let routes = 0
  let approaches = 0, canLight = 0
  const forced = new Map<string, string>()

  function visit(walk: Walk, keys: string) {
    // This starter is acyclic and has six decisions. A malformed loop should fail fast.
    if (keys.length > 6) throw Error('More than six decisions on ' + keys)
    const page = journey.page(walk)
    const { screen, lines, sparks, actions } = page
    for (const step of walk) seen.add(step.screen)
    if (!lines.length || lines.some(s => s.includes('undefined'))) problems.add(screen.id + ' missing text')
    if (sparks < 0 || sparks > config.tuning.capacity) problems.add('Sparks outside the lantern on ' + keys)
    const end = outcomes.get(screen.id)
    if (end) {
      if (keys.length !== 6) problems.add('Unexpected ending length on ' + keys)
      if (!end.routes) end.example = keys
      end.routes++
      routes++
      return
    }
    const open = actions.filter(a => !a.locked)
    if (!open.length) problems.add('Stranded on ' + keys)
    if (open.length === 1 && !forced.has(screen.title)) forced.set(screen.title, keys)
    if (screen.id === 's-6') {
      approaches++
      if (open.some(action => ['together', 'solo', 'focus'].includes(action.id))) canLight++
    }
    if (actions.length > 3) problems.add(screen.id + ' has more choices than hotkeys')
    actions.forEach((action, i) => {
      const next = journey.take(walk, action.id)
      if (action.locked) {
        if (next !== walk || !action.detail) problems.add('Broken lock on ' + action.id)
        return
      }
      used.add(action.id)
      if (next === walk) throw Error('Open choice refused on ' + action.id)
      if (next.at(-1)!.flags.sparks !== sparks + action.change) problems.add('Wrong cost on ' + action.id)
      visit(next, keys + String(i + 1))
    })
  }
  visit(journey.start(), '')
  for (const screen of game.screens) {
    if (!seen.has(screen.id)) problems.add('Unreachable screen ' + screen.title)
    for (const { id } of screen.choices) if (!used.has(id)) problems.add('Never open ' + id)
  }
  return {
    routes, endings: [...outcomes.values()], problems: [...problems],
    tower: { approaches, canLight }, singleChoiceExamples: Object.fromEntries(forced),
  }
}
