import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { buildStory } from './story.ts'
import { loadTheme, type EndingId } from './theme.ts'
import { Run } from './run.ts'
import { applyTheme, byId, decision, ending, reveal, select, supplies } from './view.ts'
import { openBook, type Page } from './book.ts'
import { rollDie } from './dice.ts'
import { atmosphere, burst, chime, clearEffects, impact, reduced, resourceChange, tallLayout } from './effects.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const handshake = host.hello()
let adventure = buildStory(loadTheme())
const pictures: Record<string, string> = {
  bridge: 'bridge', wolf: 'wolf', mill: 'mill', stair: 'stair', gate: 'gate',
  bell: 'belfry', ring: 'home', free: 'flight', song: 'song', lost: 'night',
}
let run: Run
// Only the endings survive Play again and a reload. An edited story keeps those it still has.
const found = new Map<EndingId, string>()
const stored = handshake.then(async reply => {
  if (!reply.ok || !reply.value.stores.includes('host')) return false
  const save = await host.saves.get('auto-1')
  if (save.ok && save.value.v === 1 && Array.isArray(save.value.payload)) {
    for (const id of save.value.payload) if (Object.hasOwn(adventure.theme.twist.endings, id)) found.set(id, pictures[id])
  }
  return true
})

async function remember(id: EndingId) {
  if (found.has(id)) return
  found.set(id, pictures[id])
  if (await stored) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: [...found.keys()], playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
  }
}
let selected = 0
let rolling = false
let page: Page | undefined
let returnFocus: HTMLElement | undefined

function refreshAir() {
  atmosphere(run.location.locationId, adventure.theme.look.weather)
}

function setScene() {
  const name = run.location.locationId
  const board = byId('board')
  if (board.dataset.scene === name) return
  clearEffects()
  const image = new Image()
  image.alt = ''
  image.src = './art/' + pictures[name] + '.webp'
  const previous = byId('world').querySelector('img:last-child')!
  byId('world').appendChild(image)
  if (reduced.matches) previous.remove()
  else image.animate([{ opacity: 0 }, { opacity: 1 }],
    { duration: 540, easing: 'ease-out' }).onfinish = () => previous.remove()
  board.dataset.scene = name
  refreshAir()
  if (run.location.ending?.kind === 'good') chime()
}

function show() {
  setScene()
  supplies(run)
  if (run.phase === 'end') {
    const id = run.location.locationId as EndingId
    void remember(id)
    ending(run, found.size)
  } else if (run.phase === 'result') reveal(run, false)
  else decision(run, selected)
}

function start() {
  const { theme } = adventure
  applyTheme(theme)
  const seed = theme.tuning.seed || crypto.getRandomValues(new Uint32Array(1))[0]
  selected = 0
  run = new Run(adventure, seed)
  if (byId('board').dataset.scene === 'bridge') refreshAir()
  show()
}

async function toss() {
  rolling = true
  const from = document.querySelector(run.canReroll ? '.reroll' : '.primary .die')!.getBoundingClientRect()
  const hearts = run.hearts, luck = run.luck
  const result = run.roll(selected)
  reveal(run, true)
  if (!reduced.matches) await rollDie(from, document.querySelector('.toss')!, result.value)
  rolling = false
  show()
  impact(result.ok, result.value === 20 || result.value === 1)
  resourceChange('hearts', run.hearts - hearts)
  resourceChange('luck', run.luck - luck)
}

function book(next?: Page) {
  if (!page && document.activeElement instanceof HTMLButtonElement) {
    returnFocus = document.activeElement
  }
  page = page === next ? undefined : next
  if (page) openBook(run, page, found)
  else {
    byId('veil').hidden = true
    byId('board').inert = false
    const target = returnFocus?.isConnected ? returnFocus : byId('play')
    returnFocus = undefined
    target.focus({ preventScroll: true })
  }
}

// Mouse, touch and keyboard use exactly the same actions.
function input(action: string, index = 0) {
  if (rolling) return
  if (action === 'journal' || action === 'rules') return book(action)
  if (page) {
    if (action === 'season' && !run.rolls.length) {
      const { id } = adventure.theme.variants[index]
      adventure = buildStory(loadTheme(id))
      start()
      openBook(run, 'rules', found)
      byId('book').querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
    }
    if (action === 'close') book()
    return
  }
  if (action === 'go') {
    if (run.phase === 'end') start()
    else if (run.phase === 'result') {
      const before = run.hearts
      run.proceed()
      selected = run.location.ending ? run.last!.index : 0
      show()
      resourceChange('hearts', run.hearts - before)
    } else toss()
  } else if (action === 'pick' && run.phase === 'choose') {
    selected = (index + 3) % 3
    select(run, selected)
    burst(document.querySelector('.card[aria-pressed=true] .portrait')!, 'var(--accent)', 10, .57)
  } else if (action === 'reroll' && run.canReroll) toss()
}

document.addEventListener('click', event => {
  const target = event.target as HTMLElement
  const button = target.closest<HTMLButtonElement>('[data-do]')
  if (button) input(button.dataset.do!, Number(button.dataset.index))
  else if (target === byId('veil')) book()
})

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.repeat) {
    if (e.code === 'Space' || e.code === 'Enter') e.preventDefault()
    return
  }
  if (e.code === 'Escape' && page) return book()
  if (e.code === 'KeyJ') return input('journal')
  if (e.key === '?' || e.code === 'KeyH') return input('rules')
  if (page) {
    // Keep Tab inside the book, including its scrollable text.
    if (e.code === 'Tab') {
      const stops = byId('book').querySelectorAll<HTMLElement>('button, summary, [tabindex="0"]')
      const first = stops[0], last = stops[stops.length - 1]
      if (e.target === byId('book') || e.target === (e.shiftKey ? first : last)) {
        e.preventDefault()
        const destination = e.shiftKey ? last : first
        destination.focus()
      }
    }
    return
  }
  // Keep native activation on tools, reroll and unselected cards.
  if (e.target instanceof HTMLButtonElement) {
    if (e.code === 'Enter') return
    if (e.code === 'Space' && !e.target.matches('.primary, .card[aria-pressed=true]')) return
  }
  if (e.code === 'Space' || e.code === 'Enter') input('go')
  else if (/^[123]$/.test(e.key)) input('pick', Number(e.key) - 1)
  else if (['ArrowDown', 'ArrowRight'].includes(e.code)) input('pick', selected + 1)
  else if (['ArrowUp', 'ArrowLeft'].includes(e.code)) input('pick', selected - 1)
  else if (e.code === 'KeyR') input('reroll')
  else return
  if (!rolling && run.phase === 'choose' && e.target instanceof HTMLButtonElement) {
    document.querySelector<HTMLElement>('.card[aria-pressed=true]')?.focus({ preventScroll: true })
  }
  e.preventDefault()
})

window.__game = {
  ready: false,
  state: () => ({
    phase: page ?? (rolling ? 'rolling' : run.phase), scene: run.location.locationId,
    chapter: run.chapter.n, hearts: run.hearts, luck: run.luck, seed: run.rng.seed,
    rolls: run.rolls.length, hero: adventure.theme.party[selected].name, ending: run.location.ending?.kind,
    variant: adventure.theme.variant, items: run.collection.map(item => item.id),
    endings: [...found.keys()],
    ...(run.phase === 'choose' ? {
      odds: [0,1,2].map(i => run.inspect(i).chance), target: run.inspect(selected).target,
    } : {}),
    last: run.last,
  }),
}

start()
reduced.addEventListener('change', () => {
  if (reduced.matches) clearEffects()
  refreshAir()
})
tallLayout.addEventListener('change', refreshAir)
window.__game.ready = true
void handshake.then(reply => { if (reply.ok) host.ready() })
for (const name of new Set(Object.values(pictures))) {
  const image = new Image()
  image.src = './art/' + name + '.webp'
}
