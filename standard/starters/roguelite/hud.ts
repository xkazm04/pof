import { clamp, description, enemies, hero, names, palette, rooms, theme, twist, type Blessing } from './rules.ts'
import { art } from './textures.ts'
import { project, view } from './layout.ts'
import type { Run } from './run.ts'

export const el = (id: string) => document.getElementById(id)!
function text(id: string, value: string) {
  const node = el(id)
  if (value !== node.textContent) node.textContent = value
}
function image(id: string) {
  const img = new Image()
  img.src = art(id)
  img.alt = ''
  return img
}
function tag(name: string, label = '') {
  const node = document.createElement(name)
  node.textContent = label
  return node
}
const goal = names.goal.replace('{rooms}', String(rooms.length))
export const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const abilities = theme.blessings

export class Hud {
  menu = ''
  selected = 0
  lastHp = -1
  lastScore = ''
  lastStage = -1
  lastNotice = ''
  record = ''
  tip = tag('span')
  moon?: HTMLElement
  dashCenter = { x: 0, y: 0 }
  previous: Run | undefined
  touch = matchMedia('(pointer: coarse)').matches

  constructor() {
    document.title = names.game
    for (const [k, hex] of Object.entries(palette)) document.documentElement.style.setProperty('--' + k, hex)
    const avatar = el('avatar') as HTMLImageElement
    avatar.src = art(hero.sprite)
    if (hero.sprite !== 'fox') avatar.className = 'alternate'
    text('hero', names.hero)
    text('choose', names.upgrade)
    el('dash').setAttribute('aria-label', names.dash)
    el('dash').title = names.dash + ' (Space or right-click)'
    this.controls()
    window.addEventListener('focus', () => this.controls())
  }

  controls() {
    el('stage').classList.toggle('touch', this.touch)
    const move = tag('span')
    move.append(tag('span', 'or click to '), 'move')
    const keys = this.touch ? [tag('span', 'Drag to move'), tag('i'), tag('span', 'Tap sword to ' + names.dash.toLowerCase())] :
      [tag('kbd', 'WASD'), move, tag('i'), tag('kbd', 'Space'), tag('span', names.dash)]
    el('controls').replaceChildren(...keys, tag('i'), image('twin'), this.tip)
    if (!this.touch && !document.hasFocus()) {
      const focus = tag('span')
      focus.className = 'focus-tip'
      focus.append(tag('kbd', 'Tab'), ' for keys')
      el('controls').prepend(focus)
    }
    this.measure()
  }

  measure() {
    // Measure on resize or input changes only, never on a combat frame.
    const hud = el('hud'), dash = el('dash')
    if (hud.hidden) return
    this.dashCenter.x = hud.offsetLeft + dash.offsetLeft + dash.offsetWidth / 2
    this.dashCenter.y = hud.offsetTop + dash.offsetTop + dash.offsetHeight / 2
  }

  avoidOverlap(g: Run) {
    const p = project(g.p)
    const nearTop = view.tall && (p.y < 249 || g.foes.some(e => project(e).y - e.size * 0.7 < 180))
    el('location').classList.toggle('overlap', nearTop)
    const d = this.dashCenter
    const overButton = (x: number, y: number, r: number) =>
      Math.hypot(x - d.x, y - d.y) < (this.touch || view.tall ? 65 : 48) + r
    const inCorner = overButton(p.x, p.y, hero.size * 0.54) || g.foes.some(e => {
      const pos = project(e)
      return overButton(pos.x, pos.y, e.size * 0.45)
    })
    el('dash').classList.toggle('overlap', inCorner)
    el('inventory').classList.toggle('overlap', view.tall ? p.x < 138 && p.y > 1030 :
      p.x < 114 + 61 * g.picks.length && p.y > 552)
  }

  location(g: Run) {
    this.lastStage = g.stage
    document.body.style.setProperty('--wide-art', 'url("' + art(g.location.art) + '")')
    document.body.style.setProperty('--tall-art', 'url("' + art(g.location.art + '-tall') + '")')
    const title = g.final ? names.guardian : g.location.name
    text('room', g.final ? enemies.shogun.name : 'Room ' + (g.stage + 1) + ' / ' + rooms.length)
    text('name', title)
    el('name').style.fontSize = clamp(370 / title.length, 19, 30) + 'px'
    el('boss').hidden = !g.final
    el('score').hidden = g.final
    el('location').classList.toggle('final', g.final)
    this.moon = undefined
    el('inventory').replaceChildren(...g.picks.map(id => {
      const node = tag('div')
      node.className = 'token'
      node.title = abilities[id].name
      node.append(image(id))
      if (id === 'moon') this.moon = node
      return node
    }))
  }

  health(g: Run) {
    if (this.lastHp === g.p.hp && el('hearts').childElementCount === g.kit.hearts) return
    const hearts = []
    for (let i = 0; i < g.kit.hearts; i++) {
      const img = image('heart')
      if (g.kit.hearts > 8) img.style.width = (240 / g.kit.hearts) + 'px'
      const full = i < g.p.hp
      if (!full) img.classList.add('empty')
      if (this.lastHp >= 0 && full !== (i < this.lastHp)) img.classList.add('pop')
      hearts.push(img)
    }
    el('hearts').replaceChildren(...hearts)
    el('hearts').setAttribute('aria-label', g.p.hp + ' of ' + g.kit.hearts + ' hearts')
    this.lastHp = g.p.hp
  }

  select(i: number) {
    this.selected = i
    Array.from(el('cards').children).forEach((b, n) => b.classList.toggle('selected', n === i))
  }

  choose(g: Run) {
    el('cards').classList.remove('picked')
    text('cleared', g.location.name + ' cleared')
    text('next', 'Next  ·  ' + (rooms[g.stage + 1]?.name ?? theme.finale.name + '  ·  ' + names.guardian))
    el('cards').replaceChildren(...g.cards.map((id, i) => {
      const b = document.createElement('button')
      b.append(image(id), tag('strong', abilities[id].name), tag('span', description(id)), tag('kbd', String(i + 1)))
      b.onpointerenter = b.onfocus = () => { if (g.mode === 'choose') this.select(i) }
      b.onclick = () => g.choose(i)
      return b
    }))
    this.select(0)
  }

  showPanel(g: Run, paused: boolean) {
    const win = g.mode === 'win'
    const culprit = g.cause === 'shogun' ? names.guardian : g.cause ? enemies[g.cause].name : ''
    const life = g.final && g.foes[0] ? '  ·  ' + enemies.shogun.name + ' at ' + Math.ceil(g.foes[0].hp * 100 / g.foes[0].max) + '%' : ''
    const reason = paused ? (twist.reflect ? twist.hint : goal) :
      win ? names.ending.replace('{hero}', names.hero).replace('{guardian}', names.guardian) : 'Felled by ' + culprit + life
    el('crest').replaceChildren(image(paused ? hero.sprite : win ? 'cub' : g.cause ?? 'imp'))
    text('status', paused ? names.game : win ? 'Victory' : 'Defeat')
    text('headline', paused ? 'Paused' : win ? names.win : names.loss)
    text('reason', reason)
    el('summary').replaceChildren(...[
      g.cleared + ' / ' + rooms.length + (rooms.length === 1 ? ' room' : ' rooms'),
      g.kills + (g.kills === 1 ? ' foe' : ' foes'),
      ...(g.reflections ? [g.reflections + ' returned'] : []), clock(g.time),
      ...(!paused && this.record ? [this.record] : []),
    ].map(label => tag('span', label)))
    el('loadout').replaceChildren(...g.picks.map((id: Blessing) => {
      const node = tag('span')
      node.className = 'item'
      node.append(image(id), abilities[id].name)
      return node
    }))
    text('continue', paused ? 'Resume' : win ? 'Play again' : 'Try again')
    text('hint', this.touch ? '' : paused ? 'Esc to resume' : 'Press Enter to restart')
  }

  render(g: Run, paused: boolean) {
    if (g !== this.previous) {
      this.lastStage = this.lastHp = -1
      this.previous = g
    }
    if (this.lastStage !== g.stage) this.location(g)
    this.health(g)
    if (this.moon) {
      this.moon.classList.toggle('charging', g.p.ward > 0)
      if (g.p.ward > 0) this.moon.style.setProperty('--wait', g.p.ward / abilities.moon.seconds * 100 + '%')
    }
    const score = g.defeated + '/' + g.total
    if (this.lastScore !== score) {
      el('tally').replaceChildren(String(g.defeated), tag('small', ' / ' + g.total))
      this.lastScore = score
    }
    if (g.final) {
      const b = g.foes[0]
      el('bossBar').style.transform = 'scaleX(' + (b ? b.hp / b.max : 0) + ')'
      text('room', g.raging ? 'Enraged' : enemies.shogun.name)
    }
    el('you').hidden = g.started
    const big = g.mode === 'clear'
    const wall = g.final && g.foes[0]?.attack === 'wall' && g.foes[0]?.state === 'warn'
    const notice = big ? 'Room cleared' : !g.started ? goal : ''
    // Keep tips outside the fight so they never mask a lane or the gaps in the wall.
    const teach = (g.final || g.stage === 1) && g.age < 4.5 && twist.reflect
    const tip = wall ? (twist.reflect ? names.dash + ' through the flames!' : 'Find a gap!') :
      teach ? twist.hint : names.attack + ' fires automatically'
    if (this.tip.textContent !== tip) this.tip.textContent = tip
    this.tip.classList.toggle('urgent', wall)
    el('controls').classList.toggle('teaching', teach && !wall)
    if (notice !== this.lastNotice) {
      text('notice', notice)
      el('notice').classList.toggle('big', big)
      el('hud').classList.toggle('show-tip', !!notice)
      this.lastNotice = notice
    }
    const dash = el('dash')
    const cd = g.p.cooldown
    dash.classList.toggle('cool', cd > 0)
    if (cd > 0) dash.style.setProperty('--progress', (1 - cd / g.kit.dashCooldown) * 100 + '%')
    const countdown = cd > 0 ? (Math.ceil(cd * 10) / 10).toFixed(1) : ''
    if (countdown !== dash.lastElementChild!.textContent) dash.lastElementChild!.textContent = countdown

    const menu = paused ? 'paused' : g.mode === 'choose' || g.mode === 'travel' || g.resultVisible ? g.mode : ''
    if (menu !== this.menu) {
      this.menu = menu
      const reward = menu === 'choose' || menu === 'travel'
      el('overlay').hidden = !menu
      el('reward').hidden = !reward
      el('panel').hidden = reward
      if (menu === 'choose') this.choose(g)
      else if (menu === 'travel') {
        this.select(g.chosen)
        el('cards').classList.add('picked')
      } else if (menu) this.showPanel(g, paused)
    }
    el('hud').hidden = !!menu || g.mode === 'win'
    if (!el('hud').hidden) {
      if (this.dashCenter.x === 0) this.measure()
      this.avoidOverlap(g)
    } else this.dashCenter.x = 0
    el('curtain').style.opacity = String(paused ? 0 : g.mode === 'travel' ? clamp((g.age - 0.3) / 0.21) :
      g.stage > 0 && g.mode === 'fight' ? clamp(1 - g.age / 0.3) : 0)
  }
}
