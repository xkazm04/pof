import type { Journey, Page } from './journey.ts'
import config from './theme.json'
import { $, el, button, icon, portrait, useVariant, reduced } from './ui.ts'
import { sparkCount } from './story.ts'
import { heroForm } from './stage.ts'
import { setReducedMotion } from './effects.ts'

export const book = $('book') as HTMLDialogElement
const pages = $('pages')
const { names, goal, tuning } = config
let variant = config.look.variant

function show(page: 'party' | 'journal' | 'settings', title: string, ...content: HTMLElement[]) {
  book.dataset.page = page
  $('bookTitle').textContent = title
  pages.replaceChildren(...content)
  pages.scrollTop = 0
  if (!book.open) book.showModal()
  $('close').focus({ preventScroll: true })
}
$('close').onclick = () => book.close()
book.addEventListener('click', event => {
  if (event.target !== book) return
  const rect = book.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) book.close()
})

function row(mark: HTMLElement, label: string, subtext: string) {
  const block = el('div', 'row')
  const description = el('section')
  description.append(el('strong', '', label), el('p', '', subtext))
  block.append(mark, description)
  return block
}

export function showParty(page: Page) {
  const { flags, chapter, pack, screen } = page
  const arrived = Boolean(screen.ending)
  const foxNote = pack.bell
    ? (screen.id === 's-11' ? 'Raced the current to guide the ferry.' : 'Left you her bell by the pass.')
    : flags.fox === 'woods' ? 'Took the forest path alone.'
    : flags.fox !== 'party' ? 'Offers to guide you through the mountain.'
    : chapter <= 3 ? 'Can sniff out extra sparks in the crystal caves.'
    : flags.camp === 'called' ? 'Came running when you rang her bell.'
    : flags.mine === 'foxfire' ? 'Found a vein of hot crystals for you.'
    : 'Has followed your lantern all the way from the pass.'
  const owlNote = pack.map ? 'Stayed at his post by the bridge.'
    : flags.owl === 'guard' ? 'Braced his shield against the gale so you could go on.'
    : flags.owl !== 'party' ? 'Keeps watch over the bridge.'
    : chapter < 6 ? 'Can hold back the wind with his shield.'
    : screen.id === 's-8' ? 'Caught the fire on his shield. His sister made it home.'
    : 'Climbed the tower with you. His sister is a passenger on the ferry.'

  const info = [
    row(portrait(heroForm(page)), names.hero + ' · ' + names.role,
      arrived ? screen.title : goal.mission),
    row(portrait('fox', flags.fox !== 'party'), names.fox + ' · Spirit fox', foxNote),
    row(portrait('owl', flags.owl !== 'party'), names.owl + ' · Owl knight', owlNote),
    el('h3', 'eyebrow', 'In your pack'),
    row(icon('lantern'), `${page.sparks} / ${sparkCount(tuning.capacity)}`, arrived
      ? 'Fuel left at the end of the journey.'
      : `Lighting the beacon costs ${tuning.soloCost} alone or ${tuning.sharedCost} with both companions.`),
  ]
  if (pack.bell) info.push(row(icon('bell'), 'Fox bell',
    chapter <= 4 ? `Call ${names.fox} at camp, or save the bell for the river.`
      : arrived ? 'A gift from the fox at the pass.' : `Ring it from shore and ${names.fox} can guide the ferry.`))
  if (pack.map) info.push(row(icon('map'), 'Folded map', 'Shows a safe stair through the storm.'))
  if (pack.prism) {
    const hint = arrived ? 'A souvenir from the crystal lake.'
      : flags.fox === 'party' && flags.owl === 'party' && chapter === 6 ? 'Your friends can share the flame. You can keep the prism.'
      : `Focus the light with ${sparkCount(tuning.prismCost)} if either friend stays behind.`
    info.push(row(icon('prism'), 'Prism', (chapter < 6 && !pack.map ? 'Break it to stop the wind. ' : '') + hint))
  }
  show('party', 'Traveling party', ...info)
}

const clues: Record<string, [string, string, string]> = {
  's-8': ['wisp', 'Keep both friends with you through the storm.', 'Three flames share one beacon.'],
  's-9': ['flame', `Save ${sparkCount(tuning.soloCost)} and light the beacon yourself.`,
    config.twist.curse ? 'A long-eared keeper tends the fire.' : 'The village welcomes its new keeper.'],
  's-10': ['prism', `Carry the prism and ${sparkCount(tuning.prismCost)} up the hidden stairs.`, 'A hundred little suns mark the harbor.'],
  's-11': ['bell', 'Return to shore with a bell or leave a signal along the way.', 'The ferry makes it back to port without the beacon.'],
  's-12': ['boat', 'Leave the tower dark, with no bell or signal to guide the ferry.', 'The current carries the ferry out of sight.'],
  's-13': ['star', 'Spend your last sparks and listen to the tower’s offer.', 'A keeper watches forever from inside the glass.'],
}

function gallery(journey: Journey, seen: Set<string>) {
  const panel = el('div', 'gallery')
  for (const [i, ending] of journey.endings.entries()) {
    const [image, hint, result] = clues[ending.id] ?? ['star', 'Take a different path.', '']
    if (seen.has(ending.id)) {
      panel.append(row(icon(image), ending.title, result))
    } else {
      const secret = el('details', 'secret')
      const summary = el('summary')
      summary.append(icon('feather'), el('span', '', 'Ending ' + (i + 1)), el('span', 'hint'))
      secret.append(summary, el('p', '', hint))
      panel.append(secret)
    }
  }
  return panel
}

export function showJournal(journey: Journey, page: Page, seen: Set<string>) {
  const trail = el('div', 'trail')
  trail.append(el('p', 'goal', goal.mission))
  for (let i = 0; i < page.walk.length; i++) {
    const via = page.walk[i + 1]?.via
    if (!via || !('choice' in via)) continue
    const here = journey.page(page.walk.slice(0, i + 1))
    const cue = here.actions.find(c => c.id === via.choice)!
    const n = Math.abs(cue.change)
    const cost = n ? (cue.change > 0 ? '+' : '−') + sparkCount(n) : ''
    trail.append(row(icon(cue.icon), here.screen.title, [cue.label, cost, cue.detail].filter(Boolean).join(' · ')))
  }
  trail.append(row(icon(page.screen.ending ? 'star' : 'feather'), page.screen.title,
    page.screen.ending ? 'Journey complete' : 'You are here'))

  const endings = gallery(journey, seen)
  const tabs = el('div', 'tabs')
  const history = button('Journey', () => openPage(false))
  const collection = button(`Endings  ${seen.size}/${journey.endings.length}`, () => openPage(true))
  function openPage(index: boolean) {
    history.setAttribute('aria-pressed', String(!index))
    collection.setAttribute('aria-pressed', String(index))
    trail.hidden = index
    endings.hidden = !index
    pages.scrollTop = 0
  }
  tabs.append(history, collection)
  openPage(Boolean(page.screen.ending))
  show('journal', 'Trail journal', tabs, trail, endings)
}

export function showSettings(restart: () => void) {
  const themes = el('div', 'variants')
  for (const option of config.variants) {
    const b = button(option.label, () => {
      variant = option.id
      useVariant(variant)
      for (const item of themes.children) item.setAttribute('aria-pressed', String(item === b))
    }, 'small')
    b.setAttribute('aria-pressed', String(variant === option.id))
    themes.append(b)
  }
  const motion = button('', () => {
    setReducedMotion(!reduced())
    motion.textContent = reduced() ? 'Reduced motion' : 'Full motion'
  }, 'small')
  motion.textContent = reduced() ? 'Reduced motion' : 'Full motion'
  const controls = el('p', '', 'Choose with numbers, or use the arrow keys and Enter. Click or tap a choice. P shows your party and pack. J opens your journal. Esc opens or closes the menu.')
  const startOver = button('Restart journey', () => {
    show('settings', 'Start over?', el('p', '', 'You’ll return to the pass. Discovered endings stay in your journal.'),
      button('Restart', () => { book.close(); restart() }, 'small'), button('Keep going', () => book.close(), 'small'))
  }, 'small')
  show('settings', names.game, el('h3', 'eyebrow', 'Color theme'), themes, motion, el('h3', 'eyebrow', 'Controls'), controls, startOver)
}
