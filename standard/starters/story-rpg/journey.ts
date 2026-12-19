import {
  chooseOnWalk, follow, hereOf, historyOf, offered, parseGame, startWalk, takenOn,
  type FlagState, type Game, type Screen, type Walk,
} from '@pof-std/story-engine'
import { buildStory, type Theme } from './story.ts'

export type Cue = {
  id: string, label: string, icon: string, detail: string, change: number, locked: boolean
}

export function readLines(game: Game, walk: Walk) {
  // A page shows every spoken line together. Let the engine evaluate all conditional lines.
  return historyOf(game, { walk, line: Infinity, future: [] })
    .flatMap(item => item.kind === 'line' && item.step === walk.length - 1 ? [item.text] : [])
}

export function party(flags: FlagState) {
  return (['fox', 'owl'] as const).filter(role => flags[role] === 'party')
}

export function createJourney(config: Theme) {
  const built = buildStory(config)
  const parsed = parseGame(built.game)
  if (!parsed.ok) throw parsed.error
  const game = parsed.value
  const screens = new Map(game.screens.map(s => [s.id, s]))
  const endings = game.screens.filter(s => s.ending)
  const start = () => startWalk(game)!
  const screenAt = (walk: Walk): Screen => screens.get(hereOf(walk)!.screen)!

  function take(walk: Walk, id: string) {
    const next = chooseOnWalk(game, walk, id)
    // The descent has no new decision. Its two engine routes read the rescue flags.
    return next !== walk && screenAt(next).id === 's-7' ? follow(game, next) : next
  }

  function page(walk: Walk) {
    const screen = screenAt(walk)
    const flags = hereOf(walk)!.flags
    const sparks = Number(flags.sparks)
    const choices = offered(screen, flags, takenOn(walk))
    const actions: Cue[] = []
    for (const choice of screen.choices) {
      const locked = !choices.includes(choice)
      if (locked && choice.closed !== 'lock') continue
      const { icon, detail } = built.cues.get(choice.id)!
      const next = take(walk, choice.id)
      const delta = Number(hereOf(next)!.flags.sparks) - sparks
      const add = choice.sets?.find(s => s.flag === 'sparks' && s.op === 'add')
      const cue = { id: choice.id, label: choice.label, icon, detail, change: delta, locked }
      if (locked) cue.detail = choice.closedNote!
      if (choice.id === 'prism' && flags.owl === 'map') cue.detail = 'Focus the beacon'
      if (add && !delta && !locked && Number(add.value) > 0) cue.detail = 'Lantern full'
      if (choice.id === 'return' && screenAt(next).ending?.kind === 'neutral') {
        cue.label = flags.fox === 'bell' ? 'Ring the bell' : 'Trust the signal'
        cue.detail = 'Guide them from shore'
        cue.icon = flags.fox === 'bell' ? 'bell' : 'boat'
      }
      actions.push(cue)
    }
    const chapter = Math.min(6, walk.length)
    const lines = readLines(game, walk)
    const pack = {
      bell: flags.fox === 'bell',
      map: flags.owl === 'map',
      prism: flags.mine === 'prism' && flags.crossing !== 'shattered' && screen.id !== 's-10',
    }
    return { screen, chapter, flags, sparks, lines, actions, members: party(flags), pack, walk }
  }

  return { game, endings, start, screenAt, take, page }
}

export type Journey = ReturnType<typeof createJourney>
export type Page = ReturnType<Journey['page']>
