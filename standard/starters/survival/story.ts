import {
  chooseOnWalk, follow, hereOf, historyOf, NARRATOR, offered, parseGame, startWalk,
  type Choice, type Flag, type Game, type Line, type Route, type Screen, type Walk,
} from '@pof-std/story-engine'
import { chapters, took, type Item, type Passage } from './chapters.ts'
import { personalize, resources, type Theme } from './theme.ts'

type Outcome = { key: string, title: string, art: string, lines: Passage[] }

// Ending order matches the resource checks, then the three ways home.
const outcomes: Outcome[] = [
  { key: 'hunger', title: 'The Empty Pot', art: 'empty', lines: [
    '{cook} scrapes the pot a third time. You vote to risk the buried pass. Somewhere down there is a kitchen.',
  ] },
  { key: 'cold', title: 'The Last Ember', art: 'ember', lines: [
    'The wind takes your last match. “Squeeze my hand,” says {scout}. You think you do.',
  ] },
  { key: 'split', title: 'Separate Tracks', art: 'lost', lines: [
    '“I can’t wait any longer.” {scout} heads down the pass alone. By the time you shoulder your pack, the tracks are gone.',
  ] },
  { key: 'together', title: 'Room for One More', art: 'home', lines: [
    'The driver climbs aboard on your arm. “Four seats,” says the pilot. {dog} hops into her lap. “All right, five.”',
  ] },
  { key: 'search', title: 'A Second Flight', art: 'return', lines: [
    'You mark the ravine on the pilot’s chart. On her second flight, her searchlight catches a lantern and your food pack.',
  ] },
  { key: 'crew', title: 'Three Aboard', art: 'flight', lines: [
    '{cook} cries when the skis lift off. Three of you made it out. Below, the driver’s tracks disappear into the pines.',
  ] },
]
const exits: Route[] = resources.map((flag, i) => ({
  id: flag, to: 's-' + (91 + i), when: { flag, op: 'eq', value: 0 },
}))
const finalExits: Route[] = [
  { id: 'together', to: 's-94', when: { any: [took('sled', 'follow'), took('sled', 'track')] } },
  { id: 'search', to: 's-95', when: took('sled', 'leave') },
  { id: 'crew', to: 's-96' },
]

export type Story = {
  game: Game
  items: Map<string, Item>
  art: Map<string, string>
}

export function buildStory(theme: Theme): Story {
  const { names, tuning } = theme
  const days = chapters(theme)
  const screens: Screen[] = []
  const items = new Map<string, Item>()
  const art = new Map<string, string>()
  const flags: Flag[] = resources.map(name => ({
    name, type: 'int', initial: tuning[name], min: 0, max: tuning.capacity,
    show: { label: names[name], as: 'lamps' },
  }))
  const linesFor = (passages: Passage[]): Line[] => passages.map((p, index) => {
    const [when, text] = typeof p === 'string' ? [undefined, p] : p
    return { id: 'l' + index, roleId: NARRATOR, text: personalize(text, theme), takes: [], ...(when && { when }) }
  })

  days.forEach(({ place, title, lines, actions }, i) => {
    const id = 's-' + (i + 1)
    const check = 's-' + (51 + i)
    art.set(place, place)
    const remember = ['dawn', 'hearth', 'cache', 'visitor', 'sled', 'river', 'ridge'].includes(place)
      || (place === 'blizzard' && theme.goal.days === 5)
    if (remember) flags.push({ name: place, type: 'enum', initial: 'none', values: ['none', ...actions.map(a => a.id)] })

    const choices: Choice[] = actions.map(action => {
      items.set(place + '/' + action.id, action.item)
      const changes = Object.entries(action.effects).map(([flag, value]) => ({ flag, op: 'add' as const, value }))
      return {
        id: action.id, label: personalize(action.label, theme), to: check,
        ...(action.when && { when: action.when, closed: 'hide' }),
        sets: remember ? [...changes, { flag: place, op: 'set', value: action.id }] : changes,
      }
    })
    // Only the river uses three pairs of conditional offers. A fallback also
    // keeps the graph traversable if someone changes those guards later.
    const fallback = choices.every(c => c.when) ? { next: [{ id: 'wait', to: check }] } : {}
    screens.push({
      id, title, happens: title, locationId: place, roleIds: ['hero', 'cook', 'scout'],
      lines: linesFor(lines), choices, ...fallback,
    })
    // One route after each choice checks the new, bounded values. No time
    // advances and no supplies are spent outside the story document.
    const next = i + 1 === days.length ? finalExits : [{ id: 'continue', to: 's-' + (i + 2) }]
    screens.push({
      id: check, title: 'Check supplies', happens: '', locationId: place,
      roleIds: [], lines: [], choices: [], next: [...exits, ...next],
    })
  })

  outcomes.forEach(({ key, title, art: picture, lines }, i) => {
    art.set(key, picture)
    screens.push({
      id: 's-' + (91 + i), title, happens: title, locationId: key, roleIds: ['hero'],
      lines: linesFor(lines), choices: [], ending: { kind: i < 3 ? 'bad' : 'good', name: title },
    })
  })

  const stamp = '2026-12-19T00:00:00Z'
  const result = parseGame({
    format: 'pof.decision-game/1', slug: 'survival', title: names.game, start: 's-1', concepts: [],
    screens, flags, mechanics: { counters: { notices: true } }, createdAt: stamp, updatedAt: stamp,
    roles: [
      { id: 'hero', name: names.hero, card: names.role },
      { id: 'cook', name: names.cook, card: 'The cook, an old man in a mustard cap.' },
      { id: 'scout', name: names.scout, card: 'A scout with a teal watch cap.' },
    ],
    locations: [...art].map(([id, name]) => ({ id, name, card: name })),
  })
  if (!result.ok) throw result.error
  return { game: result.value, items, art }
}

export const begin = (game: Game) => startWalk(game)!
export function decide(game: Game, walk: Walk, id: string): Walk {
  const chosen = chooseOnWalk(game, walk, id)
  return chosen === walk ? walk : follow(game, chosen)
}

export function readScene({ game, items, art }: Story, walk: Walk) {
  const here = hereOf(walk)!
  const screen = game.screens.find(s => s.id === here.screen)!
  const place = screen.locationId
  const history = historyOf(game, { walk, line: screen.lines.length, future: [] })
  const text = history.flatMap(h => h.kind === 'line' && h.step === walk.length - 1 ? [h.text] : []).join(' ')
  const choices = offered(screen, here.flags).map(c => {
    const next = decide(game, walk, c.id)
    const after = hereOf(next)!.flags
    const changes = resources.flatMap(key => c.sets?.some(s => s.flag === key && s.value !== 0)
      ? [{ key, delta: Number(after[key]) - Number(here.flags[key]), empty: after[key] === 0 }] : [])
    changes.sort((a, b) => b.delta - a.delta)
    return { id: c.id, label: c.label, item: items.get(place + '/' + c.id)!, changes }
  })
  const turn = Math.max(0, (walk.length - 1) / 2 - (screen.ending ? 1 : 0))
  return {
    place, title: screen.title, text, history, choices, flags: here.flags, image: art.get(place)!,
    ending: screen.ending?.kind, day: Math.floor(turn / 2) + 1, night: turn % 2 === 1,
  }
}
export type Scene = ReturnType<typeof readScene>
