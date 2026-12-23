import type { Arena, Signal } from './arena.ts'
import type { Art } from './assets.ts'
import type { Config } from './theme.ts'

export const el = (id: string) => document.getElementById(id)!
const img = (id: string) => el(id) as HTMLImageElement
function write(id: string, value: string) {
  if (el(id).textContent !== value) el(id).textContent = value
}
const duration = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
const scaleBar = (id: string, fraction: number) => {
  el(id).style.transform = 'scaleX(' + Math.max(0, Math.min(1, fraction)) + ')'
}

export class Hud {
  private art: Art
  private panel = ''
  private lives = ''
  private wave = ''
  private until = 0
  private chargeHint = false
  private feedback?: HTMLElement

  constructor(theme: Config, art: Art) {
    this.art = art
    const names = theme.names
    for (const [k,v] of Object.entries(theme.palette)) document.body.style.setProperty('--' + k, v)
    document.body.style.backgroundColor = theme.palette.background
    document.title = names.game
    write('name', names.hero)
    el('name').style.fontSize = Math.min(25, 167 / (names.hero.length * .72)) + 'px'
    img('face').src = art.uiImage('portrait')
    const logo = el('logo')
    logo.dataset.text = names.game
    write('logo', names.game)
    logo.style.fontSize = Math.min(97, 740 / names.game.length) + 'px'
    write('goal', theme.objective)
    el('dash').setAttribute('aria-label', names.dash)
  }

  private showPanel(g: Arena, paused: boolean, record: string, touch: boolean) {
    const panel = paused ? 'pause' : g.phase
    const show = paused || g.ended || panel === 'choice'
    if (show && panel === 'choice') write('summary', g.tuning.choiceSeconds ? 'Option 1 in ' + g.left + 's' : 'Choose 1 or 2')
    if (g.ended && !paused) write('summary', g.kills + ' bots  ·  Score ' + g.score + (record && '  ·  ' + record))
    if (this.panel === panel) return
    this.panel = panel
    el('overlay').hidden = !show
    el('hud').hidden = show
    if (!show) return
    const n = g.config.names
    const win = g.phase === 'won'
    el('overlay').classList.toggle('victory', win)
    const choice = panel === 'choice'
    el('options').hidden = !choice
    el('result').hidden = choice
    el('again').hidden = choice
    if (choice) {
      write('overline', 'Wave ' + (g.wave + 1) + ' cleared')
      write('headline', 'Pick a perk')
      write('detail', 'Keep it for the rest of the run')
      g.choices.forEach((v, i) => {
        const card = el(i ? 'second' : 'first')
        card.querySelector('img')!.src = this.art.uiImage(v.icon)
        card.querySelector('b')!.textContent = v.label
        card.querySelector('small')!.textContent = v.detail
      })
    } else if (paused) {
      img('pose').src = this.art.uiImage('portrait')
      write('overline', n.game + '  /  ' + g.config.setting)
      write('headline', 'Paused')
      write('detail', g.config.objective)
      write('summary', (touch ? 'Drag to move. Tap ' + n.dash : 'Move with WASD or arrows. Press Space') + ' to dodge through shots.')
      write('again', 'Resume')
    } else {
      img('pose').src = this.art.uiImage(win ? 'cheer' : 'sad')
      write('overline', win ? 'Victory' : 'Defeat')
      write('headline', win ? n.victory : n.defeat)
      const where = g.boss
        ? (g.boss.open ? 'Core' : 'Armor') + ' at ' + Math.ceil(100 * g.boss.hp / g.boss.max) + '%'
        : 'Wave ' + (g.wave + 1) + ' of ' + g.config.waves.length
      const why = g.boss?.hp ? 'You outlasted ' + n.boss : n.boss + ' defeated'
      write('detail', (win ? why : g.cause + '  ·  ' + where) + '  ·  ' + duration(Math.round(g.ticks / 60)))
      write('again', touch ? 'Play again' : 'Enter  ·  Play again')
    }
  }

  private health(g: Arena) {
    const h = g.hero
    const key = h.hp + '/' + h.max
    if (key === this.lives) return
    this.lives = key
    const bar = el('hearts')
    bar.setAttribute('aria-label', key + ' hearts')
    bar.style.setProperty('--lives', String(h.max))
    bar.replaceChildren()
    for (let i = 0; i < h.max; i++) {
      const heart = document.createElement('img')
      heart.src = this.art.uiImage('heart')
      heart.alt = ''
      if (i >= h.hp) heart.className = 'empty'
      bar.append(heart)
    }
  }

  private progress(g: Arena) {
    const b = g.boss
    const key = b ? 'boss' : String(g.wave) + g.started
    if (key !== this.wave) {
      this.wave = key
      const wing = el('wave')
      el('round').classList.toggle('live', g.started)
      el('round').classList.toggle('boss', !!b)
      if (b) {
        wing.textContent = g.config.names.boss
        wing.style.fontSize = Math.min(30, 254 / g.config.names.boss.length) + 'px'
      } else {
        wing.style.fontSize = ''
        const number = document.createElement('strong')
        number.textContent = (g.wave + 1) + ' / ' + g.config.waves.length
        wing.replaceChildren('Wave  ', number)
      }
    }
    const hp = b && b.hp / b.max
    scaleBar('fill', hp ?? 1 - g.time / g.limit)
    el('fill').style.background = b ? (b.open ? 'var(--danger)' : 'var(--accent)') : 'var(--gold)'
    const status = b ? (b.open ? 'CORE' : 'ARMOR') + '\n' + g.left + 's' : duration(g.left)
    write('status', g.started ? status : '')
  }

  show(g: Arena, paused: boolean, record: string, touch: boolean, aiming: boolean, ending: number) {
    this.showPanel(g, paused, record, touch)
    if (g.ended && ending < .48) el('overlay').hidden = true
    else if (g.ended) el('overlay').hidden = false
    if (paused || g.ended || g.phase === 'choice') return
    if (g.ticks < 2) { this.until = 0; el('callout').hidden = true }
    el('intro').hidden = el('prompt').hidden = g.started
    write('prompt', touch ? 'Drag to start' : 'Move or click to start')
    const boost = Math.round((g.tuning.aimBonus - 1) * 100)
    write('automatic', aiming ? (boost > 0 ? 'Rate +' + boost + '%' : 'Aiming') : 'Auto-fire')
    this.health(g)
    this.progress(g)
    write('score', String(g.score).padStart(6, '0'))
    write('combo', g.combo > 1 ? '×' + g.combo + ' COMBO' : '')
    const h = g.hero
    // Perks, damage and pickup labels stay clear of a moving hero. Score stays at the kill.
    if (this.feedback?.isConnected) {
      this.feedback.style.left = Math.max(108, Math.min(g.width - 108, h.x)) + 'px'
      this.feedback.style.top = h.y + 'px'
    }
    el('hurt').style.opacity = String(h.hit / 15)
    scaleBar('charge', h.charge / g.config.twist.hitsToCharge)
    const dash = g.config.names.dash
    write('dashlabel', h.cooldown ? (h.cooldown / 60).toFixed(1) + 's' : g.charged ? g.config.names.super : dash)
    el('dash').classList.toggle('cooling', h.cooldown > 0)
    el('dash').classList.toggle('full', g.charged && !h.cooldown)
    if (g.ticks > this.until || (this.chargeHint && h.dash)) el('callout').hidden = true
  }

  signal(g: Arena, e: Signal) {
    const names = g.config.names
    const say = (text: string, ticks: number) => {
      write('callout', text)
      this.chargeHint = e.cue === 'charge'
      this.until = g.ticks + ticks
      el('callout').hidden = false
    }
    const pop = (label: string, special = false) => {
      const item = document.createElement('span')
      item.textContent = label
      item.className = 'pop'
      if (special) item.style.color = 'var(--accent)'
      const near = Math.abs(e.x - g.hero.x) < 92 && Math.abs(e.y - g.hero.y) < 90
      if (special || e.cue === 'hurt') {
        this.feedback?.remove()
        this.feedback = item
        item.style.left = g.hero.x + 'px'
        item.style.top = g.hero.y + 'px'
        item.style.marginTop = g.hero.y > g.top + 114 ? '-94px' : '111px'
      } else {
        item.style.left = Math.max(76, Math.min(g.width - 76, e.x)) + 'px'
        item.style.top = (near ? g.hero.y + (g.hero.y > g.top + 90 ? -83 : 108) : e.y - 35) + 'px'
      }
      item.addEventListener('animationend', () => item.remove(), { once: true })
      el('labels').append(item)
    }
    switch (e.cue) {
      case 'burst': pop(e.text); break
      case 'parry': case 'heal': pop(e.text, true); break
      case 'hurt': pop('−1'); break
      case 'charge': if (!g.hero.cooldown) say(names.super + ' ready!', 66); break
      case 'upgrade':
        pop(e.text + '!', true)
        if (g.wave === 1 && g.config.twist.reflect && g.round.packs.some(pack => pack.includes('s'))) {
          say(names.dash + ' to parry shots!', 155)
        }
        break
      case 'alarm': say(names.boss + ' incoming!', 100); break
      case 'break': say('Hit the exposed core!', 116); break
    }
  }
}
