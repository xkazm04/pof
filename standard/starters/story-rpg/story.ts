import type { Choice, Game, Line, Screen } from '@pof-std/story-engine'
import type theme from './theme.json'

export type Theme = typeof theme
export const sparkCount = (n: number) => `${n} ${n === 1 ? 'spark' : 'sparks'}`

type Condition = NonNullable<Choice['when']>
type Change = NonNullable<Choice['sets']>[number]
type Passage = [text: string, when?: Condition]
type Road = [choice: Choice, icon: string, detail: string]

const is = (flag: string, value: string): Condition => ({ flag, op: 'eq', value })
const all = (...rules: Condition[]): Condition => ({ all: rules })
const any = (...rules: Condition[]): Condition => ({ any: rules })
const not = (rule: Condition): Condition => ({ not: rule })
const enough = (amount: number): Condition => ({ flag: 'sparks', op: 'gt', value: amount - 1 })
const short = (amount: number): Condition => ({ flag: 'sparks', op: 'lt', value: amount })
const set = (flag: string, value: string): Change => ({ flag, op: 'set', value })
const add = (value: number): Change => ({ flag: 'sparks', op: 'add', value })

// Keep the picture and the short hint beside each choice, outside the strict engine document.
function road(id: string, label: string, icon: string, detail: string, to: string,
              sets: Change[] = [], when?: Condition, closedNote?: string): Road {
  const gate = closedNote ? { closed: 'lock', closedNote } as const : { closed: 'hide' } as const
  return [{ id, label, to, sets, ...(when && { when, ...gate }) }, icon, detail]
}

export function buildStory(config: Theme) {
  const { names, goal, tuning: t, twist } = config
  const { hero, fox, owl, ferry } = names
  const withFox = is('fox', 'party')
  const bell = is('fox', 'bell')
  const withOwl = is('owl', 'party')
  const map = is('owl', 'map')
  const trio = all(withFox, withOwl)
  const prism = is('mine', 'prism')
  const glass = all(prism, { flag: 'crossing', op: 'ne', value: 'shattered' })
  const rescue = any(bell, is('camp', 'signal'), is('crossing', 'buoys'))
  const lastOffer = all(
    short(t.soloCost),
    any(not(withFox), not(withOwl), short(t.sharedCost)),
    any(not(prism), is('crossing', 'shattered'), trio, short(t.prismCost)),
  )
  const cues = new Map<string, { icon: string, detail: string }>()
  const locations = new Map<string, Game['locations'][number]>()

  function scene(id: string, locationId: string, title: string, passages: Passage[], roads: Road[],
                 extra: Partial<Screen> = {}): Screen {
    const lines: Line[] = passages.map(([text, when], i) => ({
      id: id + '-line-' + i, roleId: 'narrator', text, takes: [], ...(when && { when }),
    }))
    locations.set(locationId, { id: locationId, name: locationId, card: title })
    for (const [choice, icon, detail] of roads) cues.set(choice.id, { icon, detail })
    return {
      id, title, locationId, happens: title, roleIds: ['hero', 'fox', 'owl'], lines,
      choices: roads.map(([choice]) => choice), ...extra,
    }
  }

  function ending(id: string, kind: 'good' | 'bad' | 'neutral', title: string, art: string, lines: Passage[]) {
    return scene(id, art, title, lines, [], { ending: { kind, name: title } })
  }

  const fare = t.foxCost === 1 ? 'One spark' : sparkCount(t.foxCost)
  const opening = scene('s-1', 'pass', 'A Fox at Dusk', [
    [goal.opening],
    [t.foxCost ? `“${fare} for a guide,” says ${fox}, the fox. “Or you can borrow my bell.”`
      : `“I’ll show you the way,” says ${fox}, the fox. “Or you can borrow my bell.”`],
  ], [
    road('share', t.foxCost === 1 ? 'Share a spark' : `Invite ${fox}`, 'flame', `${fox} joins`, 's-2',
      [set('fox', 'party'), add(-t.foxCost)], enough(t.foxCost), 'Your wick is too dim'),
    road('bell', 'Borrow the bell', 'bell', 'Call for help later', 's-2', [set('fox', 'bell')]),
    road('alone', 'Travel alone', 'boot', 'Gather embers', 's-2', [set('fox', 'woods'), add(t.forage)]),
  ], { sets: [{ flag: 'sparks', op: 'set', value: t.startingSparks }] })

  // The price of lighting the beacon depends on who is still here.
  const endings = [
    ending('s-8', 'good', 'Three Keepers', 'beacon', [
      [`${fox} touches her tail to your wick. ${owl} catches the flame on his shield.`],
      [twist.curse
        ? `The spell breaks. From the ${ferry}, his sister flashes a mirror back at him.`
        : `The ${ferry} follows three ribbons of light all the way to the quay.`],
    ]),
    ending('s-9', 'good', twist.curse ? twist.transformed : twist.released, 'beacon', [
      [twist.curse
        ? `The ${ferry} clears the rocks. Your hood twitches. Two long ears poke through.`
        : `The ${ferry} clears the rocks. The harbor names you keeper of the tower.`],
      [twist.curse ? `“Those suit you, ${hero},” says ${fox}, trying terribly hard not to laugh.`
        : `${fox} reserves the warmest brick by the fire.`, withFox],
      [twist.curse ? `${owl} salutes you with a carrot. “For distinguished service.”`
        : `${owl} offers you his shield. His sister has made it home.`, all(not(withFox), withOwl)],
      [twist.curse ? `Each dusk, a hare in a traveling cloak lights the way home.`
        : `At dusk the sailors look up for the first flash of your lantern.`, all(not(withFox), not(withOwl))],
    ]),
    ending('s-10', 'good', 'The Glass Sun', 'harbor', [
      [`Your prism splits the beacon’s flame into a hundred tiny suns.`],
      [`The ${ferry} slips into port with a little sunrise caught in each sail.`],
    ]),
    ending('s-11', 'neutral', 'The Long Way Home', 'harbor', [
      [`You ring the borrowed bell. ${fox} races the current, her tail a streak of green.`, bell],
      ['Your line of sparks draws a channel through the fog.', all(not(bell), is('crossing', 'buoys'))],
      ['The helmsman spots the signal you left burning at camp.', all(not(bell), not(is('crossing', 'buoys')))],
      [`The ${ferry} limps home at dawn. The beacon still needs a keeper.`],
    ]),
    ending('s-12', 'bad', 'Lost in the Fog', 'fog', [
      ['Your fading wick barely lights the end of the pier.', short(t.soloCost)],
      ['You keep the sparks and hurry downriver. The pier is empty.', enough(t.soloCost)],
      [`By dawn the current has swept the ${ferry} beyond the last village.`],
    ]),
    ending('s-13', 'neutral', twist.watch, 'beacon', [
      [`You step into the lantern. From inside its glass, you steer the ${ferry} home.`],
      [`Every dusk ${fox} climbs the tower to tell you what the woods smell like.`, withFox],
      [`${owl} brings his sister to meet you. She warms her wings against the glass.`, all(not(withFox), withOwl)],
      [`A hundred winters later, children still wave to you from the deck.`, all(not(withFox), not(withOwl))],
    ]),
  ]

  const bridge = scene('s-2', 'bridge', 'The Bridge Guard', [
    [`${fox} leads you to a rope bridge. A knight shivers in a coat of ice.`, withFox],
    ['Your borrowed bell wakes a knight with frost on his feathers.', bell],
    ['You pocket a coal on the high road. An owl huddles by the bridge.', is('fox', 'woods')],
    [`“Sir ${owl}, at your service. My sister’s on that ferry. Thaw my wings and I’ll come.”`],
  ], [
    road('thaw', 'Warm his wings', 'shield', `${owl} joins`, 's-3',
      [set('owl', 'party'), add(-t.owlCost)], enough(t.owlCost), 'The ice needs more heat'),
    road('map', 'Ask for his map', 'map', 'Find the hidden stairs', 's-3', [set('owl', 'map')]),
  ])

  const mine = scene('s-3', 'mine', 'The Crystal Lake', [
    [`“That shield could light the river,” ${fox} tells ${owl}.`, trio],
    ['“Find me a spark, then.” She sniffs the crystals beside a wind prism.', trio],
    [`${owl} skims the lake. “A pocket full of sparks, or a prism to turn the wind?”`, all(withOwl, not(withFox))],
    [`${owl}’s map marks a seam of fire crystals and a prism that stills the wind.`, map],
    [`${fox} paws at a deep vein. “I can smell the hot ones.”`, all(withFox, map)],
    ['You have time to gather one before the water rises.', not(withFox)],
  ], [
    road('foxfire', `Follow ${fox}`, 'wisp', 'Foxfire', 's-4',
      [set('mine', 'foxfire'), add(t.crystalYield + t.foxBonus)], withFox),
    road('harvest', 'Mine the crystals', 'flame', 'Feed the lantern', 's-4',
      [set('mine', 'crystals'), add(t.crystalYield)], not(withFox)),
    road('prism', 'Take the prism', 'prism', 'Ward off the storm', 's-4', [set('mine', 'prism')]),
  ])

  const camp = scene('s-4', 'camp', 'The Keeper’s Secret', [
    ['Your prism casts a line of writing across the campfire smoke.', prism],
    [`${fox} noses a journal out of the ashes. The clasp is still warm.`, is('mine', 'foxfire')],
    ['By crystal light you read the last page of the keeper’s journal.', is('mine', 'crystals')],
    [twist.curse ? twist.warning : '“Three keepers can coax a flame from fewer sparks. A prism can scatter it for miles.”'],
  ], [
    road('summon', `Call ${fox}`, 'bell', 'Joins you at the gate', 's-5',
      [set('camp', 'called'), set('fox', 'party')], bell),
    road('coals', 'Bank the coals', 'fire', 'Refill your lantern', 's-5',
      [set('camp', 'coals'), add(t.campYield)]),
    road('signal', 'Leave a signal', 'lantern', 'Guide the ferry', 's-5',
      [set('camp', 'signal'), add(-t.signalCost)], all(not(bell), enough(t.signalCost))),
  ])

  const storm = scene('s-5', 'storm', 'The Storm Gate', [
    [`${fox} appears in a flash of green. The bell slips back around her neck.`, is('camp', 'called')],
    ['Warm coals rattle in your lantern as a gale hits the tower steps.', is('camp', 'coals')],
    ['Your signal burns below. The tower shakes as a gale hits the steps.', is('camp', 'signal')],
    [`“I can hold the wind back,” ${owl} calls. “You’ll have to go on without me!”`, withOwl],
    [`The map shows a sheltered stair. The exposed path overlooks the river.`, map],
  ], [
    road('shatter', 'Break the prism', 'prism', 'Shield the whole party', 's-6',
      [set('crossing', 'shattered')], all(prism, withOwl)),
    road('guard', `Post ${owl} here`, 'shield', `${owl} stays behind`, 's-6',
      [set('crossing', 'guard'), set('owl', 'guard')], withOwl),
    road('stairs', 'Take the stairs', 'map', 'Sheltered crossing', 's-6', [set('crossing', 'stairs')], map),
    road('run', 'Run through it', 'boot', 'Stay together', 's-6',
      [set('crossing', 'run'), add(-t.stormCost)], withOwl),
    road('buoys', 'Light the buoys', 'boat', 'Mark the channel', 's-6',
      [set('crossing', 'buoys'), add(-t.buoyCost)], all(map, enough(t.buoyCost))),
  ], { next: [{ id: 'shelter', to: 's-6' }] })

  const summit = scene('s-6', 'beacon', 'The Last Flame', [
    [`${owl} braces his shield below. Only his plume shows through the rain.`, is('crossing', 'guard')],
    ['The prism bursts. In the sudden calm, three shadows climb the steps.', all(is('crossing', 'shattered'), withFox)],
    ['The prism bursts. In the sudden calm, you both slip inside.', all(is('crossing', 'shattered'), not(withFox))],
    ['The hidden stair curls up inside the wall. A ship’s horn cries out below.', is('crossing', 'stairs')],
    ['One by one, little flames mark the shallows in the fog.', is('crossing', 'buoys')],
    [`The wind tears at your wick. ${owl} slams the door behind you.`, is('crossing', 'run')],
    [twist.lastOffer, lastOffer],
    [twist.curse ? 'Three can break the spell. One must wear the shape of a beast.' : 'Three keepers can share the cost of the flame.',
      all(trio, any(enough(t.sharedCost), enough(t.soloCost)))],
    ['Your prism fits the beacon like a key. Its glass can carry the flame for you.',
      all(glass, not(trio), enough(t.prismCost))],
    [twist.curse ? 'Light the beacon alone and the spell will change your shape.' : 'The ferry is nearing the rocks. The beacon needs your flame.',
      all(not(trio), any(not(prism), is('crossing', 'shattered'), short(t.prismCost)), enough(t.soloCost))],
  ], [
    road('together', 'Light it together', 'wisp', twist.curse ? 'Break the spell' : 'Share the flame', 's-8',
      [add(-t.sharedCost)], all(trio, enough(t.sharedCost))),
    road('focus', 'Focus the prism', 'prism', 'Refract the light', 's-10',
      [add(-t.prismCost)], all(glass, not(trio), enough(t.prismCost))),
    road('solo', 'Light it alone', 'flame', twist.curse ? 'Accept the spell' : 'Become keeper', 's-9',
      [add(-t.soloCost)], enough(t.soloCost), `The wick needs ${sparkCount(t.soloCost)}`),
    road('watch', 'Become the flame', 'star', 'Bound forever', 's-13',
      [add(-t.capacity)], lastOffer),
    road('return', 'Return to shore', 'boat', 'Leave the tower dark', 's-7'),
  ])

  // Returning is one input. The ferry's fate is already settled by the player's earlier choices.
  const shore = scene('s-7', 'fog', 'Downriver', [['You hurry downriver.']], [], {
    next: [{ id: 'guided', when: rescue, to: 's-11' }, { id: 'adrift', to: 's-12' }],
  })

  const status = (name: string, ...values: string[]): Game['flags'][number] => ({
    name, type: 'enum', initial: 'none', values: ['none', ...values],
  })
  const game: Game = {
    format: 'pof.decision-game/1', slug: 'story-rpg', title: names.game, concepts: [], start: opening.id,
    flags: [
      { name: 'sparks', type: 'int', min: 0, max: t.capacity, initial: t.startingSparks },
      status('fox', 'party', 'bell', 'woods'), status('owl', 'party', 'map', 'guard'),
      status('mine', 'foxfire', 'crystals', 'prism'), status('camp', 'called', 'coals', 'signal'),
      status('crossing', 'shattered', 'guard', 'stairs', 'run', 'buoys'),
    ],
    roles: [
      { id: 'hero', name: hero, card: names.role },
      { id: 'fox', name: fox, card: 'The fox who can smell fire.' },
      { id: 'owl', name: owl, card: 'An owl knight looking for his sister.' },
    ],
    locations: [...locations.values()],
    screens: [opening, bridge, mine, camp, storm, summit, shore, ...endings],
    createdAt: '2026-12-19T00:00:00Z', updatedAt: '2026-12-19T00:00:00Z',
  }
  return { game, cues }
}
