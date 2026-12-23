import { connectHost, makeSave } from '@pof-std/engine-host'
import type { Walk } from '@pof-std/story-engine'
import manifest from './game.poof.json'
import { gear, type Item } from './chapters.ts'
import { begin, buildStory, decide, readScene, type Scene } from './story.ts'
import { modes, personalize, readTheme, resources } from './theme.ts'
import { symbol } from './symbols.ts'
import { showLandscape, landChoice, reduced } from './weather.ts'

declare global {
  interface Window { __game: { ready: boolean; state: () => object } }
}

const el = (id: string) => document.getElementById(id)!
const dialog = document.querySelector('dialog')!
const actions = el('actions')
const meters = el('meters')
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const dayName = (day: number, night: boolean) => 'Day ' + day + (night ? ' · Evening' : ' · Morning')
const icon = (item: Item) => {
  const pos = gear.indexOf(item)
  return `<span aria-hidden="true" class="item" style="background-position:${pos % 4 * 100 / 3}% ${Math.floor(pos / 4) * 100 / 3}%"></span>`
}

let mode = 'default'
let theme = readTheme()
let story = buildStory(theme)
let walk = begin(story.game)
let scene = readScene(story, walk)
let panel = ''
let unlockedAt = 0
// Endings found on this and earlier visits. Only their names are saved, so a reload starts a fresh expedition.
const found = new Set<string>()
const endings = story.game.screens.filter(s => s.ending)
const endingCount = () => `${found.size} of ${endings.length} endings found`
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: manifest.version })
const stored = host.hello().then(async reply => {
  if (!reply.ok) return false
  host.ready()
  if (!reply.value.stores.includes('host')) return false
  const save = await host.saves.get('auto-1')
  if (save.ok && save.value.v === 1 && Array.isArray(save.value.payload)) {
    for (const id of save.value.payload) if (endings.some(e => e.locationId === id)) found.add(id)
  }
  return true
})

async function remember(id: string) {
  if (found.has(id)) return
  found.add(id)
  if (await stored) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: [...found], playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
  }
}

window.__game = {
  ready: false,
  state: () => ({
    scene: scene.place, ending: scene.ending ?? null, day: scene.day, phase: scene.night ? 'evening' : 'morning',
    days: theme.goal.days, hero: theme.names.hero, mode, ...scene.flags,
    choices: scene.choices.map(c => c.label), panel, title: scene.title, path: picks(walk), endingsFound: found.size,
  }),
}

function picks(path: Walk) {
  return path.flatMap(s => s.via && 'choice' in s.via ? [s.via.choice] : [])
}

function updateMeters(before?: Scene) {
  const cap = theme.tuning.capacity
  meters.innerHTML = resources.map(key => {
    const n = Number(scene.flags[key])
    const label = escape(theme.names[key])
    return `<div id="${key}" class="meter ${n <= 2 ? 'danger' : ''}" style="--tone:var(--${key})"
        role="meter" aria-label="${label}" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${cap}">
      ${symbol(key)}
      <div class="readout">
        <div class="values"><span>${label}</span><span class="score"><b>${n}</b>/${cap}</span></div>
        <div class="bar">${Array.from({ length: cap }, (_, i) => `<i class="${i < n ? 'full' : ''}"></i>`).join('')}</div>
      </div>
    </div>`
  }).join('')
  if (before && !reduced.matches) {
    for (const key of resources) {
      const by = Number(scene.flags[key]) - Number(before.flags[key])
      if (by === 0) continue
      const meter = el(key)
      meter.animate([
        { transform: 'translateY(0)' },
        { transform: by > 0 ? 'scale(1.09)' : 'translateX(-4px)', filter: 'brightness(1.65)', offset: .24 },
        { transform: by > 0 ? 'scale(.98)' : 'translateX(4px)', offset: .48 },
        { transform: 'none' },
      ], { duration: 500 })
      const pop = document.createElement('span')
      pop.className = 'pop ' + (by > 0 ? 'plus' : 'minus')
      pop.textContent = (by > 0 ? '+' : '−') + Math.abs(by)
      meter.append(pop)
      pop.animate([
        { opacity: 0, transform: 'translateY(-8px) scale(.5)' },
        { opacity: 1, transform: 'translateY(0) scale(1.2)', offset: .2 },
        { opacity: 1, transform: 'translateY(3px) scale(1)', offset: .65 },
        { opacity: 0, transform: 'translateY(15px)' },
      ], { duration: 1150, easing: 'ease-out' }).onfinish = () => pop.remove()
    }
  }
}

function preview(index: number) {
  if (dialog.open) return
  actions.querySelectorAll('.action').forEach((btn, i) => btn.classList.toggle('pointed', i === index))
  const choice = scene.choices[index]
  for (const key of resources) {
    const change = choice?.changes.find(s => s.key === key)?.delta ?? 0
    const n = Number(scene.flags[key])
    el(key).querySelectorAll('i').forEach((bar, i) => {
      bar.classList.toggle('extra', i >= n && i < n + change)
      bar.classList.toggle('spent', i < n && i >= n + change)
    })
  }
}

type Changes = Scene['choices'][number]['changes']
function effects(changes: Changes) {
  if (!changes.length) return '<span class="changes">No cost</span>'
  return '<span class="changes">' + changes.map(({ key, delta, empty }) => {
    const name = escape(theme.names[key])
    const sign = delta < 0 ? '−' : '+'
    if (empty) return `<span class="fatal" title="This ends the run">${symbol('warning')}−${-delta} ${name}<span class="sr"> runs out</span></span>`
    if (delta === 0) return `<span class="zero">${name} full</span>`
    return `<span class="${delta < 0 ? 'negative' : ''}">${sign}${Math.abs(delta)} ${name}</span>`
  }).join('') + '</span>'
}

const diamond = '<i aria-hidden="true" class="diamond"></i>'
function warning() {
  const { tuning: t, goal } = theme
  if (scene.place === 'sled') return 'Blizzard tonight. Keep one meter above ' + t.blizzardCost
  if (scene.place === 'ridge') {
    const signal = goal.days === 3 ? scene.flags.dawn === 'radio' : scene.flags.cache === 'flare'
    if (signal) return 'Your ' + (goal.days === 3 ? 'radio' : 'flare') + ' can signal for just 1 ' + escape(theme.names.warmth)
    return 'Last signal tonight. Keep one meter above ' + t.finalCost
  }
  if (scene.choices.every(c => c.changes.some(v => v.empty))) return 'No supplies to spare. Choose how your story ends.'
  return ''
}

function render(before?: Scene, item?: Item) {
  // The buttons are about to be replaced. A keyboard on one of them moves to the first new one.
  const keyboard = !!actions.querySelector(':focus-visible')
  const lost = scene.ending === 'bad'
  const { goal } = theme
  updateMeters(before)
  showLandscape(scene.image, lost, theme.palette.coatTint, scene.ending === 'good' && item === 'flare')
  el('heading').textContent = scene.title
  el('prose').textContent = scene.text
  el('condition').textContent = resources.map(key => theme.names[key] + ' ' + scene.flags[key]).join(', ')
  el('phase').innerHTML = scene.ending
    ? (lost ? 'Expedition lost' : 'Crew rescued') + diamond + 'Day ' + scene.day + ' of ' + goal.days
    : symbol(scene.night ? 'moon' : 'sun') + 'Day ' + scene.day + ' of ' + goal.days + diamond + (scene.night ? 'Evening' : 'Morning')
  el('phase').style.color = lost ? 'var(--loss)' : ''
  actions.classList.toggle('ending', !!scene.ending)
  el('hint').classList.remove('forecast')
  actions.setAttribute('aria-label', scene.ending ? 'Play again' : 'Choose your action')
  if (scene.ending) {
    void remember(scene.place)
    actions.innerHTML = `<button id="restart" class="primary">${symbol('replay')}Play again</button>
      <button id="recap" class="secondary">${symbol('journal')}View journal</button>`
    el('restart').onclick = () => reset(mode)
    el('recap').onclick = () => openPanel('journal')
    el('hint').innerHTML = `<span>${endingCount()}</span><span class="key control">${diamond}Press <kbd>R</kbd> to restart</span>`
  } else {
    actions.innerHTML = scene.choices.map((c, i) =>
      `<button class="action" aria-keyshortcuts="${i + 1}">
        ${icon(c.item)}
        <span class="description"><strong>${escape(c.label)}</strong>${effects(c.changes)}</span>
        <kbd aria-hidden="true">${i + 1}</kbd>
      </button>`).join('')
    actions.querySelectorAll('button').forEach((btn, i) => {
      btn.onclick = () => select(i)
      btn.onpointermove = e => {
        if (e.pointerType === 'mouse' && !btn.classList.contains('pointed')) preview(i)
      }
      btn.onpointerleave = () => preview(-1)
      btn.onfocus = () => { if (btn.matches(':focus-visible')) preview(i) }
      btn.onblur = () => preview(-1)
    })
    const forecast = warning()
    el('hint').classList.toggle('forecast', !!forecast)
    el('hint').innerHTML = `<span class="key control">${symbol('mouse')}Click or press <span class="enter-frame"><kbd>Tab</kbd> then</span> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> to choose</span>
      <span class="touch">Tap a choice</span>${diamond}<span class="tip">${forecast || 'Keep all meters above zero'}</span>`
  }
  if (keyboard) actions.querySelector('button')!.focus({ preventScroll: true })
  if (before && !reduced.matches) {
    el('chapter').animate([{ opacity: .2, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], {
      duration: 340, easing: 'ease-out',
    })
    Array.from(actions.children).forEach((b, i) => {
      b.animate([{ opacity: .3, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
        { delay: i * 55, duration: 320, fill: 'backwards', easing: 'ease-out' })
    })
  }
}

function select(index: number) {
  if (dialog.open || performance.now() < unlockedAt) return
  const chosen = scene.choices[index]
  if (!chosen) return
  const old = scene
  const button = actions.children[index]
  walk = decide(story.game, walk, chosen.id)
  scene = readScene(story, walk)
  unlockedAt = performance.now() + 320
  landChoice(button, scene.ending)
  render(old, chosen.item)
}

function reset(nextMode: string) {
  if (dialog.open) dialog.close()
  mode = nextMode
  theme = readTheme(mode)
  story = buildStory(theme)
  walk = begin(story.game)
  scene = readScene(story, walk)
  showRun()
}

function showRun() {
  unlockedAt = 0
  for (const [k,v] of Object.entries(theme.palette)) document.documentElement.style.setProperty('--' + k, v)
  document.title = el('name').textContent = theme.names.game
  render()
}

function journal() {
  const { names } = theme
  const entries = scene.history.flatMap(e => {
    if (e.kind !== 'choice') return []
    const at = e.step
    const prev = readScene(story, walk.slice(0, at + 1))
    const via = walk[at + 1].via!
    const choice = prev.choices.find(c => 'choice' in via && c.id === via.choice)!
    return [`<div class="entry">${icon(choice.item)}<div>
      <small>${dayName(prev.day, prev.night)} · ${escape(prev.title)}</small>
      <b>${escape(e.label)}</b>${effects(choice.changes)}</div></div>`]
  })
  const record = found.size ? `<h3>${endingCount()}</h3>
    <ol class="endings">${endings.map(e => found.has(e.locationId)
      ? `<li class="recorded">${escape(e.title)}</li>`
      : '<li aria-label="Undiscovered">···</li>').join('')}</ol>` : ''
  return `<p><b>${escape(names.hero)}</b>, ${escape(names.role)}, with ${escape(names.cook)} and ${escape(names.scout)}</p>
    <p>${escape(personalize(theme.goal.mission, theme))}</p><hr>
    <h3>${scene.ending ? 'Outcome' : dayName(scene.day, scene.night)} · ${escape(scene.title)}</h3>
    <p>${escape(scene.text)}</p>
    ${record}
    ${entries.length ? '<h3>Decisions</h3>' + entries.reverse().join('') : '<p>Your choices will appear here.</p>'}`
}

function guide() {
  const { names, goal, tuning } = theme
  return `<p>You’re ${escape(names.hero)}, the crew’s ${escape(names.role)}. Choose once each morning and evening for ${goal.days} days.</p>
    <p>Keep ${escape(names.food)}, ${escape(names.warmth)} and ${escape(names.morale)} above zero. Each holds up to ${tuning.capacity}. A triangle beside a cost means it ends your run.</p>
    <p>Tap or click a choice, press <b>1–3</b>, or move with <b>arrow keys</b> and press <b>Enter</b>. Open the journal with <b>J</b>. Close this page with <b>Esc</b>.</p>
    <hr><h3>Difficulty</h3>
    <div class="buttons">${modes.map(({label,id},i) => `<button class="mode" data-mode="${i}" aria-pressed="${id === mode}">${escape(label)}</button>`).join('')}</div>
    <p id="modeInfo"></p>
    <div class="buttons"><button class="primary" id="startMode">Start new run</button><button class="secondary" id="resume">Back</button></div>`
}

function openPanel(which: 'help' | 'journal') {
  if (dialog.open) return
  preview(-1)
  panel = which
  el('panelTitle').textContent = which === 'journal' ? 'Field journal' : 'How to play'
  el('panel').innerHTML = which === 'journal' ? journal() : guide()
  if (which === 'help') {
    let choice = mode
    function describe(id: string) {
      choice = id
      const { tuning: t, names } = readTheme(id)
      el('modeInfo').textContent = resources.map(k => names[k] + ' ' + t[k]).join(' · ') + ' · Blizzard cost ' + t.blizzardCost
      document.querySelectorAll<HTMLButtonElement>('.mode').forEach(b => {
        b.setAttribute('aria-pressed', String(modes[Number(b.dataset.mode)].id === id))
        b.onclick = () => describe(modes[Number(b.dataset.mode)].id)
      })
    }
    describe(choice)
    el('startMode').onclick = () => reset(choice)
    el('resume').onclick = () => dialog.close()
  }
  dialog.showModal()
  dialog.scrollTop = 0
}

el('emblem').innerHTML = symbol('mountain')
el('journal').innerHTML = symbol('journal') + '<span>Journal</span>'
el('help').innerHTML = symbol('help')
el('close').innerHTML = symbol('close')
el('journal').onclick = () => openPanel('journal')
el('help').onclick = () => openPanel('help')
el('close').onclick = () => dialog.close()
dialog.onclose = () => { panel = '' }
dialog.onclick = e => { if (e.target === dialog) dialog.close() }

window.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
  if (dialog.open) {
    if ((e.code === 'KeyJ' && panel === 'journal') || (e.key === '?' && panel === 'help')) dialog.close()
    return
  }
  const digit = /^(?:Digit|Numpad)([1-3])$/.exec(e.code)
  if (digit) select(Number(digit[1]) - 1)
  else if (e.code === 'KeyJ') openPanel('journal')
  else if (e.key === '?' || e.code === 'KeyH') openPanel('help')
  else if (scene.ending && e.code === 'KeyR') reset(mode)
  else if (e.key.startsWith('Arrow')) {
    const buttons = Array.from(actions.querySelectorAll('button'))
    const index = buttons.findIndex(b => b === document.activeElement)
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown'
    const next = index < 0 ? forward ? 0 : buttons.length - 1 : (index + (forward ? 1 : -1) + buttons.length) % buttons.length
    buttons[next].focus()
  } else return
  e.preventDefault()
})

showRun()
// The sandbox may require user activation before it can receive keyboard input.
const showEntryHint = () => document.body.classList.toggle('outside', !document.hasFocus())
showEntryHint()
window.addEventListener('focus', showEntryHint)
window.addEventListener('blur', showEntryHint)
window.__game.ready = true
