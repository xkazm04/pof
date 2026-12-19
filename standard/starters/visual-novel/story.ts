import {
  type Choice, type Game, type Line, type Screen, type EndingKind, NARRATOR, parseGame,
} from '@pof-std/story-engine'
import theme from './theme.json' with { type: 'json' }

export const { names, twist, tuning } = theme
const home = theme.home
const personalize = (text: string) => text
  .replaceAll('{hero}', () => names.hero)
  .replaceAll('{conductor}', () => names.conductor)
  .replaceAll('{repeatCount}', String(twist.repeatCount))
export const target = Math.min(5, Math.max(1, Math.round(tuning.trustNeeded)))
export const goal = personalize(theme.goal)
export const signature = personalize(twist.signature)

type Condition = NonNullable<Choice['when']>
type Write = NonNullable<Choice['sets']>[number]
type Pose = NonNullable<Line['pose']>

const is = (flag: string, value: string): Condition => ({ flag, op: 'eq', value })
const remember = (flag: string, value: string): Write => ({ flag, op: 'set', value })
const trust = (amount: number): Write => ({ flag: 'trust', op: 'add', value: amount })

function say(id: string, pose: Pose, text: string, when?: Condition): Line {
  return { id, roleId: 'conductor', text, takes: [], pose, ...(when && { when }) }
}

function reply(id: string, to: string, label: string, ...sets: Write[]): Choice {
  return { id, to, label, ...(sets.length && { sets }) }
}

function scene(id: string, title: string, lines: Line[], choices: Choice[], extra: Partial<Screen> = {}): Screen {
  return { id, title, happens: title, roleIds: ['conductor'], locationId: 'station', lines, choices, ...extra }
}

const opening = scene('s-1', 'A day early', [
  say('ticket', 'neutral', personalize(theme.opening)),
], [
  reply('sneak', 's-2', 'Could you sneak me on?', remember('opening', 'sneak')),
  reply('ask', 's-2', 'Where will you go after tonight?', remember('opening', 'ask'), trust(1)),
  reply('turn', 's-2', 'What’s on the back?', remember('opening', 'turn'), trust(1)),
])

function narration(id: string, text: string, when?: Condition): Line {
  return { id, roleId: NARRATOR, text, takes: [], ...(when && { when }) }
}

function ending(id: string, name: string, kind: EndingKind, ...lines: Line[]) {
  return scene(id, name, lines, [], { ending: { kind, name } })
}

const endings = [
  ending('s-8', names.together, 'good',
    narration('dawn', `${names.conductor} punches a star through both names. At dawn you sign the note, slip it out the window and watch it sail back into yesterday.`),
    narration('buns', personalize(home.bakery.together), is('home', 'bakery')),
    narration('swim', personalize(home.pier.together), is('home', 'pier')),
    narration('late', personalize(home.job.together), is('home', 'job'))),
  ending('s-9', names.trade, 'neutral',
    narration('switch', `You trade your ticket for her cap. The clock ticks past twelve. A week later ${names.conductor} walks back along the tracks.`),
    narration('box', personalize(home.bakery.trade), is('home', 'bakery')),
    narration('towels', personalize(home.pier.trade), is('home', 'pier')),
    narration('hired', personalize(home.job.trade), is('home', 'job'))),
  ending('s-10', names.alone, 'bad',
    narration('reverse', `The doors shut between you. At midnight the stars streak backwards. You blink, and there’s ${names.conductor} again, holding out a ticket.`),
    narration('again', `“${names.hero}? You dropped this.”`)),
]

// The first answer opens one of three different questions at the bell.
function callback(opening: string, label: string, reaction: string): Choice {
  return { ...reply('echo-' + opening, 's-4', label, remember('bell', reaction), trust(1)),
    when: is('opening', opening), closed: 'hide' }
}

const trusted: Condition = { flag: 'trust', op: 'gt', value: target - 1 }
const join: Condition = twist.sharedFare ? trusted : { all: [trusted, is('plan', 'sign')] }

const lastCall = `Last call, ${names.hero}. Who’s riding to ${names.destination}?`
const middle = [
  scene('s-2', 'Across the bay', [
    say('bribe', 'glad', 'Past the conductor? I hear she takes bribes in pastries. What’s waiting for you across the bay?', is('opening', 'sneak')),
    say('sleep', 'surprised', 'Me? I hadn’t thought that far. Sleep until noon, maybe. What’s waiting for you across the bay?', is('opening', 'ask')),
    say('sketch', 'neutral', 'A little drawing of a gull. And a thumbprint in butter. What’s waiting for you across the bay?', is('opening', 'turn')),
  ], [
    reply('bun', 's-3', personalize(home.bakery.reply), remember('home', 'bakery'), trust(1)),
    reply('race', 's-3', personalize(home.pier.reply), remember('home', 'pier'), trust(1)),
    reply('work', 's-3', personalize(home.job.reply), remember('home', 'job')),
  ]),
  scene('s-3', 'The bell', [
    say('bun-again', 'sad', personalize(home.bakery.memory), is('home', 'bakery')),
    say('race-again', 'sad', personalize(home.pier.memory), is('home', 'pier')),
    say('work-again', 'sad', personalize(home.job.memory), is('home', 'job')),
  ], [
    callback('sneak', 'Then let me sneak you on.', 'offer'),
    callback('ask', 'When did you last sleep?', 'rest'),
    callback('turn', 'Whose thumbprint is that?', 'print'),
    reply('predict', 's-4', 'What do I say next?', remember('bell', 'predict')),
    reply('rush', 's-4', 'Just punch it, please.', remember('bell', 'rush'), trust(-1)),
  ]),
  scene('s-4', 'Invisible ink', [
    say('me', 'surprised', 'You’ve never offered before. Hang on. There’s ink coming through the paper.', is('bell', 'offer')),
    say('tired', 'sad', 'I’ve forgotten what my pillow feels like. Oh! There’s ink coming through the paper.', is('bell', 'rest')),
    say('yours', 'surprised', 'Yours. See the tiny scar? There’s writing under it now.', is('bell', 'print')),
    say('lonely', 'sad', 'You ask if I get lonely. I usually lie. Wait, that writing wasn’t there before.', is('bell', 'predict')),
    say('stain', 'surprised', 'The punch is jammed. Look, there’s ink bleeding through the paper.', is('bell', 'rush')),
  ], [], { next: [{ id: 'read', to: 's-11' }] }),
  scene('s-11', 'A note from tomorrow', [
    { ...narration('note', twist.message), beat: 'flash' },
    narration('signature', signature),
    say('letter', 'surprised', `That’s your handwriting, ${names.hero}. You made it to tomorrow. You sent this back to us.`),
  ], [], { next: [{ id: 'turn-over', to: 's-5' }] }),
  scene('s-5', 'The price of passage', [
    say('rule', 'sad', 'I have to see the last passenger off. I can only leave if I’m a passenger too. And we have one ticket between us.'),
  ], [
    reply('sign', 's-6', 'Let’s add your name.', remember('plan', 'sign'), trust(1)),
    reply('seat', 's-6', 'You can have my seat.', remember('plan', 'trade'), trust(1)),
    reply('doubt', 's-6', 'Did you write that yourself?', remember('plan', 'doubt'), trust(-1)),
  ]),
  scene('s-6', 'One fare', [
    say('fine', 'surprised', 'Two names on a single fare? If the inspector asks, what do we tell him?', is('plan', 'sign')),
    say('you', 'sad', 'You’d stay here in my place? The inspector would want to know why I left my post.', is('plan', 'trade')),
    say('script', 'sad', 'My handwriting leans the other way. Even if I came along, what would we tell the inspector?', is('plan', 'doubt')),
  ], [
    reply('truth', 's-7', 'The truth. I’ll back you up.', remember('excuse', 'truth'), trust(1)),
    reply('pastry', 's-7', 'Does he like custard tarts?', remember('excuse', 'pastry')),
    reply('blame', 's-7', 'That’s your problem.', remember('excuse', 'blame'), trust(-1)),
  ]),
  scene('s-7', 'Last call', [
    say('truth', 'neutral', `All right. You do the talking, I’ll do the punching. ${lastCall}`, is('excuse', 'truth')),
    say('sweet', 'glad', `He’d sell the engine for one. ${lastCall}`, is('excuse', 'pastry')),
    say('duty', 'sad', `Of course. My job, my problem. ${lastCall}`, is('excuse', 'blame')),
  ], [
    { ...reply('together', 's-8', 'Both of us. Take my hand.'), when: join, closed: 'lock',
      closedNote: twist.sharedFare ? 'She’s still wary of you.' : 'She needs faith and a signature.' },
    reply('trade', 's-9', 'You go. Give me your cap.'),
    reply('alone', 's-10', 'Just me. Goodbye, ' + names.conductor + '.'),
  ]),
]

const document: Game = {
  format: 'pof.decision-game/1', slug: 'visual-novel', title: names.game, concepts: [], start: opening.id,
  roles: [{ id: 'conductor', name: names.conductor, card: 'The only person who remembers the last six minutes.' },
    { id: 'traveler', name: names.hero, card: 'The passenger with tomorrow’s ticket.' }],
  locations: [{ id: 'station', name: names.platform, card: 'The platform above the bay, just before midnight.' }],
  flags: [
    { name: 'trust', type: 'int', min: 0, max: target, initial: Math.max(0, Math.min(target, Math.round(tuning.startingTrust))) },
    { name: 'opening', type: 'enum', initial: 'none', values: ['none', 'ask', 'turn', 'sneak'] },
    { name: 'home', type: 'enum', initial: 'none', values: ['none', 'bakery', 'pier', 'job'] },
    { name: 'bell', type: 'enum', initial: 'none', values: ['none', 'offer', 'rest', 'print', 'predict', 'rush'] },
    { name: 'plan', type: 'enum', initial: 'none', values: ['none', 'sign', 'trade', 'doubt'] },
    { name: 'excuse', type: 'enum', initial: 'none', values: ['none', 'truth', 'pastry', 'blame'] },
  ],
  screens: [opening, ...middle, ...endings],
  createdAt: '2026-12-19', updatedAt: '2026-12-19',
}

const result = parseGame(document)
if (!result.ok) throw new Error(result.error.message)
export const story = result.value
