import {
  NARRATOR, parseGame, validateGame,
  type Choice, type Flag, type Game, type Line, type Screen,
} from '@pof-std/story-engine'
import type theme from './theme.json'

export type Theme = typeof theme
type Condition = NonNullable<Choice['when']>
type Write = NonNullable<Choice['sets']>[number]
type Sentence = string | [Condition, string]

// Changing the imitation changes every telling of the clue, including sound.
export function signals({ knocks, safeDoor, echoAddsOne }: Theme['twist']) {
  const imitation = knocks + (echoAddsOne ? 1 : -1)
  return {
    imitation,
    count: (side: string) => side === safeDoor ? knocks : imitation,
    warning: echoAddsOne ? 'The copy adds a knock.' : 'The copy skips a knock.',
    error: echoAddsOne ? 'one time too many' : 'one time too few',
  }
}

const knockLabel = (n: number) => n === 1 ? '1 knock' : n + ' knocks'
const knockAction = (n: number) => n === 1 ? 'Knock once' : 'Knock ' + n + ' times'

export const places = {
  hall: 'Foyer', caller: 'Telephone', drawer: 'Hall table', lock: 'Front door',
  stairs: 'Stairwell', cellar: 'Cellar', key: 'Bedroom', doors: 'Landing',
  nell: 'Upstairs', echo: 'On the line', alone: 'Outside', dawn: 'Orchard road',
  blackout: 'In the wire', trade: 'Threshold',
}

const is = (flag: string, value: Write['value'] = true): Condition => ({ flag, op: 'eq', value })
const not = (condition: Condition): Condition => ({ not: condition })
const all = (...conditions: Condition[]): Condition => ({ all: conditions })
const set = (flag: string, value: Write['value'] = true): Write => ({ flag, op: 'set', value })
const lit: Condition = { flag: 'light', op: 'gt', value: 0 }

function pick(id: string, label: string, to: number, light = 0, sets: Write[] = [], when?: Condition): Choice {
  const change: Write[] = light ? [{ flag: 'light', op: 'add', value: light }] : []
  return { id, label, to: 's-' + to, sets: [...sets, ...change], ...(when && { when, closed: 'hide' }) }
}

function scene(
  n: number, locationId: keyof typeof places, title: string,
  sentences: Sentence[], choices: Choice[], ending?: Screen['ending'],
): Screen {
  const id = 's-' + n
  const lines: Line[] = sentences.map((line, i) => ({
    id: id + '-' + i, roleId: NARRATOR, takes: [],
    ...(typeof line === 'string' ? { text: line } : { when: line[0], text: line[1] }),
  }))
  // At zero, the only way forward is the engine's blackout route. The
  // opening is always playable and an ending never has an outgoing edge.
  const checkLight = n !== 1 && !ending
  return {
    id, locationId, title, roleIds: ['hero'], happens: lines[0].text, lines,
    ...(ending && { ending }),
    choices: checkLight ? choices.map(c => ({
      ...c, when: c.when ? all(lit, c.when) : lit, closed: 'hide',
    })) : choices,
    ...(checkLight && { next: [{ id: 'blackout', to: 's-93' }] }),
  }
}

function ending(n: number, kind: 'good' | 'neutral' | 'bad', place: keyof typeof places, name: string, lines: Sentence[]) {
  return scene(n, place, name, lines, [], { kind, name })
}

export function buildStory({ names, tuning, goal, twist }: Theme): Game {
  const { hero, missing: sister, relation, house, monster } = names
  const { light, restore, divert, listenCost, testCost } = tuning
  const { knocks, safeDoor } = twist
  const { imitation, count, warning, error } = signals(twist)
  const flags: Flag[] = [
    { name: 'light', type: 'int', min: 0, max: light, initial: light, show: { label: 'Light', as: 'lamps' } },
    { name: 'clue', type: 'enum', initial: 'none', values: ['none', 'signal', 'fuse', 'thread', 'warning'] },
    { name: 'company', type: 'enum', initial: 'alone', values: ['alone', 'sister', 'echo'] },
    { name: 'line_cut', type: 'bool', initial: false },
    { name: 'thread_kept', type: 'bool', initial: false },
    { name: 'tested', type: 'bool', initial: false },
    { name: 'traded', type: 'bool', initial: false },
    { name: 'called', type: 'bool', initial: false },
    { name: 'returned', type: 'bool', initial: false },
  ]
  const signal = is('clue', 'signal')
  const fuse = is('clue', 'fuse')
  const thread = is('clue', 'thread')
  const echo = is('company', 'echo')
  const real = is('company', 'sister')
  const alone = is('company', 'alone')
  const kept = is('thread_kept')
  const tested = is('tested')
  const darkSoon = is('light', 1)
  const cut = is('line_cut')
  const traded = is('traded')
  const called = is('called')
  const returned = is('returned')
  const door = (side: string) => pick(side, `Open the ${side} door · ${knockLabel(count(side))}`, 9, -1,
    [set('company', side === safeDoor ? 'sister' : 'echo')])

  const screens: Screen[] = [
    scene(1, 'hall', names.game, [
      'The front door locks itself. The phone rings.',
      `Between rings, your own voice whispers, “${hero}, don’t pick up.”`,
    ], [
      pick('answer', 'Answer the phone', 2, -1),
      pick('drawer', 'Search the hall table', 3, -1),
      pick('lock', 'Try the front door', 4, -1),
    ]),

    scene(2, 'caller', 'Dead Air', [
      `Your ${relation} ${sister} vanished a week ago. You’d know that lisp anywhere.`,
      '“I hid the key upstairs. It can do my voice now. Listen…”',
    ], [
      pick('listen', 'Listen for her signal', 5, -listenCost, [set('clue', 'signal')]),
      pick('ask', 'Ask how to spot it', 5, 0, [set('clue', 'warning')]),
    ]),
    scene(3, 'drawer', 'The Photo', [
      `A fuse rolls across a photo of your missing ${relation}, ${sister}. She’s pricked holes through the paper. “Key upstairs. Remember our knock.”`,
    ], [
      pick('pocket', 'Pocket the fuse', 5, 0, [set('clue', 'fuse')]),
      pick('study', 'Count the pinholes', 5, -listenCost, [set('clue', 'signal')]),
    ]),
    scene(4, 'lock', 'Loose Ends', [
      `A thread runs from the keyhole up the stairs. Your ${relation} ${sister} tied it to the key the day she disappeared.`,
    ], [
      pick('follow', 'Follow the thread', 5, 0, [set('clue', 'thread')]),
      pick('tap', 'Tap on the wood', 5, -listenCost, [set('clue', 'signal')]),
    ]),

    scene(5, 'stairs', 'Up or Down', [
      [signal, `${knocks} knocks. Your old signal for “come get me.”`],
      [fuse, 'The fuse warms in your pocket.'],
      [thread, 'The thread pulls tight around your finger.'],
      [is('clue', 'warning'), `“It always knocks ${error}.” A click, then static.`],
      'A key glints upstairs. Below you, the fuse box spits sparks.',
    ], [
      pick('climb', 'Climb toward the key', 7, -1),
      pick('cellar', 'Check the fuse box', 6, -1),
    ]),
    scene(6, 'cellar', 'Live Wire', [
      [fuse, 'One empty socket. The fuse in your pocket is a perfect fit.'],
      [not(fuse), 'A fuse is missing. The only spare wire belongs to the phone.'],
      'The lever feeds the lights, but it’ll cost you your last call upstairs.',
    ], [
      pick('replace', 'Fit the spare fuse', 7, restore, [set('clue', 'none')], fuse),
      pick('divert', 'Cut power to the phone', 7, divert, [set('line_cut')]),
      pick('leave', 'Leave the box alone', 7),
    ]),

    scene(7, 'key', 'The Key', [
      [cut, 'Silence. The upstairs lamp flickers on.'],
      [thread, 'You know this knot. You taught her.'],
      'The key hangs by a thread. As you reach for it, two voices call your name.',
    ], [
      pick('untie', 'Untie it and keep the thread', 8, -1, [set('thread_kept')], not(thread)),
      pick('slip', 'Slip the knot free', 8, 0, [set('thread_kept')], thread),
      pick('snap', 'Snap it and grab the key', 8),
    ]),

    scene(8, 'doors', 'Two Voices', [
      [not(returned), `“${hero}, let me out.” Both voices belong to ${sister}. The knocks don’t match.`],
      [returned, `“You came back.” This time, one voice belongs to ${sister}. The other is yours.`],
      [signal, `You remember her signal. ${knocks} knocks.`],
      [is('clue', 'warning'), warning],
    ], [
      door('left'), door('right'),
      pick('run', 'Take the key and run', 12),
    ]),

    scene(9, 'nell', 'Her Face', [
      `${sister} takes your hand. The same chipped nail. The same lisp.`,
      [kept, 'A thread circles her wrist. Would the ends match?'],
      [not(kept), 'She ducks away from the light. “Please. It’s right behind you.”'],
    ], [
      pick('trust', 'Trust her and head down', 12),
      pick('match', 'Match the threads', 10, 0, [set('tested')], kept),
      pick('inspect', 'Look closer under the light', 10, -testCost, [set('tested')], not(kept)),
      pick('bolt', 'Lock her in and run', 12, 0, [set('company', 'alone')]),
    ]),

    // This junction resolves the test before the next picture appears.
    {
      ...scene(10, 'nell', 'The Test', ['The light flickers.'], []),
      next: [
        { id: 'dark', when: not(lit), to: 's-93' },
        { id: 'wrong', when: echo, to: 's-11' },
        { id: 'right', to: 's-12' },
      ],
    },
    scene(11, 'echo', 'Wrong One', [
      [kept, 'The thread on her wrist uncoils into black telephone wire.'],
      [not(kept), 'Under the bulb, her face slides off like a wet photograph.'],
      `“Try again, ${hero}.” A fist beats on the other door.`,
    ], [
      pick('smash', 'Throw the fuse and get her', 12, 0, [set('company', 'sister'), set('clue', 'none')], fuse),
      pick('other', `Grab ${sister} from the other room`, 12, -1, [set('company', 'sister')], not(fuse)),
      pick('flee', 'Run downstairs alone', 12, 0, [set('company', 'alone')]),
    ]),

    scene(12, 'lock', 'The Lock', [
      [all(tested, real), `It’s ${sister}. She squeezes your hand as the key turns.`],
      [all(not(tested), not(alone), not(called)), 'She whispers, “You won’t leave me again, will you?”'],
      [called, 'Bare feet fly down the stairs. A familiar hand slips into yours.'],
      [alone, 'The key turns. Upstairs, the knocking starts again.'],
      [all(not(alone), darkSoon), 'One light left. Only one of you can get through.'],
      [all(not(alone), not(darkSoon)), 'The door fights you. A little more light will get you both out.'],
      [all(alone, cut), 'The phone is dead. You’ll have to go back for her.'],
      [all(alone, not(cut), not(signal)), 'You could still call her down. The phone on the hall table works both ways.'],
      [all(alone, not(cut), signal), 'The phone is off the hook. You could tap your signal without spending light.'],
    ], [
      pick('together', 'Pull her through with you', 14, -1, [], all(not(alone), not(darkSoon))),
      pick('trade', 'Let her go in your place', 14, 0, [set('traded')], all(not(alone), darkSoon)),
      pick('out', 'Escape alone', 91),
      pick('call', 'Call upstairs', 13, -1, [], all(alone, not(cut), not(signal))),
      pick('signal', 'Tap on the receiver', 13, 0, [], all(alone, not(cut), signal)),
      pick('return', 'Go back for her', 8, -1, [set('tested', false), set('returned')], alone),
    ]),

    scene(13, 'caller', 'Last Ring', [
      'Two breaths in the earpiece. You raise a knuckle to the mouthpiece.',
      [signal, `How many knocks did you share with ${sister}?`],
      [not(signal), `One will come running for the old signal. ${warning}`],
    ], [
      pick('copy', knockAction(imitation), 12, 0, [set('called'), set('tested', false), set('company', 'echo')]),
      pick('reply', knockAction(knocks), 12, 0, [set('called'), set('tested', false), set('company', 'sister')]),
    ]),
    {
      ...scene(14, 'lock', 'Across', ['The door swings open.'], []),
      next: [
        { id: 'guest', when: echo, to: 's-92' },
        { id: 'sacrifice', when: traded, to: 's-94' },
        { id: 'free', to: 's-90' },
      ],
    },

    ending(90, 'good', 'dawn', 'First Light', [
      `On the road out of ${house}, ${sister} taps your wrist ${knocks} times. You tap back.`,
      'At the next bend the phone lines end. Neither of you lets go.',
    ]),
    ending(91, goal.rescueRequired ? 'bad' : 'neutral', 'alone', 'One Left', [
      `You get out. ${sister} is still in ${house}.`,
      [signal, `Every night, ${knocks} knocks sound from the inside of your bedroom wall.`],
      [not(signal), 'A week later, you hear her tapping on the inside of your bedroom wall.'],
    ]),
    ending(92, 'bad', 'echo', 'The Guest', [
      [traded, `You stay behind. The figure on the road grows taller. ${monster} is free.`],
      [not(traded), `By the gate she’s twice your height. You brought ${monster} out with you.`],
      `In every house down the street, a phone begins to ring.`,
    ]),
    ending(93, 'bad', 'blackout', 'Lights Out', [
      `The last bulb pops. Your mouth fills with the taste of copper.`,
      `Somewhere a phone rings. You find just enough breath to whisper, “${hero}, don’t pick up.”`,
    ]),
    ending(94, 'neutral', 'trade', 'A Fair Trade', [
      `You shove ${sister} outside and let the door close on you.`,
      `Once a year, she calls ${house}. You knock ${knocks} times against the receiver.`,
    ]),
  ]

  const parsed = parseGame({
    format: 'pof.decision-game/1', slug: 'horror', title: names.game, start: 's-1',
    concepts: [], screens, flags, mechanics: { counters: { notices: true } },
    roles: [
      { id: 'hero', name: hero, card: `Searching for a way out of ${house}.` },
      { id: 'sister', name: sister, card: `${hero}’s missing ${relation}.` },
      { id: 'echo', name: monster, card: 'Copies voices. ' + warning },
    ],
    locations: Object.entries(places).map(([id, name]) => ({ id, name, card: `${house} · ${name}` })),
    createdAt: '2026-12-19T16:00:00Z', updatedAt: '2026-12-19T16:00:00Z',
  })
  if (!parsed.ok) throw parsed.error
  const findings = validateGame(parsed.value)
  if (findings.length) throw Error(findings.map(f => f.message).join('\n'))
  return parsed.value
}
