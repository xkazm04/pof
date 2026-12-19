import { hereOf, historyOf, type Game, type Walk } from '@pof-std/story-engine'
import { discovered } from './album.ts'
import { button, el, picture } from './stage.ts'
import { days, people, words, type Stage } from './story.ts'
import theme from './theme.json'

const { names, tuning, twist } = theme

export function notebook(game: Game, stage: Record<string, Stage>, walk: Walk, atEnding: boolean) {
  const { flags } = hereOf(walk)!
  const entries = historyOf(game, { walk, line: Infinity, future: [] })
  const tabs = el('div', 'tabs')
  const book = el('div', 'book')
  const page = el('div', 'page')
  const role = (id: string) => game.roles.find(r => r.id === id)
  const bio = () => el('p', 'bio', names.hero + ' · ' + words(theme, theme.hero.role))

  function peoplePage() {
    page.append(bio())
    for (const [i,p] of people.entries()) {
      const row = el('section', 'person ' + p)
      const portrait = el('div', 'portrait')
      portrait.append(picture(p))
      const notes = el('div')
      notes.append(el('h3', '', names[p] + ' · ' + flags[p] + '/' + tuning.hearts))
      // Keep Tuesday and Wednesday's clues in the speaker's own words.
      const clue = entries.find(h => h.kind === 'line' && h.roleId === p && stage[h.screen].day === i+1 && stage[h.screen].pose)
      notes.append(el('p', '', clue?.kind === 'line' ? clue.text : role(p)!.card))
      row.append(portrait, notes)
      page.append(row)
    }
    const first = people.find(p => flags.walk_home === p)
    const rain = people.find(p => flags.shared_rain === p)
    const today = stage[hereOf(walk)!.screen].day
    if (first && twist.fridayEncore && tuning.memoryBonus > 1 && today <= 4) {
      page.append(el('p', 'answer', 'Friday · A thoughtful gift for ' + names[first] + ' earns up to ' + tuning.memoryBonus + ' hearts.'))
    }
    if (rain && tuning.rainBonus > 0 && today <= 5) {
      page.append(el('p', 'answer', 'Saturday · Meet ' + names[rain] + ' again for up to ' + (1 + tuning.rainBonus) + ' hearts.'))
    }
  }

  function logPage() {
    page.append(bio())
    days.forEach((day, i) => {
      const lines = entries.filter(h => stage[h.screen].day === i)
      if (!lines.length) return
      const part = el('section', 'entry')
      part.append(el('h3', '', day))
      for (const h of lines) {
        if (h.kind === 'choice') part.append(el('div', 'answer', names.hero + ' › ' + h.label))
        else {
          const speaker = role(h.roleId)
          part.append(el('p', '', (speaker ? speaker.name + ' · ' : '') + h.text))
        }
      }
      page.append(part)
    })
  }

  function albumPage() {
    const gallery = el('div', 'gallery')
    for (const s of game.screens.filter(s => s.ending)) {
      const { cast, keepsake } = stage[s.id]
      const open = discovered(s.id)
      const title = s.ending!.name
      if (open && keepsake) {
        const thumb = button('', () => {
          const back = button('Back to endings', () => {
            page.replaceChildren()
            albumPage()
            page.querySelectorAll('button')[index]?.focus()
          }, 'forward choice gold')
          page.replaceChildren(picture(keepsake, 'souvenir'), el('h3', '', title), back)
          back.focus({ preventScroll: true })
          page.scrollTop = 0
        }, 'ending-link')
        const index = gallery.querySelectorAll('button').length
        thumb.append(picture(keepsake), el('span', '', title), picture('star'))
        gallery.append(thumb)
      } else {
        const hint = cast === 'both' ? 'Make time for both'
          : names[cast] + (s.ending!.kind === 'good' ? ' · A date' : ' · Friendship')
        const hidden = el('div', 'locked')
        hidden.append(el('strong', '', '?'), el('span', '', hint))
        gallery.append(hidden)
      }
    }
    page.append(gallery)
  }

  function select(index: number) {
    Array.from(tabs.children).forEach((tab, i) => tab.setAttribute('aria-pressed', String(index === i)))
    page.replaceChildren()
    const fill = [peoplePage, logPage, albumPage][index]
    fill()
    page.scrollTop = 0
  }
  for (const [i,label] of ['People', 'Week', 'Endings'].entries()) tabs.append(button(label, () => select(i), 'tab'))
  page.tabIndex = 0
  book.append(tabs, page)
  select(atEnding ? 2 : 0)
  return book
}
