import {
  chooseOnWalk, follow, hereOf, historyOf, offered, takenOn,
  type Choice, type Game, type Walk,
} from '@pof-std/story-engine'

// Only the engine resolves decisions, the test and the lights-out route.
export function take(game: Game, walk: Walk, choice: Choice) {
  let next = chooseOnWalk(game, walk, choice.id)
  for (let i = 0; i < game.screens.length; i++) {
    const routed = follow(game, next)
    if (routed === next) return next
    next = routed
  }
  throw Error('A loop of automatic routes has no playable exit.')
}

export function read(game: Game, walk: Walk) {
  const { screen: id, flags } = hereOf(walk)!
  const screen = game.screens.find(s => s.id === id)!
  const choices = offered(screen, flags, takenOn(walk))
  const history = historyOf(game, { walk, line: screen.lines.length, future: [] })
  const lines = history.flatMap(h => h.kind === 'line' && h.step === walk.length - 1 ? [h.text] : [])
  const actions = history.flatMap(h => h.kind === 'choice' ? [h] : [])
  return { screen, flags, light: Number(flags.light), choices, lines, actions }
}

export function lightDelta(c: Choice, light: number, max: number) {
  const change = c.sets?.find(s => s.flag === 'light')
  return Math.min(max - light, Number(change?.value ?? 0))
}
