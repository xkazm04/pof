import {
  chooseOnWalk, follow, hereOf, historyOf, newGame, offered, parseGame, startWalk, takenOn,
  type Choice, type Flag, type FlagState, type Game, type Route, type Screen, type Walk,
} from '@pof-std/story-engine'
import { petitions, recall } from './petitions.ts'
import theme from './theme.json' with { type: 'json' }

export const resources = ['gold', 'grain', 'trust'] as const
export type Resource = typeof resources[number]
export type Speaker = keyof typeof theme.court
export type Config = typeof theme
export type Season = ReturnType<typeof newSeason>

export function settings(base: Config, index = 0): Config {
  const variant = base.variants[index]
  return {
    ...base,
    tuning: { ...base.tuning, ...variant?.tuning },
    palette: { ...base.palette, ...variant?.palette },
  }
}

export function grainDue({ twist }: Config, week: number) {
  return week >= twist.week ? twist.grainPerWeek : 0
}

const court = { id: 'keep', name: 'The terrace', card: 'The river bends beneath the castle.' }
const at = '2026-12-19T00:00:00Z'

function endings({ game, hero, fox, hare }: Config['names']): Screen[] {
  type Epilogue = string | [text: string, when: ReturnType<typeof recall>][]
  const end = (id: string, title: string, story: Epilogue, good = false): Screen => ({
    id, title, happens: typeof story === 'string' ? story : title, locationId: court.id, roleIds: [], choices: [],
    ending: { kind: good ? 'good' : 'bad', name: title },
    lines: typeof story === 'string'
      ? [{ id: 'coda', roleId: 'narrator', text: story, takes: [] }]
      : story.map(([text, when], i) => ({ id: 'coda-' + i, roleId: 'narrator', text, when, takes: [] })),
  })
  return [
    end('s-91', 'A Crown for Sale', `The guild buys the castle for a purse of copper. At dawn, a clerk asks ${hero} for the keys.`),
    end('s-92', 'The Empty Valley', `${fox} shakes the last flour from her apron. By dusk, the road south is one long line of carts.`),
    end('s-93', 'The People’s Gate', `The guards lay down their pikes. Beneath the arch, the townsfolk elect the first mayor of ${game}.`),
    end('s-94', 'A River of Stars', `A hundred lamps answer yours. ${hare} guides the last boat home between two rows of stars. Lowbank joins ${game} under one crown.`, true),
    end('s-95', 'The Long Table', `The sleds come back carrying whole families. ${hero} takes the doors off the great hall to make a table long enough for everyone.`, true),
    end('s-96', 'The Free Fleet', [
      [`The kits sail home on a mountain of oats. In spring, ${hare} hoists a flag stitched with their tiny paw prints over the new port.`, recall('crossing', 'rescue')],
      [`The bread boats stay lashed together all winter. When the ice breaks, Lowbank elects ${hare} captain by a show of oars.`, recall('crossing', 'flotilla')],
      [`At dawn, ${hare} hands back the seized barges. The sailors vote to stay at ${game} under a flag of their own.`, recall('crossing', 'outpost')],
    ], true),
  ]
}

// A choice spends its resources and records its promise. A short automatic route
// then checks each stock before opening the next petition or a winter ending.
export function newSeason(base = theme, variant = 0) {
  const config = settings(base, variant)
  const { names, tuning, goal } = config
  const story = petitions(names)
  const flags: Flag[] = resources.map(name => ({
    name, type: 'int', min: 0, max: tuning.capacity, initial: tuning[name],
    show: { label: names[name], as: 'count' },
  }))
  const screens = endings(names)
  const wins: Route[] = [
    { id: 'lights', when: recall('crossing', 'lanterns'), to: 's-94' },
    { id: 'table', when: recall('crossing', 'sleds'), to: 's-95' },
    { id: 'fleet', to: 's-96' },
  ]

  story.forEach(({ speaker, title, remember, lines, choices }, i) => {
    const week = i + 1
    if (remember) flags.push({
      name: remember, type: 'enum', initial: 'undecided',
      values: ['undecided', ...choices.map(([id]) => id)],
    })

    const ways: Choice[] = choices.map(([id, label, chronicle, when], j) => {
      const to = 's-' + (100 + week * 10 + j)
      const effect: Partial<Record<Resource, number>> = tuning.effects[id]
      const sets: NonNullable<Choice['sets']>[number][] = []
      const losses: Route[] = []
      for (const flag of resources) {
        const value = (effect[flag] ?? 0) - (flag === 'grain' ? grainDue(config, week) : 0)
        if (value) sets.push({ flag, op: 'add', value })
        if (value < 0) losses.push({
          id: 'lost-' + flag, when: { flag, op: 'lt', value: goal.minimum },
          to: 's-' + (91 + resources.indexOf(flag)),
        })
      }
      if (remember) sets.push({ flag: remember, op: 'set', value: id })
      screens.push({
        id: to, title: label, roleIds: [], locationId: court.id, happens: chronicle,
        lines: [], choices: [],
        next: [...losses, ...(week === story.length ? wins : [{ id: 'next', to: 's-' + (week + 1) }])],
      })
      return { id, label, to, sets, ...(when && { when, closed: 'hide' as const }) }
    })
    screens.push({
      id: 's-' + week, title, roleIds: [speaker], locationId: court.id, happens: title,
      lines: lines.map(([text, when], j) => ({
        id: 'line-' + j, roleId: speaker, text, takes: [], ...(when && { when }),
      })),
      choices: ways,
    })
  })

  const parsed = parseGame({
    ...newGame('strategy', names.game, at), flags, start: 's-1', locations: [court], screens,
    roles: Object.entries(config.court).map(([id, role]) => ({ id, name: names[id as Speaker], card: role.office })),
    mechanics: { counters: { notices: true } },
  })
  if (!parsed.ok) throw new Error(parsed.error.message)
  const game = parsed.value
  return { config, game, weeks: story.length, start: startWalk(game)! }
}

export function decide(game: Game, walk: Walk, id: string): Walk {
  const chosen = chooseOnWalk(game, walk, id)
  return chosen === walk ? walk : follow(game, chosen)
}

export function changes(before: FlagState, after: FlagState) {
  return resources.map(key => ({ key, value: Number(after[key]) - Number(before[key]) }))
    .filter(change => change.value !== 0)
    .sort((a, b) => a.value - b.value)
}

// Ask the engine to try the actual choice. The forecast includes bounds, frost
// and ending conditions without maintaining another copy of the economic rules.
export function inspect(season: Season, walk: Walk) {
  const { game, weeks } = season
  const step = hereOf(walk)!
  const screen = game.screens.find(s => s.id === step.screen)!
  const week = screen.ending ? (walk.length - 1) / 2 : (walk.length + 1) / 2
  const history = historyOf(game, { walk, line: screen.lines.length, future: [] })
  const speech = history.flatMap(h => h.kind === 'line' && h.step === walk.length - 1 ? [h.text] : []).join(' ')
  const choices = offered(screen, step.flags, takenOn(walk)).map(({ id, label, sets }) => {
    const next = decide(game, walk, id)
    const then = hereOf(next)!
    const outcome = game.screens.find(s => s.id === then.screen)?.ending
    const full = resources.filter(key => step.flags[key] === season.config.tuning.capacity &&
      sets?.some(write => write.flag === key && write.op === 'add' && Number(write.value) > 0))
    return { id, label, next, changes: changes(step.flags, then.flags), full, danger: outcome?.kind === 'bad' }
  })
  return { screen, week, weeks, speech, choices, flags: step.flags, speaker: screen.roleIds[0] as Speaker | undefined }
}
