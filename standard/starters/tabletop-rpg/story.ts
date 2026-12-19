import { newGame, parseGame, NARRATOR, type Choice, type Flag, type Game,
  type Screen, type Line } from '@pof-std/story-engine'
import { encounters, helps, type Help, type Move } from './adventure.ts'
import { ids, type Place, type Theme, type EndingId } from './theme.ts'

type Change = NonNullable<Choice['sets']>[number]
const add = (flag: string, value: number): Change => ({ flag, op: 'add', value })
const set = (flag: string, value: boolean | number): Change => ({ flag, op: 'set', value })
const has = (flag: string) => ({ flag, op: 'eq' as const, value: true })
const screenId = (id: number) => 's-' + id
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[]
const endings = { ring: 901, free: 902, song: 903, lost: 904 }

const callbacks: Record<Help, string> = {
  troll: 'A fist the size of a carriage punches a dent in the shield.',
  wolf: 'White teeth clamp down on the knight’s boot.',
  rope: 'The mill rope catches on a beam above the visor.',
  wisp: 'The wisp slips into the visor and lights the vines from within.',
  key: 'The little brass key turns in the silver lock.',
  rose: 'The rose hums the harmony.',
}

// Build one ordinary Poof story. Every random choice has two authored result
// screens. The cost of a miss is paid only when the player accepts the result.
export function buildStory(theme: Theme) {
  const chapters = encounters(theme)
  const { tuning, party, words, twist } = theme
  const screens: Screen[] = []
  const line = (text: string, id = 'story'): Line =>
    ({ id, text: words(text), roleId: NARRATOR, takes: [] })
  const flags: Flag[] = [
    { name: 'hearts', type: 'int', initial: tuning.hearts, min: 0, max: tuning.hearts },
    { name: 'luck', type: 'int', initial: tuning.luck, min: 0, max: tuning.luck + 3 },
    ...party.map(p => ({ name: p.id, type: 'int' as const, initial: p.bonus, min: -20, max: 40 })),
    ...keys(helps).map(name => ({ name, type: 'bool' as const, initial: false })),
  ]
  const base = (locationId: Place | EndingId, title: string) =>
    ({ title, locationId, roleIds: ids, happens: '', lines: [], choices: [] })
  const arrive = (place: Place | EndingId) => screenId(
    place in endings ? endings[place as EndingId] : chapters[place as Place].id)

  for (const id of keys(endings)) {
    const { title, text } = twist.endings[id]
    screens.push({
      ...base(id, title), id: arrive(id), lines: [line(text)],
      ending: { kind: id === 'lost' ? 'bad' : 'good', name: title },
    })
  }

  function prizes(move: Move) {
    const gains: Change[] = []
    if (move.boon) gains.push(set(move.boon, true))
    if (move.luck) gains.push(add('luck', 1))
    if (move.heart) gains.push(add('hearts', 1))
    return gains
  }

  for (const place of keys(chapters)) {
    const chapter = chapters[place]
    const { title, id, moves } = chapter
    const here = base(place, title)
    // At zero hearts the party falls. Otherwise each earned helper adjusts
    // just the next check, after the last leader's fatigue has been assigned.
    const aids = moves.flatMap((m, i) => (m.aid ?? []).map(help => ({ help, actor: ids[i] })))
    const onMiss = screenId(id + 11)
    const assistAt = (i: number) => screenId(id + i)
    screens.push({
      ...here, id: onMiss,
      next: [
        { id: 'fallen', to: arrive('lost'), when: { flag: 'hearts', op: 'eq', value: 0 } },
        { id: 'alive', to: arrive(chapter.next) },
      ],
    })
    aids.forEach(({ help, actor }, i) => {
      const to = assistAt(i + 1)
      screens.push({
        ...here, id: assistAt(i),
        next: [
          { id: help, to, when: has(help), sets: [add(actor, tuning.assist)] },
          { id: 'alone', to },
        ],
      })
    })

    const choices = moves.map((move, i): Choice => {
      const actor = ids[i]
      const win = screenId(id + 20 + i)
      const lose = screenId(id + 30 + i)
      const fatigue = party.map(p => set(p.id, p.bonus - (actor === p.id ? twist.repeatPenalty : 0)))
      const target = Math.max(1, tuning.targets[place][i] + tuning.difficulty)
      const label = words(move.action)
      const check = { stat: actor, target, fail: { to: lose } }
      const spend = add('luck', -1)
      const memories = (move.aid ?? []).map(help => ({ ...line(callbacks[help], help), when: has(help) }))

      screens.push({
        ...here, id: win, lines: [...memories, line(move.hit)], sets: prizes(move),
        next: [{ id: 'on', to: arrive(move.to ?? chapter.next), sets: fatigue }],
      }, {
        ...here, id: lose, lines: [line(move.miss)],
        choices: [
          {
            id: 'accept', label: place === 'bell' ? 'Try again' : 'Continue',
            to: onMiss, sets: [add('hearts', -1), ...fatigue],
          },
          {
            id: 'reroll', label: 'Reroll', to: win, sets: [spend],
            when: { flag: 'luck', op: 'gt', value: 0 }, closed: 'hide',
            check: { ...check, fail: { to: lose, sets: [spend] } },
          },
        ],
      })
      return { id: actor, label, to: win, check }
    })

    screens.push({ ...here, id: assistAt(aids.length), lines: [line(chapter.line)], choices })
  }

  const story: Game = {
    ...newGame('briarbell', theme.names.game, '2026-12-19T00:00:00Z'),
    start: arrive('bridge'), screens, flags,
    mechanics: { checks: { dice: 'd20', odds: 'exact',
      bands: [{ upTo: 0.5, word: 'risky' }, { upTo: 1, word: 'likely' }] } },
    roles: party.map(p => ({ id: p.id, name: p.name, card: p.bio })),
    locations: [
      ...keys(chapters).map(id => ({ id, name: chapters[id].title, card: words(chapters[id].line) })),
      ...keys(endings).map(id => ({ id, name: twist.endings[id].title, card: words(twist.endings[id].text) })),
    ],
  }
  const parsed = parseGame(story)
  if (!parsed.ok) throw new Error(parsed.error.message)
  return { game: parsed.value, chapters, theme }
}

export type Adventure = ReturnType<typeof buildStory>
