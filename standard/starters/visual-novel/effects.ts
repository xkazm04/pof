import theme from './theme.json' with { type: 'json' }

export const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

export function icon(name: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', '#' + name)
  svg.append(use)
  return svg
}

export function animate(node: Element, effect: string) {
  node.classList.remove(effect)
  node.getBoundingClientRect()
  node.classList.add(effect)
}

const root = document.documentElement
export function color(index: number) {
  const look = theme.variants[index]
  for (const [name, value] of Object.entries({ ...theme.palette, ...look?.palette })) {
    root.style.setProperty('--' + name, value)
  }
  root.style.setProperty('--skyHue', (look?.skyHue ?? theme.tuning.skyHue) + 'deg')
  root.style.setProperty('--uniformHue', theme.tuning.uniformHue + 'deg')
  root.style.setProperty('--brightness', String(look?.brightness ?? 1))
}

export function lights() {
  const holder = element('lights')
  for (let i = 0; i < Math.min(75, theme.tuning.fireflies); i++) {
    const mote = document.createElement('i')
    mote.className = 'mote'
    mote.style.left = Math.random() * 100 + '%'
    mote.style.top = (35 + Math.random() * 63) + '%'
    mote.style.width = mote.style.height = (1 + Math.random() * 3.2) + 'px'
    mote.style.setProperty('--drift', Math.random() * 18 - 12 + 'vw')
    mote.style.animationDuration = (5 + Math.random() * 7) + 's'
    mote.style.animationDelay = (-Math.random() * 12) + 's'
    holder.append(mote)
  }
}

export function burst(source: Element) {
  if (root.classList.contains('reduce')) return
  const { x, y, width, height } = source.getBoundingClientRect()
  for (let i = 0; i < 13; i++) {
    const star = icon('spark')
    const angle = Math.random() * Math.PI * 2
    const radius = (Math.random() + .5) * 80
    star.classList.add('dust')
    star.style.left = x + width * .14 + 'px'
    star.style.top = y + height * .44 + 'px'
    star.style.fontSize = (6 + Math.random() * 15) + 'px'
    star.style.setProperty('--dx', radius * Math.cos(angle) + 'px')
    star.style.setProperty('--dy', radius * Math.sin(angle) + 'px')
    element('stage').append(star)
    setTimeout(() => star.remove(), 750)
  }
}

let typingFrame = 0
let completeLine = ''
export function finishTyping() {
  if (!typingFrame) return false
  cancelAnimationFrame(typingFrame)
  typingFrame = 0
  element('line').textContent = completeLine
  return true
}

// The invisible tail keeps word wraps stable as new letters appear.
export function typeLine(text: string, instant: boolean) {
  finishTyping()
  const line = element('line')
  const delay = Math.min(theme.tuning.letterDelayMs, 65)
  completeLine = text
  line.setAttribute('aria-label', text)
  if (instant || delay <= 0) {
    line.textContent = text
    return
  }
  const visible = document.createElement('span')
  const tail = document.createElement('span')
  visible.setAttribute('aria-hidden', 'true')
  tail.setAttribute('aria-hidden', 'true')
  tail.style.visibility = 'hidden'
  line.replaceChildren(visible, tail)
  const start = performance.now()
  const tick = (now: number) => {
    const count = Math.max(1, Math.floor((now - start) / delay))
    visible.textContent = text.slice(0, count)
    tail.textContent = text.slice(count)
    if (count < text.length) typingFrame = requestAnimationFrame(tick)
    else typingFrame = 0
  }
  tick(start)
}
