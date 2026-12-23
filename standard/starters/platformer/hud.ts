import { banks, gate, hazards, lamps, winds } from './level.ts'
import { names, themeFor, variants } from './theme.ts'
import type { Run, Signal } from './run.ts'
import type { Stage } from './stage.ts'

export const el = (id: string) => document.getElementById(id)!
const say = (id: string, value: string) => {
  const node = el(id)
  if (node.textContent !== value) node.textContent = value
}
export const formatTime = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
const pickups = (count: number) => count + ' ' + (count === 1 ? names.pickup : names.pickups)
const image = (id: string, src: string) => { (el(id) as HTMLImageElement).src = src }
const pop = (node: HTMLElement) => {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    node.animate([{ scale: 1.3 }, { scale: 1 }], { duration: 230, easing: 'ease-out' })
}

// Keep a single instruction on screen and light the control when it is useful.
function hint(r: Run): { text: string, key?: 'jump' | 'dash' } | undefined {
  if (!r.started || r.finished || r.wind) return
  const retry = r.phase === 'returning'
  if (retry && r.reason === 'mask') return { text: 'Dash through the mask' }
  if (retry && r.reason === 'thorns') return { text: 'Jump or dash through thorns' }
  if (r.x < banks[1].left + 36 && r.score === 0) {
    if (retry || r.bank === 0) return { text: 'Jump near the edge', key: retry ? undefined : 'jump' }
    return
  }
  for (const w of winds) {
    if (r.x >= w.start - 540 && r.x <= w.start + 260) {
      return { text: 'Dash into a feather to ride the wind', key: !retry && r.x >= w.start - 255 && r.canDash ? 'dash' : undefined }
    }
  }
  for (const b of banks) {
    if (b.gap <= 250 || b.kind === 'wind') continue
    const edge = b.left - b.gap
    if (r.x < edge - 535 || r.x >= b.left) continue
    if (retry) return { text: 'Jump first, then dash in midair' }
    if (r.dash || !r.canDash) return
    const jump = r.bank >= 0 && r.x > edge - 112
    const dash = r.bank < 0 && r.x > edge - 35
    return { text: 'Jump, then dash in midair', key: dash ? 'dash' : jump ? 'jump' : undefined }
  }
  if (retry) return { text: 'Back to the lantern' }
  const firstMask = hazards.find(h => h.kind === 'mask')
  const thorns = hazards.find(h => h.kind === 'thorns')
  if (firstMask && r.x > firstMask.x - 672 && r.x < firstMask.x - 60 && !r.dash) {
    return { text: 'Dash through the mask for +1 ' + names.pickup, key: r.x > firstMask.x - 207 && r.canDash ? 'dash' : undefined }
  }
  if (thorns && r.x > thorns.x - 665 && r.x < thorns.x - 98 && !r.dash) return { text: 'Jump or dash through thorns' }
}

export class Hud {
  run: Run
  hearts: HTMLImageElement[] = []
  markers: HTMLElement[] = []
  notice = ''
  until = 0
  choice: string

  record = ''

  constructor(s: Stage, r: Run) {
    this.run = r
    const { theme } = r
    this.choice = theme.id
    document.title = names.game
    say('name', names.hero)
    say('title', names.game)
    say('goal', theme.tuning.requiredFlames > 0
      ? 'Bring ' + pickups(theme.tuning.requiredFlames) + ' to the ' + names.goal
      : 'Reach the ' + names.goal)
    document.documentElement.style.setProperty('--ink', theme.palette.ink)
    document.documentElement.style.setProperty('--accent', theme.palette.accent)
    image('portrait', s.art.icon('fox'))
    image('fire', s.art.icon('flame'))
    this.hearts = Array.from({ length: theme.tuning.hearts }, () => {
      const heart = new Image()
      heart.alt = ''
      heart.src = s.art.icon('heart')
      return heart
    })
    el('hearts').replaceChildren(...this.hearts)
    el('route').querySelectorAll('i:not(#marker)').forEach(dot => dot.remove())
    this.markers = lamps.slice(1).map(lamp => {
      const dot = document.createElement('i')
      dot.style.left = (lamp.x - lamps[0].x) / (gate.x - lamps[0].x) * 100 + '%'
      el('route').append(dot)
      return dot
    })
    el('variants').replaceChildren(...variants.map(v => {
      const button = document.createElement('button')
      button.textContent = v.label
      button.onclick = () => this.preview(v.id)
      return button
    }))
    el('loading').hidden = el('overlay').hidden = true
    el('hud').hidden = false
  }

  preview(id: string) {
    const { tuning: t, twist } = themeFor(id)
    this.choice = id
    const switching = id !== this.run.theme.id
    Array.from(el('variants').children).forEach((button, i) => {
      button.setAttribute('aria-pressed', String(variants[i].id === id))
    })
    const healing = twist.healEvery ? 'Heal every ' + pickups(twist.healEvery) : 'No healing'
    say('rules', t.hearts + (t.hearts === 1 ? ' heart' : ' hearts') + '  ·  ' + formatTime(t.seconds) + '  ·  ' + healing)
    say('confirm', switching ? 'Start new run  ↵' : this.run.finished ? 'Play again  ↵' : 'Resume  ↵')
    say('restart', switching ? 'Resume current run' : 'Restart run')
  }

  cycle(direction: number) {
    if (variants.length < 2) return
    const i = variants.findIndex(v => v.id === this.choice)
    this.preview(variants[(i + direction + variants.length) % variants.length].id)
  }

  signal: Signal = cue => {
    if (cue === 'flame') pop(el('loot'))
    if (cue === 'hurt') pop(el('hearts'))
    if (cue === 'heal') pop(this.hearts[this.run.hearts - 1])
    if (cue === 'checkpoint') pop(this.markers[this.run.checkpoint - 1])
    if (cue === 'heal' || cue === 'checkpoint') {
      this.notice = cue === 'heal' ? 'Heart restored' : 'Checkpoint lit'
      this.until = this.run.tick + 58
    }
  }

  draw() {
    const r = this.run
    const remaining = Math.ceil(r.remaining)
    const needed = r.theme.tuning.requiredFlames
    say('score', needed ? r.score + '/' + needed : String(r.score))
    say('time', formatTime(remaining))
    el('clock').classList.toggle('urgent', remaining <= 10)
    el('progress').style.transform = 'scaleX(' + r.progress + ')'
    el('marker').style.left = (100 * r.progress) + '%'
    this.markers.forEach((elem, i) => elem.classList.toggle('reached', i < r.checkpoint))
    this.hearts.forEach((heart, i) => heart.classList.toggle('empty', i >= r.hearts))
    el('dash').classList.toggle('spent', !r.canDash)
    const guide = hint(r)
    el('jump').classList.toggle('guide', guide?.key === 'jump')
    el('dash').classList.toggle('guide', guide?.key === 'dash')
    const message = guide?.text ?? (!r.finished && !r.wind && r.tick < this.until ? this.notice : '')
    el('message').hidden = !message
    say('message', message)
    if (r.finished && el('overlay').hidden && r.tick - r.ended >= (r.phase === 'won' ? 77 : 25)) this.panel(true)
  }

  panel(show: boolean) {
    const r = this.run
    el('overlay').hidden = !show
    el('controls').hidden = show
    el('actions').inert = show
    if (!show) return
    el('message').hidden = true
    const won = r.phase === 'won'
    el('overlay').classList.toggle('won', won)
    const why = {
      fall: 'You fell into the valley.',
      mask: 'A spirit mask took your last heart.',
      thorns: 'The thorns took your last heart.',
      time: 'Time ran out before the ' + names.goal + '.',
      flames: 'The ' + names.goal + ' needs ' + pickups(r.theme.tuning.requiredFlames) + '.',
      '': '',
    }
    const label = won ? 'You made it!' : r.reason === 'time' ? 'Time’s up' : r.reason === 'flames' ? 'Gate sealed' : 'Out of hearts'
    say('outcome', r.finished ? label : 'Paused')
    image('crest', won ? './art/gate.webp' : './art/leaf.webp')
    say('details', r.finished ? (won ? names.hero + ' reached the ' + names.goal + '.' : why[r.reason])
      : el('goal').textContent + ' before time runs out.')
    say('summary', Math.floor(r.progress * 100) + '%  ·  ' + pickups(r.score) + '  ·  ' + formatTime(Math.floor(r.elapsed / 60))
      + (r.finished && this.record ? '  ·  ' + this.record : ''))
    this.preview(r.theme.id)
    el('restart').hidden = r.finished
    el('variants').hidden = el('rules').hidden = variants.length < 2
  }
}
