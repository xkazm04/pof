import { connectHost, makeSave, type HostClient } from '@pof-std/engine-host'
import { historyOf, type Play } from '@pof-std/story-engine'
import manifest from './game.poof.json' with { type: 'json' }
import theme from './theme.json' with { type: 'json' }
import { goal, names, story } from './story.ts'
import { element, color, finishTyping, icon } from './effects.ts'

const panel = element<HTMLDialogElement>('panel')
const content = element('content')
const endings = story.screens.filter(s => s.ending)
export const art = { good: 'dawn', neutral: 'return', bad: 'loop' }

const gallery = element<HTMLDialogElement>('gallery')
element('leave-picture').onclick = () => gallery.close()
gallery.onclick = e => { if (e.target === gallery) gallery.close() }

function picture(title: string, file: string) {
  element<HTMLImageElement>('picture').src = file
  element('picture-title').textContent = title
  gallery.showModal()
}

export const preferences = {
  look: 0,
  instant: false,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}

let host: HostClient | undefined
const started = performance.now()

// Only the set of collected endings persists. No past scene or flags can leak into an edited story.
export const album = {
  seen: new Set<string>(),
  collect(id: string) {
    if (this.seen.has(id)) return
    this.seen.add(id)
    store()
  },
}

function store() {
  if (!host) return
  const save = makeSave({
    gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
    playMs: Math.round(performance.now() - started), at: new Date().toISOString(),
    payload: { endings: [...album.seen] },
  })
  void host.saves.put('host', save)
}

export async function connect() {
  if (parent === window) return
  const client = connectHost(parent, { gameId: manifest.id, engineVersion: '0.1.0' })
  const hello = await client.hello()
  if (!hello.ok) return
  if (hello.value.stores.includes('host')) {
    const saved = await client.saves.get('auto-1')
    const found = saved.ok && (saved.value.payload as { endings?: unknown })?.endings
    const dirty = album.seen.size > 0
    if (Array.isArray(found)) {
      for (const screen of endings) if (found.includes(screen.id)) album.seen.add(screen.id)
    }
    host = client
    if (dirty) store()
  }
  return client
}

function open(title: string) {
  finishTyping()
  element('heading').textContent = title
  content.replaceChildren()
  panel.showModal()
  content.scrollTop = 0
}

function add(tag: string, text: string) {
  const part = document.createElement(tag)
  part.textContent = text
  content.append(part)
  return part
}

function control(label: string, callback: (btn: HTMLButtonElement) => void) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'small'
  btn.textContent = label
  btn.onclick = () => callback(btn)
  return btn
}

export function journal(play: Play, rewind: (index: number) => void) {
  open('Travel journal')
  add('p', goal)
  add('h3', 'Endings · ' + album.seen.size + ' / ' + endings.length)
  const row = add('div', '')
  row.className = 'album'
  endings.forEach((s, i) => {
    const file = './art/' + art[s.ending!.kind] + '.webp'
    const card = control('', () => picture(s.title, file))
    card.className = 'print'
    card.disabled = !album.seen.has(s.id)
    const preview = document.createElement('span')
    if (card.disabled) {
      preview.append(icon('lock'))
    } else {
      preview.style.backgroundImage = 'url(' + file + ')'
      card.title = 'View illustration'
      card.setAttribute('aria-haspopup', 'dialog')
    }
    card.append(preview, card.disabled ? 'Ending ' + (i + 1) : s.title)
    row.append(card)
  })
  add('h3', 'Conversation')
  if (play.walk.length > 1) add('p', 'Select a reply to return to that decision.').className = 'note'
  const past = historyOf(story, { ...play, line: 12 })
  for (const entry of past) {
    if (entry.kind === 'line') {
      const prefix = entry.roleId === 'conductor' ? names.conductor + ' — ' : ''
      add('p', prefix + entry.text)
    } else {
      const back = control('↶  ' + names.hero + ' — ' + entry.label, () => {
        panel.close()
        rewind(entry.step)
      })
      content.append(back)
    }
  }
}

export function settings(restart: () => void) {
  open('Settings')
  add('h3', 'Station lights')
  const row = add('div', '')
  row.className = 'switches'
  theme.variants.forEach((variant, i) => {
    const choose = control(variant.label, () => {
      preferences.look = i
      color(i)
      Array.from(row.children).forEach((btn, n) => btn.setAttribute('aria-pressed', String(n === i)))
    })
    choose.setAttribute('aria-pressed', String(preferences.look === i))
    row.append(choose)
  })
  add('h3', 'Reading')
  const toggles = add('div', '')
  toggles.className = 'switches'
  function toggle(key: 'instant' | 'reduced', label: string) {
    const btn = control(label, () => {
      preferences[key] = !preferences[key]
      document.documentElement.classList.toggle('reduce', preferences.reduced)
      btn.setAttribute('aria-pressed', String(preferences[key]))
    })
    btn.setAttribute('aria-pressed', String(preferences[key]))
    toggles.append(btn)
  }
  toggle('instant', 'Instant text')
  toggle('reduced', 'Reduced motion')
  add('h3', 'Controls')
  add('p', 'Click, tap or press 1–3 to reply. Use ↑ ↓ and Enter to choose. Space completes a line. Backspace goes back.')
  add('p', 'L opens the journal. Esc opens settings or closes a panel.')
  const reset = control('Start over', () => {
    panel.close()
    restart()
  })
  content.append(reset)
}
