import type { Adventure, Cue, Icon, Place } from './adventure.ts'
import { dist, type Courtyard, type Site } from './courtyard.ts'
import { dialogue, type Reply } from './dialogue.ts'
import { goal, line, names, preset, rules, story, twist } from './theme.ts'

export type Menu = 'journal' | 'pack' | 'pause'
export const clean = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const text = (s: string) => clean(line(s))
const icons: Icon[] = ['sword','shield','tonic','book','bell','pin','letter','herbs','quill','spirit','heart','bag']
export function icon(name: Icon, size = 27) {
  const pos = icons.indexOf(name)
  return `<i class="icon ${name}" aria-hidden="true" style="--size:${size}px;--x:${pos % 4};--y:${Math.floor(pos / 4)}"></i>`
}
const key = (n: string | number) => `<kbd>${n}</kbd>`
const button = (action: string, label: string, css = '', extra = '') =>
  `<button data-do="${action}" class="${css}" ${extra}>${label}</button>`
const close = () => button('close', '×', 'close', 'aria-label="Close"')
const face = (who: string) => `<div class="portrait ${who}"></div>`
const stat = (id: Icon, name: string, value: number) => `<span class="stat">${icon(id, 20)} ${name} <b>${value}</b></span>`
const ribbon = (s: string) => `<div class="ribbon">${s}</div>`
const action = (choice: Reply, i: number) => button('choice' + i,
  `${key(i+1)}${choice.icon ? icon(choice.icon, 27) : ''}<span>${clean(choice.text)}</span>${choice.tag ? '<b>' + clean(choice.tag) + '</b>' : ''}`,
  'choice' + (choice.danger ? ' danger' : ''), choice.locked ? 'disabled' : '')

function actorCard(game: Adventure, rival = false) {
  const hp = rival ? game.duel.hp : game.run.hp
  const max = rival ? rules.wardenHp : rules.maxHp
  const name = rival ? names.warden : names.hero
  const title = rival ? 'Warden' : names.calling
  const risk = !rival && game.page === 'combat' && ['player','windup','impact'].includes(game.beat)
    ? Math.min(hp, game.incoming) : 0
  const body = `${face(rival ? 'warden' : 'hero')}
    <div class="info">
      <div class="head"><strong>${clean(name)}</strong><small>${clean(title)}</small></div>
      <div class="life">
        <span style="width:${100 * hp/max}%"></span>
        ${risk ? `<i class="risk" style="left:${100 * (hp-risk)/max}%;width:${100 * risk/max}%"></i>` : ''}
        <b>${hp} / ${max} HP</b>
      </div>
      ${rival ? '' : '<div class="stats">' + stat('sword','Steel',game.steel) + stat('quill','Voice',game.voice) + '</div>'}
    </div>`
  if (game.page === 'combat') return `<div class="panel card ${rival ? 'rival' : 'profile'}">${body}</div>`
  return button('pack', body, 'panel card profile', 'aria-label="Character and inventory"')
}

function hotspot(item: Site, game: Adventure) {
  const id = item.id
  let marker = ''
  if (id === 'elder') marker = '<i class="marker talk"><b>•••</b></i>'
  if (id === 'warden' && !game.passed || id === 'bell' && game.passed) marker = '<i class="marker main"><b>!</b></i>'
  const name = clean(item.label)
  return button('go-' + id, `${marker}<span class="tag">${key('E')} ${name}</span>`,
    'spot ' + id, `style="left:${item.x}px;top:${item.y - item.height}px;width:${item.width}px;height:${item.height + 16}px" aria-label="${name}"`)
}

function touchTargets(world: Courtyard) {
  const r = world.game.run
  const options: Record<Place, [Icon, string]> = {
    elder: ['herbs', r.metElder ? 'Ask again' : 'Talk'],
    grave: ['letter', r.inscription ? 'Read again' : 'Inspect'],
    chest: ['bag', r.kit === 'none' ? 'Search' : 'Searched'],
    warden: ['shield', 'Approach'], bell: ['bell','Ring'],
  }
  return `<div class="touch-targets">
    ${ribbon('Explore')}
    <div class="destinations">${world.sites.filter(s => s.id !== (world.game.passed ? 'warden' : 'bell')).map(s => {
      const [pic, label] = options[s.id]
      return button('go-' + s.id, icon(pic, 31) + '<span><b>' + clean(s.label) + '</b>' + label + '</span>', 'destination')
    }).join('')}</div>
    <div class="touch-help">Tap the courtyard to walk or choose a destination.</div>
  </div>`
}

function mapUI(world: Courtyard) {
  return `${actorCard(world.game)}
    <div class="location">${ribbon(clean(names.outpost))}</div>
    <div class="tools">
      ${button('journal', icon('book', 37) + key('J'), 'panel tool', 'aria-label="Journal" title="Journal (J)"')}
      ${button('pack', icon('bag', 38) + key('I'), 'panel tool', 'aria-label="Inventory" title="Inventory (I)"')}
      ${button('pause', '<i class="pause-icon"></i>', 'panel tool', 'aria-label="Pause" title="Pause (Esc)"')}
    </div>
    <div class="spots">${world.sites.map(s => hotspot(s, world.game)).join('')}</div>
    <div class="bottom">
      ${button('journal', icon('bell', 49) + '<span><strong>' + text(goal.title) + '</strong><span>' + clean(world.game.objective) + '</span></span>', 'quest')}
      <p class="reason">${text(goal.reason)}</p>
      ${touchTargets(world)}
      <div class="help"><span><i class="mouse"></i> Click to move or interact</span><span>${key('WASD')} Move</span><span>${key('Tab')} Target</span><span>${key('E')} Interact</span></div>
    </div>`
}

function talkUI(game: Adventure) {
  const data = dialogue(game)
  if (!data) return ''
  return `<div class="dialog-back"></div>
    <section class="panel dialogue">
      ${close()}
      ${face(data.face)}
      <div class="speech">
        <h2>${clean(data.speaker)} <small>${clean(data.role)}</small></h2>
        <p>${clean(data.words)}</p>
        <div class="choices">${data.replies.map(action).join('')}</div>
      </div>
    </section>`
}

function combatHint(game: Adventure) {
  if (game.beat === 'victory') return 'The way to the bell is open.'
  if (game.beat === 'defeat') return 'Your guard gives way.'
  if (game.beat === 'nextRound' && game.intent.damage) {
    return game.incoming ? 'Your guard lets ' + game.incoming + ' damage through.' : 'Your parry turns the blow back on the warden.'
  }
  if (!game.intent.damage) return 'The warden is catching his breath. You can attack or heal safely.'
  if (!game.incoming) return 'Full block. Your counter will deal ' + rules.counter + ' damage when the warden strikes.'
  if (game.intent.damage > rules.block && game.intent.damage <= rules.block * 2) {
    return 'Parries stack. Two parries block ' + rules.block * 2 + ' damage and trigger a counter.'
  }
  if (game.incoming >= game.run.hp) return 'This hit could defeat you. Block, heal or finish the duel this turn.'
  return 'Spend both AP to end your turn. Block the full attack to counter for ' + rules.counter + ' damage.'
}

function combatUI(game: Adventure) {
  const { duel, intent, moves, beat } = game
  const own = duel.ap > 0 && duel.hp > 0
  const danger = game.incoming >= game.run.hp
  const resolved = beat === 'nextRound' || beat === 'defeat'
  const forecast = !intent.damage ? 'No attack' : !game.incoming ? resolved ? 'Countered' : 'Counter ready' :
    resolved ? game.incoming + ' damage' : danger ? 'Lethal (' + game.incoming + ')' : game.incoming + ' incoming'
  const style = !game.incoming ? 'safe' : danger ? 'lethal' : ''
  const note = beat === 'defeat' ? 'Defeated' : beat === 'victory' ? 'Warden yields' :
    own ? 'Your turn' : 'Warden’s turn'
  return `${actorCard(game)}${actorCard(game, true)}
    <div class="round">${ribbon('Round ' + duel.round)}<h2>${note}</h2></div>
    ${beat === 'victory' ? '' : `<div class="intent ${style}">${icon(game.incoming ? 'sword' : 'shield', 24)}<span>${clean(intent.name)}</span><b>${forecast}</b></div>`}
    ${duel.shield ? `<div class="blocks">${icon('shield')} ${duel.shield} block</div>` : ''}
    <div class="panel moves">
      <div class="points"><b>${duel.ap} / 2 AP</b><span>Action points</span></div>
      ${moves.map((m, i) => button('choice' + i,
        `${key(i+1)}${icon(m.icon, 36)}<span><b>${m.title}</b><span>${m.detail}</span></span><i>${m.cost} AP</i>`,
        'move ' + m.id, m.cost > duel.ap || 'locked' in m && m.locked || !duel.hp ? 'disabled' : '')).join('')}
      <div class="hint">${combatHint(game)}</div>
    </div>
    ${button('pause', '<i class="pause-icon"></i>', 'panel duel-pause', 'aria-label="Pause"')}`
}

function endingUI(game: Adventure) {
  const win = game.page === 'won'
  const ending = game.run.secondToll ? twist : goal
  const result = win ? ({ none: '', proof: 'Truth revealed', voice: 'Oath lifted', duel: 'Warden defeated' })[game.run.route]
    : 'Round ' + game.duel.round + '  ·  Warden at ' + game.duel.hp + ' HP'
  return `<div class="end-veil ${win ? 'win' : 'loss'}"></div>
    <section class="panel ending ${win ? 'win' : 'loss'}">
      ${ribbon(win ? 'Victory' : 'Defeat')}
      <h1>${win ? text(ending.ending) : 'The bell falls silent'}</h1>
      <p>${text(win ? ending.epilogue : story.loss)}</p>
      <div class="summary">${result} <i>◆</i> ${win ? game.run.hp + ' HP left' : 'Try a full parry'}</div>
      ${button('restart', key('R') + (win ? ' Play again' : ' Try again'), 'primary')}
    </section>`
}

function entry(id: Icon, label: string, value: string) {
  return `<li>${icon(id, 34)}<div><b>${text(label)}</b><span>${text(value)}</span></div></li>`
}

function nextStep(game: Adventure) {
  if (game.passed) return twist.enabled && !game.canCall ? twist.hint : 'The way up to the bell is clear.'
  if (game.proof) return 'Say the name and show the badge. No Voice needed.'
  if (game.persuasive) return 'Your Voice is strong enough. Remind the warden of his oath.'
  const speech = 'Voice ' + game.voice + '/' + rules.voiceCheck
  if (game.run.kit === 'blade') return speech + '. You left the badge. Persuade the warden or challenge him to a duel.'
  if (game.run.kit === 'pin') return speech + '. Pair your badge with the inscription on the memorial.'
  if (game.run.inscription) return speech + '. Find the matching badge in the chest by the wheel.'
  return speech + '. Win a duel, persuade the warden or show him a badge and an inscription.'
}

function menuUI(menu: Menu, game: Adventure, muted: boolean, saved: boolean) {
  const r = game.run
  let body: string
  if (menu === 'journal') {
    body = `${ribbon('Journal')}<h2>${text(goal.title)}</h2>
      <p>${text(goal.reason)}</p>
      <ul>${entry('bell', game.objective, nextStep(game))}
      ${entry('quill', names.elder, r.clue ? story.elderClue : 'A woman at the campfire knows the warden.')}
      ${entry('letter','Watchman’s grave',r.inscription ? story.inscription : 'Look for a sword against the far wall.')}
      ${r.secret && twist.enabled ? entry('spirit', 'Second toll', twist.secret) : ''}</ul>`
  } else if (menu === 'pack') {
    body = `${ribbon('Inventory')}<div class="sheet">${face('hero')}
      <div><h2>${clean(names.hero)} <small>${clean(names.calling)}</small></h2>
      <div class="stats">${stat('heart', 'Health', r.hp)}${stat('sword','Steel',game.steel)}${stat('quill','Voice',game.voice)}</div></div></div>
      <ul>${entry('sword', names.blade, (r.kit === 'blade' ? 'Honed. ' : '') + 'Strike for ' + game.steel + ' damage per action point.')}
      ${entry('tonic', names.potion + ' ×' + r.tonics, 'Restores ' + rules.heal + ' HP in a duel for 1 AP.')}
      ${r.kit === 'pin' ? entry('pin',names.pin,'Worn on your cloak. Adds ' + rules.pinBonus + ' Voice.') : ''}
      ${r.kit === 'none' ? entry('bag','Field kit','Search the chest by the broken wheel.') : ''}
      ${entry('quill', 'Persuasion', 'Reach Voice ' + rules.voiceCheck + ' to win the warden’s trust. Learn more from people and places.')}</ul>`
  } else {
    body = `${ribbon(clean(names.game))}<h2>Paused</h2>
      ${preset ? '<small>' + clean(preset.label) + '</small>' : ''}
      <div class="choices">${action({ text: 'Resume', run() {} }, 0)}
        ${action({ text: muted ? 'Sound off' : 'Sound on', tag: 'Toggle', run() {} }, 1)}
        ${action({ text: 'Save progress', locked: game.page !== 'map', tag: game.page === 'map' ? 'Host' : 'In courtyard only', run() {} }, 2)}
        ${action({ text: 'Load progress', locked: !saved, tag: saved ? 'Host' : 'No save', run() {} }, 3)}
      </div>`
  }
  return `<div class="veil"></div><section class="panel menu ${menu}">${close()}${body}
    <footer>${key('Esc')} Close</footer></section>`
}

const hud = document.querySelector<HTMLElement>('#hud')!
const overlay = document.querySelector<HTMLElement>('#overlay')!
const events = document.querySelector<HTMLElement>('#events')!

export class Display {
  world: Courtyard
  private revision = -1
  private near?: Place
  private current = ''
  private lastMenu = ''
  cursor = 0

  constructor(world: Courtyard) {
    this.world = world
    // Share a single selection between mouse and keyboard. A stationary mouse
    // over a newly opened menu must not pick a different answer for the player.
    for (const layer of [hud, overlay]) layer.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return
      const option = (event.target as Element).closest<HTMLButtonElement>('.choice,.move')
      if (!option || option.disabled || option.classList.contains('selected')) return
      const index = this.choices().indexOf(option)
      if (index >= 0) { this.cursor = index; this.mark() }
    })
  }

  reset() {
    this.revision = -1
    this.cursor = 0
    events.replaceChildren()
  }

  update(menu: Menu | undefined, muted: boolean, saved: boolean) {
    const game = this.world.game
    const dirty = this.revision !== game.revision
    const nextMenu = menu ? [menu, muted, saved].join('-') : ''
    if (dirty || this.lastMenu !== nextMenu) {
      if (menu && this.lastMenu !== nextMenu) events.replaceChildren()
      if (this.current !== game.page || this.lastMenu !== nextMenu) this.cursor = 0
      if (dirty) {
        this.revision = game.revision
        this.current = game.page
        this.near = undefined
        hud.dataset.page = game.page
        const content = game.page === 'map' ? mapUI(this.world) :
          game.page === 'combat' ? combatUI(game) :
          game.ended ? endingUI(game) : talkUI(game)
        const heading = game.ended ? names.game : names.outpost
        hud.innerHTML = '<div class="mobile-title">' + ribbon(clean(heading)) + '</div>' + content
      }
      overlay.innerHTML = menu ? menuUI(menu, game, muted, saved) : ''
      this.lastMenu = nextMenu
      this.mark()
    }
    if (game.page === 'map') {
      const t = this.world.target
      const next = this.world.selection ?? this.world.destination ?? (dist(t, this.world.hero) < 126 ? t.id : undefined)
      if (this.near !== next) {
        this.near = next
        hud.querySelector('.near')?.classList.remove('near')
        if (next) hud.querySelector('.spot.' + next)?.classList.add('near')
      }
    }
  }

  private choices() {
    return Array.from((this.lastMenu ? overlay : hud).querySelectorAll<HTMLButtonElement>('.choice,.move'))
  }
  mark(delta = 0) {
    const list = this.choices()
    if (!list.length) {
      if (delta) overlay.querySelector('ul')?.scrollBy(0, delta * 98)
      return
    }
    if (list.every(item => item.disabled)) return
    this.cursor = (this.cursor + delta + list.length) % list.length
    for (let i = 0; i < list.length && list[this.cursor].disabled; i++) {
      this.cursor = (this.cursor + (delta || 1) + list.length) % list.length
    }
    list.forEach((el, i) => el.classList.toggle('selected', i === this.cursor))
  }

  notice(message: string, pic: Icon = 'book') {
    events.querySelector('.notice')?.remove()
    this.effect(icon(pic) + '<span>' + clean(message) + '</span>', 'notice')
  }

  private effect(html: string, css: string) {
    const node = document.createElement('div')
    node.className = css
    node.innerHTML = html
    events.append(node)
    node.addEventListener('animationend', () => node.remove(), { once: true })
  }

  cue(event: Cue) {
    if (event.kind === 'reward') this.notice(event.text, event.icon)
    if (event.kind === 'pass') this.notice('Passage granted', 'bell')
    if (event.kind === 'combat') {
      const { amount, move } = event
      if (move === 'swing' || move === 'rest') return
      const hit = move === 'heavy' || move === 'slash' || move === 'counter'
      const value = move === 'guard' ? '+' + amount + ' block' : move === 'heal' ? '+' + amount + ' HP' :
        (move === 'counter' ? 'Counter ' : '') + '−' + amount
      this.effect(value, 'float ' + (hit ? 'right' : 'left') + ' ' + move)
    }
  }
}
