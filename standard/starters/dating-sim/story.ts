import {
  NARRATOR, newGame, parseGame,
  type Choice, type Flag, type Game, type Line, type Route, type Screen,
} from '@pof-std/story-engine'
import type theme from './theme.json'

export type Theme = typeof theme
export type Person = 'music' | 'photo'
export type Stage = {
  day: number
  cast: 'both' | Person
  pose?: 'joy' | 'shy'
  item?: 'tape' | 'print' | 'phone'
  keepsake?: 'music-date' | 'photo-date' | 'friends' | 'tape' | 'print'
  ringing?: boolean
}

export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const people: Person[] = ['music', 'photo']

type Condition = NonNullable<Line['when']>
type Change = NonNullable<Choice['sets']>[number]
const gain = (flag: Person, value = 1): Change => ({ flag, op: 'add', value })
const remember = (flag: string, value: Person): Change => ({ flag, op: 'set', value })
const was = (flag: string, value: Person): Condition => ({ flag, op: 'eq', value })
const enough = (flag: Person, n: number): Condition => ({ flag, op: 'gt', value: n - 1 })
const other = (p: Person) => p === 'music' ? 'photo' : 'music'

export function words(t: Theme, text: string) {
  const values: Record<string, string | number> = { ...t.names, ...t.tuning, date: t.goal.date }
  return text.replace(/\{(\w+)\}/g, (original, key) => String(values[key] ?? original))
}

// All branching and scores belong to the story graph. The stage table only directs the art.
export function buildWeek(t: Theme) {
  const { names, tuning, twist } = t
  const { hearts, startingHearts, memoryBonus, rainBonus, groupHearts } = tuning
  const screens: Screen[] = []
  const stage: Record<string, Stage> = {}
  const locations = {
    rooftop: names.cafe, records: 'Record shop', crossing: 'Coast line',
    shelter: 'Bus stop', pier: 'Summer festival', night: names.cafe,
  }
  const flags: Flag[] = [
    ...people.map((name): Flag => ({
      name, type: 'int', min: 0, max: hearts, initial: startingHearts, about: name,
    })),
    ...['walk_home', 'shared_rain', 'fireworks'].map((name): Flag => ({
      name, type: 'enum', initial: 'none', values: ['none', ...people],
    })),
  ]
  const id = (n: number) => 's-' + n
  let count = 0
  const say = (roleId: string, text: string, when?: Condition): Line => ({
    id: 'l-' + ++count, roleId, text: words(t, text), takes: [], ...(when && { when }),
  })
  const narrate = (text: string, when?: Condition) => say(NARRATOR, text, when)
  const pick = (key: string, label: string, to: number, sets: Change[] = [], when?: Condition): Choice => ({
    id: key, label: words(t, label), to: id(to), sets, ...(when && { when, closed: 'hide' }),
  })
  const go = (to: number, when?: Condition): Route => ({ id: 'to-' + to, to: id(to), ...(when && { when }) })
  function scene(n: number, title: string, locationId: keyof typeof locations, view: Stage,
                 lines: Line[], choices: Choice[], next?: Route[], ending?: Screen['ending']) {
    stage[id(n)] = view
    screens.push({
      id: id(n), title, locationId, happens: '', lines, choices,
      roleIds: view.cast === 'both' ? people : [view.cast],
      ...(next && { next }), ...(ending && { ending }),
    })
  }
  function reply(n: number, day: number, place: keyof typeof locations, person: Person,
                 text: string | Line[], to: number | Route[], pose?: Stage['pose'], item?: Stage['item']) {
    scene(n, names[person], place, { day, cast: person, pose, item },
      typeof text === 'string' ? [say(person, text)] : text, [], typeof to === 'number' ? [go(to)] : to)
  }

  // The invitation, then the five possible Sundays.
  scene(1, 'Closing time', 'rooftop', { day: 0, cast: 'both' }, [
    narrate(t.hero.opening),
  ], [
    pick('headphones', 'Share {music}’s headphones', 2, [gain('music'), remember('walk_home', 'music')]),
    pick('photos', 'Take photos with {photo}', 3, [gain('photo'), remember('walk_home', 'photo')]),
  ])

  const call = (person: Person, n: number, date: string, friends: string, lines: Line[], answer: string) => {
    scene(n, 'Calling ' + names[person], 'night', { day: 6, cast: person, item: 'phone', ringing: true },
      [say('hero', '“Hey, it’s {hero}. Rooftop date for {date}?”')], [],
      [go(n + 1, enough(person, hearts)), go(n + 2)])
    scene(n + 1, date, 'night', { day: 6, cast: person, keepsake: person === 'music' ? 'music-date' : 'photo-date' },
      lines, [], undefined, { kind: 'good', name: date })
    scene(n + 2, friends, 'night', { day: 6, cast: person, pose: 'shy', keepsake: person === 'music' ? 'tape' : 'print' },
      [say(person, answer)], [], undefined, { kind: 'neutral', name: friends })
  }
  call('music', 71, 'Side B', 'Just bandmates', [
    say('music', '“Yes! I wrote you a song. Listen for the rain on that bus stop roof.”', was('shared_rain', 'music')),
    say('music', '“Yes! I wrote you a song. It’s exactly as long as the walk home.”', was('shared_rain', 'photo')),
    narrate('The last note fades. Her hand stays in yours.'),
  ], '“I’d rather stay friends, {hero}. But I could use a second pair of hands on the keys.”')
  call('photo', 74, 'A little out of focus', 'A roll of film', [
    say('photo', '“Yes. I still have your umbrella. I was saving it as an excuse to see you.”', was('shared_rain', 'photo')),
    say('photo', '“Yes. Give me ten seconds to stop grinning before you open the door.”', was('shared_rain', 'music')),
    narrate('The timer clicks just as he leans in for a kiss.'),
  ], '“I like us as friends, {hero}. I left a roll of film by the till. Show me your end of town?”')
  const group = twist.groupCall && groupHearts <= hearts
  if (group) {
    scene(77, 'The midnight club', 'night', { day: 6, cast: 'both', keepsake: 'friends' }, [
      narrate('Three spoons, one tub of ice cream. You duck out of the picture to steal the cherry. Same time next Sunday.'),
    ], [], undefined, { kind: 'neutral', name: 'The midnight club' })
  }

  // Monday's walk comes back at the shop, the crossing and in Friday's bonus.
  reply(2, 0, 'rooftop', 'music',
    '“Walk close, {hero}. The cord’s pretty short.” She winds another loop around her finger.', 10, 'joy')
  reply(3, 0, 'rooftop', 'photo',
    '“Hold still, {hero}. The light on your face is…” Click. “There goes my last frame.”', 10, 'joy')

  scene(10, 'Sound check', 'records', { day: 1, cast: 'music', item: 'tape' }, [
    say('music', '“Remember that tune last night? I wrote it. I can only sing it if nobody’s looking.”', was('walk_home', 'music')),
    say('music', '“You found my demo! I can play it for you. I can only sing it if nobody’s looking.”', was('walk_home', 'photo')),
  ], [
    pick('turn', 'Sit back to back', 11, [gain('music')]),
    pick('duet', 'Offer to sing along', 12),
  ])
  reply(11, 1, 'records', 'music',
    '“I felt you tapping the beat on my back! Hear that ferry bell at the end? My dad rang it.”', 20, 'joy')
  reply(12, 1, 'records', 'music',
    '“I’m not up for a duet yet. Here, listen for my favorite bit. That ferry bell at the end is my dad.”', 20, 'shy')

  scene(20, 'One more shot', 'crossing', { day: 2, cast: 'photo' }, [
    say('photo', '“I got our film back. You look good in every shot. You’d never know I was there.”', was('walk_home', 'photo')),
    say('photo', '“Forty trips on this train. A whole album, and you’d never know I was there.”', was('walk_home', 'music')),
  ], [
    pick('pose', 'Pose by the tracks', 21),
    pick('switch', 'Take his portrait', 22, [gain('photo')]),
  ])
  reply(21, 2, 'crossing', 'photo',
    '“One more for the album, I guess. My favorite’s still the orange cat asleep in the ticket booth.”', 30, 'shy')
  reply(22, 2, 'crossing', 'photo',
    '“You got me and the orange cat! He sleeps in the ticket booth. I’ve wanted that shot for years.”', 30, 'joy')

  scene(30, 'Cloudburst', 'shelter', { day: 3, cast: 'both' }, [
    narrate('Your bus is here. {music}’s tape has come unspooled. {photo} is trying to keep his camera dry.'),
  ], [
    pick('pencil', 'Help {music} rewind it', 31, [gain('music'), remember('shared_rain', 'music')]),
    pick('umbrella', 'Lend {photo} your umbrella', 32, [gain('photo'), remember('shared_rain', 'photo')]),
  ])
  reply(31, 3, 'shelter', 'music',
    '“One pencil and you saved my whole demo! I owe you a dance at the festival.”', 40, 'joy', 'tape')
  reply(32, 3, 'shelter', 'photo',
    '“Look how our shadows touch on the umbrella. Meet me on the pier Saturday? I want to try that shot.”', 40, 'joy')

  const encore = twist.fridayEncore && memoryBonus > 1
  const gift = (p: Person, label: string, to: number) => {
    const key = 'gift-' + p
    if (!encore) return [pick(key, label, to, [gain(p)])]
    return [
      pick(key + '-bonus', label, to, [gain(p, memoryBonus)], was('walk_home', p)),
      pick(key, label, to, [gain(p)], was('walk_home', other(p))),
    ]
  }
  scene(40, 'Something small', 'rooftop', { day: 4, cast: 'both' }, [
    narrate('One hour before closing. Just enough time to make someone a surprise.'),
  ], [
    pick('mix', 'Mix a tape for {music}', 41),
    pick('enlarge', 'Frame a photo for {photo}', 42),
  ])
  scene(41, 'The last sound', 'records', { day: 4, cast: 'music', item: 'tape' }, [
    narrate('You’ve got ten seconds of tape left. Which sound would remind {music} of her dad?'),
  ], [
    pick('train', 'The train whistle', 43),
    ...gift('music', 'The ferry bell', 44),
  ])
  scene(42, 'The missing shot', 'crossing', { day: 4, cast: 'photo', item: 'print' }, [
    narrate('You find the perfect shot of {photo} at the station. Which little face belongs in the corner?'),
  ], [
    ...gift('photo', 'An orange cat', 45),
    pick('gull', 'A sleepy gull', 46),
  ])
  // Thursday changes Saturday's invitation and the points it offers.
  const festival = [go(50, was('shared_rain', 'music')), go(53)]
  reply(43, 4, 'records', 'music',
    '“Oh! Dad worked on the ferry, actually. He used to ring the bell when he saw me on the pier.”', festival, 'shy')
  reply(44, 4, 'records', 'music',
    '“You remembered his bell.” She hits rewind. For once she lets you watch her sing.', festival, 'joy', 'tape')
  reply(45, 4, 'crossing', 'photo',
    '“His paw’s on my shoulder like we’re old pals. How long did you wait for this?”', festival, 'joy', 'print')
  reply(46, 4, 'crossing', 'photo',
    '“That gull stole my lunch. The orange cat chased it off.” He slips the print into his bag.', festival, 'shy')

  for (const rain of people) {
    const points = (p: Person) => gain(p, rain === p ? 1 + rainBonus : 1)
    scene(rain === 'music' ? 50 : 53, 'Fireworks', 'pier', { day: 5, cast: 'both' }, [
      narrate(rain === 'music'
        ? '{music} offers you that dance she owes you. {photo} has a spot by the water. The fireworks start in a minute.'
        : '{photo} twirls your umbrella like a parasol. {music} is up front by the band. The first rocket goes up.'),
    ], [
      pick('dance', 'Dance with {music}', 51, [points('music'), remember('fireworks', 'music')]),
      pick('pier', 'Join {photo} at the pier', 52, [points('photo'), remember('fireworks', 'photo')]),
    ])
  }
  reply(51, 5, 'pier', 'music', [
    say('music', '“For {date} tomorrow… if you call, let it ring a while. I’ll be practicing what to say.”', enough('music', hearts)),
    say('music', '“My feet hurt. I’m blaming the drummer.” She kicks off her shoes and tugs you back into the crowd.', { not: enough('music', hearts) }),
  ], 60, 'joy')
  reply(52, 5, 'pier', 'photo', [
    say('photo', '“If you want company for {date} tomorrow, call me. I can even leave the camera at home.”', enough('photo', hearts)),
    say('photo', '“That one looked like a jellyfish.” He hands you the camera. “See what you can catch.”', { not: enough('photo', hearts) }),
  ], 60, 'joy')
  scene(60, 'One call', 'night', { day: 6, cast: 'both', item: 'phone' }, [
    narrate('You’re still humming last night’s song.', was('fireworks', 'music')),
    narrate('There’s still sand in your shoes.', was('fireworks', 'photo')),
    narrate(t.goal.question),
  ], [
    pick('call-music', 'Call {music}', 71),
    pick('call-photo', 'Call {photo}', 74),
    ...(group ? [pick('party', 'Invite both', 77, [], { all: people.map(p => enough(p, groupHearts)) })] : []),
  ])

  const doc: Game = {
    ...newGame('dating-sim', names.game, '2026-12-19T00:00:00Z'),
    start: id(1), flags, screens, mechanics: { trust: { notices: true } },
    roles: [
      { id: 'hero', name: names.hero, card: words(t, t.hero.role) },
      { id: 'music', name: names.music, card: 'Writes songs on tape after the record shop closes.' },
      { id: 'photo', name: names.photo, card: 'Photographs the coast on the last train home.' },
    ],
    locations: Object.entries(locations).map(([id, name]) => ({ id, name, card: name })),
  }
  const parsed = parseGame(doc)
  if (!parsed.ok) throw new Error(parsed.error.message)
  return { game: parsed.value, stage }
}
