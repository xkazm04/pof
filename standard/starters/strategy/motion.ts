import type { Resource } from './kingdom.ts'

const body = document.body
const weather = document.getElementById('weather')!
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)')
const random = (n: number) => Math.random() * n
let frozen: boolean | undefined
let defeat = false

export function motion() {
  return !body.classList.contains('still')
}

export function setMotion(enabled: boolean) {
  body.classList.toggle('still', !enabled)
  if (!enabled) {
    document.getAnimations().forEach(a => a.cancel())
    document.querySelectorAll('.spark,.number,.seal').forEach(el => el.remove())
  }
  climate(!!frozen, defeat, true)
}
setMotion(!prefersStill.matches)
prefersStill.onchange = () => setMotion(!prefersStill.matches)

export function climate(snow: boolean, lost: boolean, reset = false) {
  if (frozen === snow && defeat === lost && !reset) return
  const change = snow && !frozen && !reset
  frozen = snow
  defeat = lost
  weather.replaceChildren()
  if (!motion()) return
  const particles = snow ? 66 : 20
  for (let i = 0; i < particles; i++) {
    const p = document.createElement('i')
    p.className = snow ? 'flake' : 'leaf'
    const size = snow ? 2 + random(5) : 9 + random(15)
    p.style.cssText = `left:${random(120)}%; width:${size}px; animation-delay:${-random(16)}s;
      animation-duration:${7 + random(13)}s; opacity:${.3 + random(.65)};`
    weather.append(p)
  }
  if (change) {
    weather.animate([{ background: '#e5faff00' }, { background: '#e5faffab', offset: .32 }, { background: '#e5faff00' }], 1150)
  }
}

function spark(x: number, y: number, color: string, dx: number, dy: number, duration: number) {
  const el = document.createElement('i')
  el.className = 'spark'
  el.style.cssText = `left:${x}px;top:${y}px;background:${color};box-shadow:0 0 7px ${color}`
  body.append(el)
  const a = el.animate([
    { transform: 'rotate(45deg)' },
    { transform: `translate(${dx * .65}px, ${dy}px) rotate(165deg)`, offset: .5 },
    { transform: `translate(${dx}px, ${dy + 65}px) rotate(320deg) scale(0)`, opacity: 0 },
  ], { duration, easing: 'ease-out' })
  a.onfinish = () => el.remove()
}

function burst(x: number, y: number, color: string) {
  for (let i = 0; i < 16; i++) spark(x, y, color, random(180) - 90, -random(100), 430 + random(400))
}

export function feedback(button: HTMLButtonElement, changes: {key: Resource, value: number}[], danger: boolean) {
  if (!motion()) return
  const { top, width, left, height } = button.getBoundingClientRect()
  const seal = document.createElement('i')
  const x = left + width * .61
  const y = top + height / 2
  seal.className = 'seal'
  seal.style.cssText = `width:${height * .92}px;left:${x}px;top:${y}px`
  body.append(seal)
  const stamp = seal.animate([
    { opacity: 0, transform: 'rotate(15deg) scale(1.7)' },
    { opacity: 1, transform: 'rotate(-8deg) scale(.93)', offset: .24 },
    { opacity: 1, transform: 'rotate(-8deg) scale(1)', offset: .61 },
    { opacity: 0, transform: 'rotate(-8deg) scale(1.06)' },
  ], 320)
  stamp.onfinish = () => seal.remove()
  burst(x, y, danger ? '#ff7a68' : '#ffdd6c')
  if (danger) document.getElementById('kingdom')!.animate(
    [0, -6, 5, -4, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), 310)
  for (const {key, value} of changes) {
    const target = document.getElementById(key)!
    const box = target.getBoundingClientRect()
    const label = document.createElement('strong')
    label.className = 'number ' + (value > 0 ? 'gain' : 'cost')
    label.textContent = (value > 0 ? '+' : '−') + Math.abs(value)
    label.style.left = box.left + box.width * .68 + 'px'
    label.style.top = box.bottom + 'px'
    body.append(label)
    const a = label.animate([
      { transform: 'translateY(-13px) scale(.5)', opacity: 0 },
      { transform: 'translateY(12px) scale(1.14)', opacity: 1, offset: .2 },
      { transform: 'translateY(12px)', opacity: 1, offset: .7 },
      { transform: 'translateY(25px)', opacity: 0 },
    ], 1050)
    a.onfinish = () => label.remove()
    target.animate([{}, { filter: 'brightness(1.85)', transform: 'scale(1.1)' }, {}], { duration: 380 })
  }
}

export function celebrate(count: number) {
  const festival = document.getElementById('festival')!
  for (let i = 0; i < 5 + count * 5; i++) {
    const lantern = document.createElement('img')
    lantern.src = './art/lantern.webp'
    lantern.alt = ''
    const t = 13 + random(11)
    lantern.style.cssText = `left:${random(97)}%; width:${10 + random(28)}px; animation-duration:${t}s;
      animation-delay:${-random(t)}s`
    festival.append(lantern)
  }
  if (!motion()) return
  for (const [i, x] of [.2, .44, .72, .29].entries()) {
    setTimeout(() => {
      if (motion() && document.getElementById('kingdom')!.dataset.result === 'won') {
        burst(innerWidth * x!, innerHeight * (.32 + random(.36)), '#fff9ae')
      }
    }, i * 360)
  }
}
