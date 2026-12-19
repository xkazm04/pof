// Developer check, independent of the browser. Run from Poof as described in NOTES.md.
import { startWalk, type Game } from '@pof-std/story-engine'
import { searchGameReadings } from '@pof-std/story-engine/gameSearch'
import theme from './theme.json' with { type: 'json' }
import { buildStory } from './story.ts'
import { lightDelta, read, take } from './play.ts'

function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw Error(what)
}

function followChoices(game: Game, ids: readonly string[], max: number) {
  let walk = startWalk(game)!
  for (const id of ids) {
    const { screen, choices, lines, light } = read(game, walk)
    const choice = choices.find(c => c.id === id)
    check(choice, screen.id + ' did not offer ' + id)
    check(choices.length <= 3 && lines.length > 0, 'Check scene ' + screen.id)
    walk = take(game, walk, choice)
    const actual = read(game, walk).light
    const expected = Math.max(0, light + lightDelta(choice, light, max))
    check(actual === expected, 'Light preview mismatch on ' + id)
  }
  return read(game, walk)
}

const story = buildStory(theme)
const search = searchGameReadings(story, { maxStates: 50000 })
check(search.complete, 'Exploration limit reached')
for (const key of ['stuck', 'neverOffered', 'unreached'] as const) {
  check(!search[key].length, key + ' ' + JSON.stringify(search[key]))
}
check(search.endings.length === story.screens.filter(s => s.ending).length, 'Missing ending')
for (const { screenId, picks } of search.endings) {
  const end = followChoices(story, picks, theme.tuning.light)
  check(end.screen.id === screenId && !end.choices.length && end.lines.length, 'Replay failed ' + screenId)
  console.log(screenId, end.screen.title, picks.join(' → '))
}
console.log(search.states + ' positions explored. All endings, scenes and choices reachable.')

// A fixed challenge, so this check still makes sense after a reskin.
const mirror = buildStory({
  ...theme, twist: { safeDoor: 'left', knocks: 4, echoAddsOne: false },
  goal: { ...theme.goal, rescueRequired: true },
  tuning: { light: 5, listenCost: 1, restore: 2, divert: 1, testCost: 2 },
})
const play = (ids: string) => followChoices(mirror, ids.split(' '), 5)
const start = 'drawer pocket cellar replace snap '
const doors = play(start.trim())
check(doors.light === 5 && doors.choices[0].label.includes('4') && doors.choices[1].label.includes('3'), 'Check the fuse or signal')
check(play(start + 'left trust together').screen.ending?.kind === 'good', 'Rescue failed')
check(play(start + 'right trust together').screen.id === 's-92', 'Imitation got through unseen')
check(play(start + 'run out').screen.ending?.kind === 'bad', 'Rescue was optional')
check(play('answer listen climb untie left').screen.id === 's-93', 'Expected blackout')
const cut = play('lock follow cellar divert slip run')
check(!cut.choices.some(c => c.id === 'call' || c.id === 'signal'), 'Disconnected phone still works')
check(play('answer listen climb snap run signal reply together').screen.id === 's-90', 'Missed rescue by phone')
console.log('Reversed doors, altered signal, rescue rule and light costs passed.')
