import {
  chooseOnWalk, follow, hereOf, historyOf, offered, parseGame, startWalk,
  type Choice, type Flag, type FlagState, type Game, type Line, type Screen, type Walk,
} from '@pof-std/story-engine'
import theme from './theme.json' with { type: 'json' }

export { theme }
export const suspects = ['fox', 'cat', 'badger'] as const
export const bags = ['hatbox', 'violin', 'mailbag'] as const
export type Suspect = typeof suspects[number]
export type Bag = typeof bags[number]
type Variant = typeof theme.variants[number]
type Condition = NonNullable<Choice['when']>
const { names } = theme

// Let writers rename the cast and the loot once, including references in dialogue.
export function words(template: string) {
  return template.replace(/\{(\w+)(\.first)?\}/g, (token, key: keyof typeof names, first?: string) => {
    const name = names[key]
    if (typeof name !== 'string') return token
    if (first) return name.trim().split(/\s+/)[0]
    return bags.includes(key as Bag) ? name.toLowerCase() : name
  })
}

export const questions = Math.min(6, Math.max(4, Math.round(theme.tuning.questions)))
export const scene = {
  lounge: 's-1', accuse: 's-2', luggage: 's-3', verdict: 's-4',
  interview: (who: Suspect) => 's-' + (10 + suspects.indexOf(who)),
  search: (who: Suspect) => 's-' + (20 + suspects.indexOf(who)),
  solved: 's-90', missed: 's-91', rescued: 's-92', lost: 's-93',
}

function line(id: string, text: string, roleId = 'narrator', when?: Condition): Line {
  return { id, text: words(text), roleId, takes: [], ...(when && { when }) }
}

function screen(id: string, title: string, details: Partial<Screen>): Screen {
  return { id, title, happens: title, roleIds: [], locationId: 'train', lines: [], choices: [], ...details }
}

const set = (flag: string, value: string | boolean) => ({ flag, op: 'set' as const, value })
const is = (flag: string, value: string | boolean): Condition => ({ flag, op: 'eq', value })
const heard = (who: Suspect) => 'heard_' + who
const asked = (who: Suspect) => 'asked_' + who
const back = { id: 'back', label: 'Back to suspects', to: scene.lounge }

export function sourceOf(who: Suspect) {
  const source = suspects.find(id => theme.suspects[id].checks === who)
  if (!source || source === who) throw new Error(`Another suspect must provide evidence about ${who}.`)
  return source
}

export function buildCase(variant: Variant): Game {
  const thief = variant.culprit as Suspect
  if (!suspects.includes(thief) || variant.bags.length !== 3 || !bags.every(b => variant.bags.includes(b))) {
    throw new Error('Each variant needs a suspect as culprit and one of each bag.')
  }
  const hideout = variant.bags[suspects.indexOf(thief)] as Bag
  const culprit = theme.suspects[thief]
  const hidingPlace = theme.luggage[hideout].hidingPlace

  // Two independent deductions. You can save the stone even if the thief walks away.
  function ending(id: string, kind: 'good' | 'neutral' | 'bad', name: string, result: string): Screen {
    const caught = id === scene.solved || id === scene.missed
    const found = id === scene.solved || id === scene.rescued
    return screen(id, name, {
      ending: { kind, name }, roleIds: [thief],
      lines: [
        line('result', result),
        line('reveal', culprit.explanation),
        line('stash', `The {jewel} was ${hidingPlace}.`),
        ...(caught && found ? [line('confession', culprit.confession, thief)] : [
          line('echo', `{${thief}} swore the {${hideout}} was clear. A second lie.`, 'narrator', is(asked(thief), true)),
          line('echo2', `You never asked {${thief}} which bag they searched.`, 'narrator', is(asked(thief), false)),
        ]),
      ],
    })
  }
  const endings = [
    ending(scene.solved, 'good', 'Case closed', 'You catch the thief and recover the {jewel} before the train reaches the border.'),
    ending(scene.missed, 'neutral', 'The missing jewel', 'You catch the thief. While you search the {opened}, the baggage car crosses the border.'),
    ending(scene.rescued, 'neutral', 'A clean getaway', 'You save the {jewel}. While you detain {accused}, the thief slips out onto the platform.'),
    ending(scene.lost, 'bad', 'Wrong arrest', 'You lead {accused} away in handcuffs. By the time you discover your mistake, the thief and the {jewel} are gone.'),
  ]

  const flags: Flag[] = [
    ...suspects.flatMap(who => [heard(who), asked(who)]).map(name => ({ name, type: 'bool' as const, initial: false })),
    { name: 'followups', type: 'int', initial: questions - 3, min: 0, max: 3 },
    { name: 'accused', type: 'enum', initial: 'none', values: ['none', ...suspects] },
    { name: 'opened', type: 'enum', initial: 'none', values: ['none', ...bags] },
  ]
  const lounge = screen(scene.lounge, names.game, {
    roleIds: suspects,
    lines: [line('goal', theme.goal), line('brief', theme.brief), line('rule', theme.twist)],
    choices: [
      ...suspects.map(who => ({ id: who, label: names[who], to: scene.interview(who) })),
      {
        id: 'accuse', label: 'Make an accusation', to: scene.accuse,
        when: { all: suspects.map(who => is(heard(who), true)) },
        closed: 'lock', closedNote: 'Hear all three alibis first.',
      },
    ],
  })

  // Each interview supplies a claim and an independent exhibit about another suspect.
  const interviews = suspects.flatMap((who, i) => {
    const person = theme.suspects[who]
    const evidence = person.checks === thief ? person.contradicts : person.supports
    const hasProof = is(heard(sourceOf(who)), true)
    const bag = variant.bags[i] as Bag
    return [
      screen(scene.interview(who), names[who], {
        roleIds: [who], sets: [set(heard(who), true)],
        lines: [
          line('question', 'Where were you at midnight?', 'hero'),
          line('alibi', person.alibi, who),
          line('exhibit', evidence),
        ],
        choices: [
          {
            id: 'press', label: 'Ask about luggage', to: scene.search(who),
            when: { all: [is(asked(who), false), { flag: 'followups', op: 'gt', value: 0 }] },
            closedNote: 'The train is pulling into the station.',
            sets: [set(asked(who), true), { flag: 'followups', op: 'add', value: -1 }],
          },
          back,
        ],
      }),
      screen(scene.search(who), names[bag], {
        roleIds: [who],
        lines: [
          line('question', 'Which bag did you check after the theft?', 'hero', { not: hasProof }),
          line('confront', person.confront, 'hero', hasProof),
          line('reply', theme.luggage[bag].answer, who),
          line('note', `{${who}} says there was no jewel in the {${bag}}.`, 'narrator', { not: hasProof }),
          line('reaction', who === thief ? person.tell : person.aside, 'narrator', hasProof),
        ],
        choices: [back],
      }),
    ]
  })

  const caught = is('accused', thief)
  const found = is('opened', hideout)
  const finish = [
    screen(scene.accuse, 'Who is lying?', {
      roleIds: suspects,
      lines: [line('rule', theme.twist)],
      choices: [
        ...suspects.map(who => ({ id: who, label: names[who], to: scene.luggage, sets: [set('accused', who)] })),
        back,
      ],
    }),
    screen(scene.luggage, 'Which bag?', {
      lines: [line('rule', 'Each suspect checked a different bag. Only the thief lied about what was inside.')],
      choices: [
        ...bags.map(bag => ({ id: bag, label: names[bag], to: scene.verdict, sets: [set('opened', bag)] })),
        { id: 'back', label: 'Change suspect', to: scene.accuse },
      ],
    }),
    screen(scene.verdict, 'The last stop', {
      next: [
        { id: 'both', to: scene.solved, when: { all: [caught, found] } },
        { id: 'caught', to: scene.missed, when: caught },
        { id: 'found', to: scene.rescued, when: found },
        { id: 'neither', to: scene.lost },
      ],
    }),
  ]

  const at = '2026-12-19T00:00:00Z'
  const result = parseGame({
    format: 'pof.decision-game/1', slug: 'detective', title: names.game,
    start: scene.lounge, flags, concepts: [], createdAt: at, updatedAt: at,
    roles: [
      { id: 'hero', name: names.hero, card: 'The detective aboard the train.' },
      ...suspects.map(id => ({ id, name: names[id], card: theme.suspects[id].role })),
    ],
    locations: [{ id: 'train', name: names.game, card: 'A sleeper train bound for the border.' }],
    screens: [lounge, ...interviews, ...finish, ...endings],
  })
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

export function evidenceFor(flags: FlagState, who: Suspect) {
  return { heard: !!flags[heard(who)], asked: !!flags[asked(who)] }
}

// The walk is the only mutable story state. Moving a highlight or reading notes costs nothing.
export function openCase(variant: Variant) {
  const game = buildCase(variant)
  let walk: Walk = startWalk(game)!
  const here = () => hereOf(walk)!
  const get = (id = here().screen) => game.screens.find(s => s.id === id)!
  function lines() {
    const read = historyOf(game, { walk: [here()], line: get().lines.length, future: [] })
    const text: Record<string, string> = {}
    for (const entry of read) {
      if (entry.kind === 'line') text[entry.lineId] = entry.text
    }
    if (get().ending) {
      const { accused, opened } = here().flags
      text.result = text.result.replace('{accused}', () => names[accused as Suspect])
        .replace('{opened}', () => names[opened as Bag].toLowerCase())
    }
    return text
  }
  function choose(action: string) {
    const next = chooseOnWalk(game, walk, action)
    if (next === walk) return false
    walk = hereOf(next)!.screen === scene.verdict ? follow(game, next) : next
    return true
  }
  return {
    get, choose, lines,
    checkedBy(who: Suspect) { return variant.bags[suspects.indexOf(who)] as Bag },
    get flags() { return here().flags },
    get heard() { return suspects.filter(who => evidenceFor(here().flags, who).heard) },
    get left() { return 3 - this.heard.length + Number(this.flags.followups) },
    get choices() { return offered(get(), here().flags) },
  }
}
