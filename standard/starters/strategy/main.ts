import { connectHost, makeSave } from '@pof-std/engine-host'
import { hereOf, type FlagState, type Walk } from '@pof-std/story-engine'
import manifest from './game.poof.json' with { type: 'json' }
import theme from './theme.json' with { type: 'json' }
import { changes, grainDue, inspect, newSeason, resources, settings, type Resource } from './kingdom.ts'
import { celebrate, climate, feedback, motion, setMotion } from './motion.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const escapeHTML = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const icon = (id: string, label = '') => `<img src="./art/${encodeURIComponent(id)}.webp" alt="${escapeHTML(label).replaceAll('"', '&quot;')}">`
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: manifest.version })
// The most lanterns lit in one season, on this and earlier visits. Nothing else is saved.
const stored = host.hello().then(async reply => {
  if (!reply.ok || !reply.value.stores.includes('host')) return false
  const save = await host.saves.get('auto-1')
  const lit = save.ok && save.value.v === 1 ? (save.value.payload as { lanterns?: unknown } | null)?.lanterns : undefined
  if (typeof lit === 'number' && lit <= resources.length) best = Math.max(best, lit)
  return true
})

async function remember(lit: number) {
  if (lit <= best) return
  best = lit
  if (await stored) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: { lanterns: best }, playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
  }
}

let variant = 0
let season = newSeason(theme)
let walk: Walk = season.start
let view = inspect(season, walk)
let resolving = false
let best = -1
let previewed = -1
let page = ''
const dialog = document.querySelector('dialog')!
const stage = $('kingdom')
const choices = $('decrees')

function renderCourt() {
  const { names, palette } = season.config
  for (const [k, color] of Object.entries(palette)) {
    if (typeof color === 'string') document.documentElement.style.setProperty('--' + k, color)
  }
  document.querySelector('h1')!.textContent = document.title = names.game
  $('hero').textContent = names.hero
  $('stocks').innerHTML = resources.map(key => `
    <div class="stock" id="${key}" role="meter" aria-labelledby="name-${key}" aria-valuemin="0" aria-valuemax="${season.config.tuning.capacity}">
      ${icon(key)}
      <div class="meter">
        <div class="reading"><span id="name-${key}">${escapeHTML(names[key])}</span><b></b></div>
        <div class="segments" aria-hidden="true"></div>
      </div>
    </div>`).join('')
  for (const k of resources) $(k).style.setProperty('--bar', palette.bars[k])
}

// A renamed title or resource can be wider than its share of a phone header.
// Measure at the normal CSS size and only shrink labels that need the space.
function fitLabels() {
  const labels = Array.from(document.querySelectorAll<HTMLElement>('h1, #hero, .reading span'))
  for (const label of labels) label.style.fontSize = ''
  const sizes = labels.map(label => {
    if (label.scrollWidth <= label.clientWidth) return
    const size = parseFloat(getComputedStyle(label).fontSize)
    return Math.max(10, Math.floor(size * label.clientWidth / label.scrollWidth))
  })
  labels.forEach((label, i) => {
    if (sizes[i]) label.style.fontSize = sizes[i] + 'px'
  })
}
window.addEventListener('resize', fitLabels)

function renderStocks() {
  previewed = -1
  const { tuning, goal, names } = season.config
  for (const k of resources) {
    const n = Number(view.flags[k])
    const stock = $(k)
    stock.classList.toggle('low', n <= goal.minimum + 1)
    stock.setAttribute('aria-valuenow', String(n))
    stock.setAttribute('aria-valuetext', `${n} of ${tuning.capacity}`)
    stock.title = `${names[k]} · ${n} of ${tuning.capacity} · ${goal.lanternAt}+ for a lantern`
    stock.querySelector('b')!.textContent = String(n)
    stock.querySelector('.segments')!.innerHTML = Array.from({ length: tuning.capacity }, (_, i) =>
      i < n ? '<i class="full"></i>' : '<i></i>').join('')
  }
  fitLabels()
}

function preview(index: number) {
  if (index === previewed || (index !== -1 && stage.classList.contains('depart'))) return
  previewed = index
  const forecast = view.choices[index]
  for (const k of resources) {
    const next = Number(forecast ? hereOf(forecast.next)!.flags[k] : view.flags[k])
    $(k).querySelectorAll('i').forEach((pip, i) => {
      pip.classList.toggle('increase', i < next && !pip.classList.contains('full'))
      pip.classList.toggle('decrease', i >= next && pip.classList.contains('full'))
    })
  }
}

function impacts(list: ReturnType<typeof changes>, full: Resource[] = []) {
  const amounts = list.map(({ key, value }) => {
    const n = Math.abs(value)
    const spoken = `${value < 0 ? 'Lose' : 'Gain'} ${n} ${escapeHTML(theme.names[key])}.`
    return `<span class="${value < 0 ? 'cost' : 'gain'}">${icon(key)}
      <span class="sr">${spoken}</span><span aria-hidden="true">${value < 0 ? '−' : '+'}${n}</span></span>`
  })
  for (const key of full) amounts.push(`<span class="capped">${icon(key, theme.names[key])} Full</span>`)
  return `<span class="impacts">${amounts.join('')}</span>`
}

function renderChoices() {
  choices.innerHTML = view.choices.map(({ label, changes, full, danger }, i) => `
    <button class="decree${danger ? ' danger' : ''}" aria-keyshortcuts="${i + 1}" ${danger ? 'title="This decree ends your reign."' : ''}>
      <kbd>${i + 1}</kbd>
      <span class="label">${escapeHTML(label)}</span>
      ${danger ? '<span class="warning">!<span class="sr"> Ends your reign</span></span>' : ''}
      ${impacts(changes, full)}
    </button>`).join('')
  choices.querySelectorAll('button').forEach((button, i) => {
    button.onclick = () => rule(i)
    // Keep the new stocks readable until the mouse actually moves again.
    button.onpointermove = e => { if (e.pointerType === 'mouse') preview(i) }
    button.onpointerleave = () => preview(-1)
    button.onfocus = () => preview(i)
    button.onblur = () => preview(-1)
  })
}

function renderVisitor() {
  const { speaker } = view
  const { names, court } = season.config
  const actor = $('actor')
  if (!speaker) {
    actor.replaceChildren()
    return
  }
  const { office, portrait } = court[speaker]
  actor.innerHTML = `<div class="visitor ${encodeURIComponent(portrait)}">
    <div class="portrait">${icon(portrait)}</div>
    <div class="plaque">
      <strong>${escapeHTML(names[speaker])}</strong>
      <span>${escapeHTML(office)}</span>
    </div>
  </div>`
}

function objective() {
  const { goal } = season.config
  return `${escapeHTML(goal.title)} with every resource above ${goal.minimum - 1}`
}

function lanterns(flags: FlagState) {
  const { names, goal } = season.config
  const lit = resources.filter(k => Number(flags[k]) >= goal.lanternAt)
  const row = resources.map(key => `
    <span class="${lit.includes(key) ? 'lit' : 'unlit'}">
      ${icon('lantern')} ${escapeHTML(names[key])}
      <span class="sr">${lit.includes(key) ? 'lit' : 'unlit'}</span>
    </span>`).join('')
  return {
    count: lit.length,
    html: `<div class="lanterns">${row}</div>
      <div class="challenge">${lit.length === 3 ? 'All three lanterns burn through the longest night.' : `Each resource at ${goal.lanternAt} or more lights a lantern.`}</div>`,
  }
}

function render() {
  view = inspect(season, walk)
  const { screen, week, weeks, speech, speaker } = view
  const { names, twist } = season.config
  const ending = screen.ending
  const win = ending?.kind === 'good'
  $('festival').replaceChildren()
  const frost = week >= twist.week
  const due = grainDue(season.config, week)
  stage.dataset.result = ending ? (win ? 'won' : 'lost') : 'ruling'
  stage.classList.toggle('frozen', frost || win)
  climate(frost || win, !!ending && !win)
  renderStocks()
  renderVisitor()
  $('title').textContent = screen.title
  $('speech').textContent = speaker ? `“${speech}”` : speech
  $('date').innerHTML = ending
    ? (win ? icon('crown') + 'Victory' : 'Reign ended') + `<i></i> Week ${week}`
    : `${icon(frost ? 'snow' : 'leaf')}${escapeHTML(names.season)} <i></i> Week ${week} of ${weeks}`
  $('objective').innerHTML = `${icon('snow')}<span>${objective()}</span>`
  let outcome = ''
  if (ending) {
    const drained = resources.filter(k => Number(view.flags[k]) < season.config.goal.minimum)
    const reward = lanterns(view.flags)
    const reason = drained.map(k => names[k]).join(' & ') + (season.config.goal.minimum === 1
      ? ' ran out.' : ` fell below ${season.config.goal.minimum}.`)
    outcome = win ? `Victory. ${reward.count} of 3 lanterns lit.` : `Reign ended. ${reason}`
    choices.innerHTML = `${win ? reward.html : `<p class="verdict">${escapeHTML(reason)}</p>`}
      <button class="decree" id="again" aria-keyshortcuts="r">Play again <kbd>R</kbd></button>
      <button class="history" id="review" aria-haspopup="dialog">${icon('book')} View chronicle</button>`
    $('again').onclick = () => restart(variant)
    $('review').onclick = openBook
    $('objective').innerHTML = ''
    if (win) {
      void remember(reward.count)
      celebrate(reward.count)
    }
  } else {
    renderChoices()
    if (due) $('objective').innerHTML = `${icon('snow')}<span>${escapeHTML(twist.name)} · −${due} ${escapeHTML(names.grain)} per week included</span>`
    else if (week + 1 === twist.week && week < weeks && twist.grainPerWeek) {
      $('objective').innerHTML = `${icon('snow')}<span>${escapeHTML(twist.name)} next week · −${twist.grainPerWeek} ${escapeHTML(names.grain)} each week</span>`
    }
    else if (best >= 0) $('objective').innerHTML = `${icon('lantern')}<span>For three lanterns, finish with ${season.config.goal.lanternAt}+ of each resource</span>`
  }
  const stats = resources.map(k => names[k] + ' ' + view.flags[k]).join(', ')
  const context = outcome || `${$('objective').textContent}.`
  $('announcement').textContent = `Week ${week}. ${stats}. ${context} ${screen.title}. ${speaker ? names[speaker] + '. ' : ''}${speech}`
}

// One press commits exactly the walk used to preview this choice.
function rule(index: number) {
  const choice = view.choices[index]
  if (!choice || resolving || dialog.open) return
  resolving = true
  const button = choices.querySelectorAll('button')[index]!
  const keyboard = button.matches(':focus-visible')
  button.classList.add('sealed')
  preview(-1)
  feedback(button, choice.changes, choice.danger)
  stage.classList.add('depart')
  window.setTimeout(() => {
    walk = choice.next
    render()
    stage.classList.remove('depart')
    if (keyboard) ($('again') || choices.querySelector('button'))?.focus({ preventScroll: true })
  }, motion() ? 200 : 0)
  window.setTimeout(() => { resolving = false }, motion() ? 390 : 230)
}

function restart(index: number) {
  if (resolving) return
  variant = index
  season = newSeason(theme, index)
  walk = season.start
  dialog.close()
  renderCourt()
  render()
}

function modal(heading: string, content: string) {
  page = heading
  $('modal-heading').textContent = heading
  $('pages').innerHTML = content
  if (!dialog.open) dialog.showModal()
  $('pages').scrollTop = 0
}

function openBook() {
  if (resolving) return
  const { names, twist, tuning } = season.config
  const list: string[] = []
  for (let i = 1; i < walk.length; i += 2) {
    const before = walk[i - 1]!
    const { flags, via, screen } = walk[i]!
    const s = season.game.screens.find(s => s.id === before.screen)!
    const record = season.game.screens.find(s => s.id === screen)!
    if (!via || !('choice' in via)) continue
    list.push(`<li>
      <span>Week ${(i + 1) / 2} · ${escapeHTML(s.title)}</span>
      <div>${escapeHTML(via.label)} ${impacts(changes(before.flags, flags))}</div>
      <p>${escapeHTML(record.happens)}</p>
    </li>`)
  }
  modal('Royal chronicle', `<p><b>${objective()}.</b> Each resource holds up to ${tuning.capacity}.</p>
    <p>${icon('lantern')} Finish with ${season.config.goal.lanternAt} or more of any resource to light its lantern. ${best >= 0 ? `Best <b>${best} / 3</b>` : ''}</p>
    ${twist.grainPerWeek && twist.week <= season.weeks ? `<p>${icon('snow')} ${escapeHTML(twist.name)} costs ${twist.grainPerWeek} ${escapeHTML(names.grain)} each week from week ${twist.week}. Choices show the total change.</p>` : ''}
    ${list.length ? `<ol>${list.reverse().join('')}</ol>` : '<p class="empty">Your first decree will be recorded here.</p>'}
    <button id="back" class="decree">Return to court</button>`)
  $('back').onclick = () => dialog.close()
}

function options() {
  if (resolving) return
  const modes = theme.variants.map(({ label }, i) => {
    const { tuning, names } = settings(theme, i)
    const start = resources.map(key => `<span>${icon(key, names[key])} ${tuning[key]}</span>`).join('')
    return `<button type="button" class="decree" data-index="${i}" aria-current="${i === variant}">
        ${escapeHTML(label)}<span class="amounts">${start}</span></button>`
  })
  modal('Settings', `<p>Choose by clicking, tapping or pressing <b>1–3</b>. Use <b>↑ ↓</b> and <b>Enter</b> to preview and decide.</p>
    <p>A red <b>!</b> means you’ll lose the crown. Open the book with <b>C</b> for the rules and past decrees.</p>
    <button id="motion" class="decree" aria-label="Motion" aria-pressed="${motion()}">Motion ${motion() ? 'on' : 'off'}</button>
    <h3>Start a new season</h3>
    <p>Pick your starting supplies. This clears your current rulings.</p>
    <div class="modes">${modes.join('')}</div>`)
  $('motion').onclick = () => {
    setMotion(!motion())
    $('motion').textContent = 'Motion ' + (motion() ? 'on' : 'off')
    $('motion').setAttribute('aria-pressed', String(motion()))
  }
  $('pages').querySelectorAll<HTMLButtonElement>('[data-index]').forEach(button => {
    button.onclick = () => restart(Number(button.dataset.index))
  })
}

$('book').onclick = openBook
$('options').onclick = options
$('close').onclick = () => dialog.close()
dialog.onclick = e => { if (e.target === dialog) dialog.close() }
dialog.onclose = () => { page = '' }
window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
  const key = e.key.toLowerCase()
  if (dialog.open) {
    if (key === 'c' && !e.repeat && page === 'Royal chronicle') dialog.close()
    return
  }
  if (e.repeat && (key === 'enter' || key === ' ')) e.preventDefault()
  if (e.repeat || resolving) return
  if (key === 'escape') {
    e.preventDefault()
    options()
  } else if (key === 'c') openBook()
  else if (view.screen.ending) {
    if (key === 'r') restart(variant)
  } else if (/^[123]$/.test(key)) rule(Number(key) - 1)
  else if (key === 'arrowup' || key === 'arrowdown') {
    e.preventDefault()
    const buttons = Array.from(choices.querySelectorAll('button'))
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(i + (key === 'arrowdown' ? 1 : i < 0 ? 0 : -1) + buttons.length) % buttons.length]!.focus()
  }
})

function state() {
  return {
    result: stage.dataset.result, week: view.week, weeks: view.weeks, title: view.screen.title,
    flags: { ...view.flags }, choices: view.choices.map(c => c.id), variant: theme.variants[variant]?.id,
    lanterns: stage.dataset.result === 'won' ? lanterns(view.flags).count : 0,
    hero: theme.names.hero, accent: season.config.palette.accent, dialog: page,
    history: walk.flatMap(s => s.via && 'choice' in s.via ? [s.via.choice] : []),
  }
}

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}
window.__game = { ready: false, state }
renderCourt()
render()
window.__game.ready = true
host.ready()
for (const name of ['winter', ...Object.values(theme.court).map(x => x.portrait)]) {
  new Image().src = './art/' + name + '.webp'
}
