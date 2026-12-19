import { helps } from './adventure.ts'
import { Run, need, type Throw } from './run.ts'
import type { Theme } from './theme.ts'

export const byId = (id: string) => document.getElementById(id)!
export const signed = (n: number) => n < 0 ? '−' + -n : '+' + n
export const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const pic = (name: string, cls = '') => '<img draggable="false" class="' + cls +
  '" src="./art/' + esc(name) + '.webp" alt="">'
export const portrait = (hero: Theme['party'][number], cls = '') =>
  pic(hero.portrait, 'face ' + hero.id + ' ' + cls)

export function applyTheme(theme: Theme) {
  document.title = theme.names.game
  byId('title').textContent = theme.names.game
  byId('goal').textContent = theme.words(theme.names.goal)
  const css = document.documentElement.style
  for (const [name, color] of Object.entries(theme.palette)) css.setProperty('--' + name, color)
  for (const hero of theme.party) css.setProperty('--' + hero.id + '-hue', hero.hue + 'deg')
  css.setProperty('--scene-hue', theme.look.sceneHue + 'deg')
  css.setProperty('--saturation', String(theme.look.saturation))
  css.setProperty('--tint', theme.look.tint)
  css.setProperty('--frame-hue', theme.look.frameHue + 'deg')
}

export function supplies(run: Run) {
  const max = run.adventure.theme.tuning.hearts
  byId('supply').setAttribute('aria-label',
    `${run.hearts} of ${max} hearts, ${run.luck} luck. Show rules.`)
  byId('supply').title = `Party health ${run.hearts}/${max} · ${run.luck} rerolls`
  byId('supply').innerHTML = `
    <span id="hearts">${Array.from({ length: max }, (_, i) =>
      pic('heart', i >= run.hearts ? 'spent' : '')).join('')}</span>
    <span id="luck">${pic('luck', run.luck ? '' : 'spent')}${run.luck}</span>`
}

const die = (value: string | number) =>
  `<span class="die" aria-hidden="true">${pic('die')}<b>${value}</b></span>`

const primary = (label: string, dice = false) => `
  <button class="primary" data-do="go" aria-keyshortcuts="Space">${dice ? die(20) : ''}
    <span>${label}</span> <kbd>Space</kbd>
  </button>`

const eyebrow = (n: number) => `<div class="eyebrow">
  Encounter ${n} / 5 <span class="track" aria-hidden="true">${[1,2,3,4,5].map(i =>
    '<i class="' + (i === n ? 'current' : i < n ? 'past' : '') + '"></i>').join('')}</span>
</div>`

function card(run: Run, index: number, picked: boolean) {
  const { hero, choice, bonus, chance, target, helper, tired } = run.inspect(index)
  return `<button class="card" data-do="pick" data-index="${index}" aria-pressed="${picked}"
          title="Roll ${need(target,bonus)} or more · ${esc(hero.role)}${helper ? ' · ' + helps[helper] : ''}"
          aria-keyshortcuts="${index+1}" style="--identity:var(--${esc(hero.portrait)})">
    ${portrait(hero, 'portrait')}
    <kbd>${index + 1}</kbd>
    <span class="who">
      <span class="byline"><b>${esc(hero.name)}</b><i></i>${esc(hero.skill)} ${signed(bonus)}
        ${helper ? pic('token-' + helper, 'aid') : ''}${tired ? '<span class="tired">Tired</span>' : ''}
      </span>
      <span class="action">${esc(choice.label)}</span>
    </span>
    <span class="odds">
      <strong>${chance}%</strong>
      <span>DC ${target}</span>
    </span>
  </button>`
}

export function select(run: Run, index: number, intro = '') {
  document.querySelectorAll<HTMLButtonElement>('.card').forEach((el, i) =>
    el.setAttribute('aria-pressed', String(i === index)))
  const { hero, helper, choice, chance, stake, bonus, target, tired } = run.inspect(index)
  const { theme } = run.adventure
  const parts: string[] = []
  if (helper) parts.push(helps[helper] + ' +' + theme.tuning.assist)
  if (tired) parts.push('Tired −' + tired)
  const advantage = parts.length ? `<small>${esc(parts.join(' · '))}</small>` : ''
  byId('stake').innerHTML = `<i>✦</i><span>${advantage}${esc(stake)}</span>`
  byId('stake').title = [hero.skill + ' ' + signed(hero.bonus), ...parts,
    'Roll ' + need(target, bonus) + ' or higher'].join(' · ')
  byId('status').textContent = intro + [hero.name, choice.label, chance + '% chance', ...parts, stake].join('. ')
}

export function decision(run: Run, index: number) {
  const { title } = run.location
  byId('play').innerHTML = `<div class="decision">
    ${eyebrow(run.chapter.n)}
    <h1>${esc(title)}</h1>
    <p class="story">${esc(run.narration)}</p>
    <div class="cards" role="group" aria-label="Choose who leads">
      ${[0,1,2].map(i => card(run, i, i === index)).join('')}
    </div>
    <div id="stake"></div>
    ${primary('Roll the dice', true)}
  </div>`
  select(run, index, `${title}. ${run.narration} ${run.hearts} hearts. ${run.luck} luck. `)
}

function headline(t: Throw) {
  if (t.value === 20) return 'Natural 20!'
  if (t.value === 1) return 'Natural 1!'
  return t.ok ? 'Success!' : 'Miss!'
}

function reward(run: Run) {
  const t = run.last!
  if (!t.ok) {
    const cost = run.hearts === 1 ? 'Last heart. Continuing ends the quest.'
      : run.place === 'bell' ? 'Trade one heart for another attempt.' : 'Lose one heart if you continue.'
    return pic('heart') + cost
  }
  if (!t.reward.length) return ''
  const move = run.chapter.moves[t.index]
  const gift = run.collection.find(item => item.id === move.boon)
  const icon = gift ? pic('token-' + gift.id, 'treasure') :
    move.luck ? pic('luck') : move.heart ? pic('heart') : '✦'
  const promise = gift ? `<small>+${gift.bonus} to ${esc(gift.name)} · ${esc(gift.title)}</small>` : ''
  return icon + `<span>${esc(t.reward.join(' · '))}${promise}</span>`
}

export function equation(t: Throw) {
  return `${t.value} ${t.bonus < 0 ? '−' : '+'} ${Math.abs(t.bonus)} = <b>${t.value + t.bonus}</b> <span>vs DC ${t.target}</span>`
}

export function reveal(run: Run, rolling: boolean) {
  const t = run.last!
  const hero = run.adventure.theme.party[t.index]
  const canRetry = run.canReroll
  const accept = t.ok ? (run.place === 'bell' ? 'See ending' : 'Continue')
    : run.hearts === 1 ? 'Face the night' : (run.place === 'bell' ? 'Try again' : 'Continue')
  const outcome = t.ok ? 'hit' : 'miss'
  byId('play').innerHTML = `<div class="result ${rolling ? 'rolling' : outcome}">
    ${eyebrow(run.chapter.n)}
    <div class="actor">${portrait(hero)}
      <div><b>${esc(hero.name)}</b><h2>${esc(t.action)}</h2></div>
    </div>
    <div class="cast">
      <div class="toss">${die(rolling ? '' : t.value)}</div>
      <div>
        <h1>${rolling ? 'Rolling…' : headline(t)}</h1>
        <div class="sum">${rolling ? 'd20 ' + signed(t.bonus) + ' vs DC ' + t.target : equation(t)}</div>
      </div>
    </div>
    <div class="consequence">
      <p class="story">${esc(t.text)}</p>
      <div class="prize">${reward(run)}</div>
      <div class="actions">
        ${primary(accept)}
        ${canRetry ? `<button class="reroll" data-do="reroll" aria-keyshortcuts="R"
          title="Spend 1 luck to try the same roll again" aria-label="Reroll for 1 luck">
          ${pic('luck')} Reroll <kbd>R</kbd></button>` : ''}
      </div>
    </div>
  </div>`
  if (!rolling) {
    const prize = document.querySelector<HTMLElement>('.prize')!.innerText
    byId('status').textContent = `Rolled ${t.value}. ${headline(t)} ${t.text} ${prize}` +
      (canRetry ? ' Press R to reroll for one luck.' : '')
  }
}

export function ending(run: Run, count: number) {
  const lost = run.location.ending!.kind === 'bad'
  const { party, twist } = run.adventure.theme
  byId('play').innerHTML = `<div class="ending">
    <div class="eyebrow">✦ &nbsp; ${lost ? 'Quest failed' : 'Quest complete'} &nbsp; ✦</div>
    <h1>${esc(run.location.title)}</h1>
    <p class="story">${esc(run.narration)}</p>
    <div class="stats">${party.map((p, i) => {
      const rolls = run.rolls.filter(r => r.index === i)
      return `<div>${portrait(p)}<b>${esc(p.name)}</b>
        <span>${rolls.length ? rolls.filter(r => r.ok).length + ' / ' + rolls.length + ' won' : 'No rolls'}</span></div>`
    }).join('')}</div>
    ${primary('Play again')}
    <button class="link" data-do="journal">Journal · ${count} of ${Object.keys(twist.endings).length} endings <kbd>J</kbd></button>
  </div>`
  byId('status').textContent = (lost ? 'Quest failed. ' : 'Quest complete. ') +
    run.location.title + '. ' + run.narration + ' Press Space to play again.'
}
