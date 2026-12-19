// Optional authoring check. Run from the game frame as described in SHAPE.md.
// Uses the same choice, route and conditional-line rules as the page.
import { advance, choosePlay, hereOf, historyOf, offered, startPlay, takenOn, validateGame, type Play } from '@pof-std/story-engine'
import { story } from './story.ts'

export function verify() {
  const findings = validateGame(story)
  if (findings.length) throw new Error(findings.map(f => f.message).join('\n'))

  const visited = new Set<string>()
  const open = new Set<string>()
  const endings: Record<string, number> = {}
  let shortest = Infinity
  let longest = 0

  function visit(play: Play, words: number) {
    const { screen: id, flags } = hereOf(play.walk)!
    if (play.walk.length > story.screens.length) throw new Error('Loop on the way to ' + id)
    visited.add(id)
    const screen = story.screens.find(s => s.id === id)!
    const choices = offered(screen, flags, takenOn(play.walk))
    const page = { ...play, line: screen.lines.length }
    const lines = historyOf(story, page).flatMap(e => e.kind === 'line' && e.screen === id ? [e.text] : [])
    if (!lines.length) throw new Error('Missing dialogue on ' + id)
    const copy = [...lines, ...choices.map(c => c.label)].join(' ')
    if (/{\w+}/.test(copy)) throw new Error('Unfilled name on ' + id)
    words += copy.trim().split(/\s+/).length

    if (screen.ending) {
      endings[id] = (endings[id] ?? 0) + 1
      shortest = Math.min(shortest, words)
      longest = Math.max(longest, words)
    } else if (choices.length) {
      for (const choice of choices) {
        open.add(id + '/' + choice.id)
        visit(choosePlay(story, play, choice.id), words)
      }
    } else {
      const next = advance(story, page)
      if (next.walk === play.walk) throw new Error('No exit at ' + id + ' with ' + JSON.stringify(flags))
      visit(next, words)
    }
  }

  visit(startPlay(story)!, 0)
  for (const screen of story.screens) {
    if (!visited.has(screen.id)) throw new Error('Unreachable screen ' + screen.id)
    for (const choice of screen.choices) {
      const key = screen.id + '/' + choice.id
      if (!open.has(key)) throw new Error('Never offered ' + key)
    }
  }
  if (Object.keys(endings).length !== 3) throw new Error('Expected three distinct endings')
  return { screens: visited.size, choices: open.size, paths: Object.values(endings).reduce((a, b) => a + b), endings, shortest, longest }
}
