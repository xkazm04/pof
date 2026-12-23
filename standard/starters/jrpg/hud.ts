import { arts, available, commands, incoming, party, type Battle } from './battle.ts'
import type { Director } from './director.ts'
import { art } from './art.ts'
import { clamp, ease } from './effects.ts'

export const el = (selector: string, root: ParentNode = document) => root.querySelector<HTMLElement>(selector)!
const set = (selector: string, value: string, root?: ParentNode) => {
  const node = el(selector, root)
  if (node.textContent !== value) node.textContent = value
}
const icon = (id: string) => art('icon-' + id)

/** Leave short titles at the designed size. Fit longer theme names to the available space. */
function fit(node: HTMLElement) {
  node.style.fontSize = ''
  if (node.clientWidth && node.scrollWidth > node.clientWidth) {
    const size = parseFloat(getComputedStyle(node).fontSize)
    node.style.fontSize = Math.max(16, Math.floor(size * node.clientWidth / node.scrollWidth)) + 'px'
  }
}

function bar(root: HTMLElement, value: number, max: number) {
  const scale = 'scaleX(' + value / max + ')'
  el('.bar i', root).style.transform = el('.bar b', root).style.transform = scale
}

export function createHUD(g: Director, record: () => string) {
  const { names: n, tuning: t, twist, goal, palette } = g.rules
  const touch = matchMedia('(pointer: coarse)')
  const meterSpan = Math.max(t.timing.windup / .65, t.timing.windup + g.widest + 4)
  document.title = n.game
  el('#enemy img').setAttribute('src',icon('fang'))
  for (const [k,v] of Object.entries(palette)) document.documentElement.style.setProperty('--' + k, v)
  set('#boss', [n.boss,n.epithet].filter(Boolean).join(', '))
  set('#link-title strong', n.chorus)
  set('#goal', goal.objective)
  const seals = party.map((_, i) => {
    const gem = document.createElement('b')
    gem.style.setProperty('--ink', palette[arts[i]])
    el('#seals').append(gem)
    return gem
  })

  const cards = party.map(k => {
    const card = document.createElement('div')
    card.className = 'card'
    card.innerHTML = `
      <div class="inner">
        <div class="portrait"><img src="${art('face-'+k)}" alt=""></div>
        <div class="card-info">
          <strong></strong>
          <div class="hp line"><small>HP</small><span></span></div>
          <div class="bar"><i></i><b></b><u></u></div>
          <div class="mp line"><small>MP</small><div class="gems">${t.maxMP <= 3 ? '<i></i>'.repeat(t.maxMP) : ''}</div></div>
        </div>
      </div>
      <span class="tag" hidden></span>`
    el('#party').append(card)
    set('strong', n[k], card)
    return card
  })
  const cut = el('#chorus')
  const banner = el('#banner')
  const panels = party.map((k,i) => {
    const panel = document.createElement('div')
    panel.style.setProperty('--ink',palette[arts[i]])
    panel.innerHTML = `<img alt="" src="${art('face-'+k)}">`
    cut.append(panel)
    return panel
  })
  const buttons = commands.map((_, i) => {
    const b = document.createElement('button')
    b.className = 'command'
    b.innerHTML = `<span><kbd>${i+1}</kbd><img alt=""><strong></strong><span class="effect"></span><span class="cost"></span></span>`
    el('#commands').append(b)
    return b
  })
  const options = [0,1,2,3].map(() => {
    const b = document.createElement('button')
    el('#options').append(b)
    return b
  })

  function partyHUD(s: Battle) {
    const i = g.clip?.before.actor ?? s.actor
    const a = s.intent
    const final = s.round === t.rounds
    const remaining = party.map((_,j) => j).filter(j => !s.seals[j])
    const canFinish = remaining.length === 1 && remaining[0] === i
    const guardPreview = !g.clip && !g.paused && g.cursor === 2
    const projected = guardPreview ? { ...s, guarding: s.guarding.map((v,j) => v || j===i) } : s
    set('#round span', String(s.round))
    bar(el('#enemy'), s.boss, t.bossHP)
    set('#boss-hp', s.boss + '/' + t.bossHP)
    el('#plan').hidden = !!s.result
    el('#plan em').hidden = final || s.stunned
    const risk = !final && s.hp.some((hp,j) => hp > 0 && incoming(g.rules,projected,j) >= hp)
    el('#plan').classList.toggle('risk',risk)
    set('#plan em',risk ? 'KO risk' : 'Next')
    const damage = a.target < 0 ? a.damage : incoming(g.rules,projected,a.target)
    set('#intent', s.stunned ? 'Stunned' : final ? 'Final round' :
      a.name + '  →  ' + (a.target < 0 ? 'All' : n[party[a.target]]) + '  ·  ' + damage + ' DMG')
    const reward = t.chorusDamage + ' DMG' + (twist.chorusStuns && !final ? ' + stun' : '')
    set('#link-hint', remaining.length === 0 ? reward : remaining.length === 1 ?
      n[arts[remaining[0]]] + ' triggers ' + reward : remaining.length === 2 ?
      'Need ' + remaining.map(j => n[arts[j]]).join(' + ') :
      twist.chorusStuns && !final ? 'Use all three specials to stun' : 'Use all three specials for ' + t.chorusDamage + ' DMG')
    buttons[1].classList.toggle('finisher',canFinish && available(g.rules,s,'special'))
    cards.forEach((card, j) => {
      const current = i === j && !s.result && g.clip?.move !== 'chorus' && g.clip?.move !== 'eclipse'
      const hp = s.hp[j], max = t[party[j]].hp
      seals[j].classList.toggle('lit', s.seals[j])
      seals[j].classList.toggle('last', canFinish && j===i)
      card.classList.toggle('current', current)
      card.classList.toggle('down', hp === 0)
      card.classList.toggle('low', hp < max * .3)
      set('.hp span', hp + '/' + max, card)
      bar(card, hp, max)
      const forecast = final || s.result || (g.clip && g.clip.move !== 'dragon') ? 0 : incoming(g.rules,projected,j)
      const danger = el('.bar u',card)
      danger.style.left = 100*Math.max(0,hp-forecast)/max + '%'
      danger.style.width = 100*Math.min(hp,forecast)/max + '%'
      danger.classList.toggle('lethal',forecast >= hp)
      const revived = g.clip?.before.hp[j] === 0 && hp > 0
      card.classList.toggle('revived', revived)
      el('.tag',card).hidden = !(revived || current || s.guarding[j] || !hp)
      set('.tag', revived ? 'Revived' : !hp ? 'Fallen' : s.guarding[j] ? 'Guarding' : g.clip ? 'Acting' : 'Your turn', card)
      card.querySelectorAll('.gems i').forEach((gem,p) => gem.classList.toggle('lit', p < s.mp[j]))
      if (t.maxMP > 3) set('.gems',s.mp[j] + '/' + t.maxMP,card)
      el('.gems',card).setAttribute('aria-label', s.mp[j] + ' / ' + t.maxMP)
    })
  }

  function commandHUD(s: Battle) {
    const key = party[s.actor], art = arts[s.actor], stat = t[key]
    if (!stat) return
    const threat = s.round < t.rounds && incoming(g.rules,s,s.actor)
    const healing = twist.bloomRevives && s.hp.includes(0) ? 'Heal + revive' : '+' + stat.special + ' HP all'
    const effects = [stat.attack + ' DMG', key === 'healer' ? healing : stat.special + ' DMG',
      threat && g.cursor === 2 ? 'Take ' + Math.round(threat*(1-t.guardBlock)) + ' DMG' : 'Block ' + Math.round(100*t.guardBlock) + '%']
    const full = s.mp[s.actor] === t.maxMP
    const mp = ['+' + t.attackGain + ' MP', '−' + t.specialCost + ' MP', '+' + t.guardGain + ' MP']
    const labels = [n.attack, n[art], n.guard]
    buttons.forEach((b, i) => {
      b.setAttribute('aria-disabled', String(!available(g.rules, s, commands[i])))
      b.classList.toggle('selected', g.cursor === i)
      const img = b.querySelector('img')!
      const picture = icon(['sword',art,'shield'][i])
      if (img.getAttribute('src') !== picture) img.src = picture
      set('strong', labels[i], b)
      set('.effect', effects[i], b)
      set('.cost', full && i !== 1 ? 'MP full' : mp[i], b)
    })
    set('#announce', n[key] + ' to act. ' + el('#intent').textContent + '. ' + labels[g.cursor] + ', ' + effects[g.cursor])
    el('#message').hidden = g.messageUntil <= g.frame
    set('#message', 'Need ' + t.specialCost + ' MP. Try ' + n.attack + ' or ' + n.guard + '.')
  }

  function showClip() {
    const c = g.clip!
    const { move, grade, before } = c
    const isBoss = move === 'dragon'
    const hit = g.age >= c.impact
    const special = move === 'special'
    const who = isBoss ? n.boss : n[party[before.actor]]
    set('#cast-by', move === 'chorus' ? 'Team attack' : move === 'eclipse' ? 'Phase II' : who)
    set('#cast-name', c.title)
    const bonus = grade === 'perfect' ? 'Perfect!' : grade === 'clean' ? 'Good!' : ''
    const result = bonus ? bonus + (isBoss ? '  Damage reduced' : '  Power boosted') : c.tapped !== undefined ?
      (c.tapped < t.timing.windup ? 'Early' : 'Late') : ''
    const gain = (g.battle.mp[before.actor] ?? 0) - (before.mp[before.actor] ?? 0)
    const credit = hit ? (gain > 0 ? '+' + gain + ' MP' : 'MP full') : '+' + (move === 'guard' ? t.guardGain : t.attackGain) + ' MP'
    const useTap = touch.matches || el('#game').classList.contains('portrait-mode')
    const target = useTap ? 'Tap in gold to ' : 'Space or tap in gold to '
    el('#cue').dataset.grade = grade
    set('#cue', c.clean ?
      result || (hit ? (isBoss ? 'Enemy attack' : 'Special move') : target + (isBoss ? 'block' : 'boost')) :
      move === 'guard' ? 'Guard up  ·  ' + credit :
      move === 'chorus' ? t.chorusDamage + ' DMG' + (twist.chorusStuns && before.round < t.rounds ? '  ·  Attack canceled' : '') :
      move === 'eclipse' ? n.boss + ' draws on the eclipse' : credit)
    let tip = useTap ? 'Tap Ⅱ to pause' : 'Esc to pause'
    if (c.clean && !hit) tip = 'Aim for the bright center'
    if (hit && (move === 'attack' || move === 'guard') && g.battle.mp[before.actor] >= t.specialCost) {
      tip = n[arts[before.actor]] + ' ready'
    }
    if (hit && special && !g.battle.result && g.battle.seals.every(Boolean)) tip = n.chorus + ' ready'
    set('#tip', tip)
    el('#timing').hidden = !c.clean || (hit && !c.tapped)
    if (c.clean) {
      for (const [part, half] of [['i', c.clean], ['b', t.timing.perfect]] as const) {
        const band = el('#track ' + part)
        const first = Math.max(0, t.timing.windup - half)
        band.style.left = 100 * first / meterSpan + '%'
        band.style.width = 100 * (t.timing.windup + half - first) / meterSpan + '%'
      }
    }
    el('#cast-name').style.color = special ? palette[arts[before.actor]] : isBoss ? '#ffb2a1' : palette.accent
  }

  function cutIn() {
    const clip = g.clip
    const combo = clip?.move === 'chorus'
    const age = g.age
    const left = clip ? clip.impact - age : 0
    const show = combo && left > 0
    if (show === cut.hidden) cut.hidden = !show
    if (!cut.hidden) {
      cut.style.opacity = String(clamp(left / 10))
      panels.forEach((p, i) => {
        const slide = g.reduced ? 1 : ease((age-i*7)/17)
        const dy = (1-slide)*112*(i===1 ? -1 : 1)
        p.style.transform = 'translateY('+dy+'%)'
        p.style.opacity = String(slide)
        p.style.setProperty('--drift', g.reduced ? '0%' : (age*.12 - 4.5) + '%')
      })
    }
    const announce = (show && age > 15) || clip?.move === 'eclipse'
    if (announce === banner.hidden) banner.hidden = !announce
    if (announce && clip) {
      set('#banner',clip.title)
      const progress = combo ? Math.min((age-15)/9,left/8) : Math.min(age/10,(clip.end-age)/15)
      banner.style.opacity = String(clamp(progress))
      banner.style.transform = 'translate(-50%, -50%) scale('+(g.reduced ? 1 : .86 + .14 * ease(progress))+')'
    }
  }

  function dialog(s: Battle) {
    const win = s.result === 'victory'
    const preset = g.rules.variants.find(v => v.id === g.rules.variant)
    set('#eyebrow', g.paused && preset ? n.game + '  ·  ' + preset.label : n.game)
    set('#heading', g.paused ? 'Paused' : win ? 'Victory' : 'Defeat')
    set('#reason', g.paused ? goal.objective : goal[s.result!])
    const count = (amount: number, label: string) => amount + ' ' + label + (amount === 1 ? '' : 's')
    const stats = [count(s.round,'round')]
    if (win) stats.push(count(s.combos,'team attack'), count(s.perfects,'perfect tap'))
    else stats.push(n.boss + ' had ' + s.boss + ' HP left')
    if (record()) stats.push(record())
    set('#details', g.paused ?
      'Use ' + n.attack + ' or ' + n.guard + ' to gain MP. Each special lights a gem. Light all three to deal ' + t.chorusDamage + ' damage' + (twist.chorusStuns ? ' and cancel the next attack' : '') + '. ' +
      n.bloom + (twist.bloomRevives ? ' heals and revives allies.' : ' heals living allies.') + ' Tap in gold for a bonus. Assist widens the gold zone.' :
      stats.join('  ·  '))
    el('#advice').hidden = win || g.paused
    set('#advice', !s.combos ? 'Use each hero’s special to trigger ' + n.chorus + '.' :
      s.result === 'timeout' ? 'Tap in gold to boost your specials.' :
      'Use ' + n.guard + ' on the hero ' + n.boss + ' is targeting.')
    const labels = g.options
    options.forEach((b,i) => {
      b.hidden = !labels[i]
      b.textContent = labels[i] || ''
      b.classList.toggle('selected', g.cursor === i)
    })
  }

  let version = -1
  const marker = el('#track span')
  function resize() {
    if (g.clip) showClip()
    fit(el('#boss'))
    for (const card of cards) fit(el('strong',card))
    for (const button of buttons) fit(el('strong',button))
  }
  function update() {
    if (g.clip?.clean) marker.style.left = Math.min(100, 100 * (g.clip.tapped ?? g.age) / meterSpan) + '%'
    cutIn()
    if (version === g.revision) return
    version = g.revision
    const s = g.battle
    partyHUD(s)
    el('#message').hidden = true
    el('#commands').hidden = !!g.clip
    el('#playback').hidden = !g.clip
    el('#controls').hidden = !!g.clip
    el('#tip').hidden = !g.clip
    if (g.clip) showClip()
    else if (!s.result) {
      commandHUD(s)
      for (const button of buttons) fit(el('strong',button))
    }
    el('#overlay').hidden = !g.paused && !g.ended
    el('#game').dataset.result = g.ended ? s.result! : ''
    el('#game').classList.toggle('ended',g.ended)
    if (g.paused || g.ended) dialog(s)
  }
  return { buttons, options, update, resize }
}
