import { byId } from './view.ts'

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const tallLayout = matchMedia('(max-aspect-ratio: 11/10), (width < 460px)')

// The scene itself stays still. A layer of motes, leaves and light sits
// between the illustration and the text. Cosmetic randomness never rolls dice.
function particle(parent: HTMLElement, className: string) {
  const part = document.createElement('i')
  part.className = className
  parent.appendChild(part)
  return part
}

// The player can leave a result before its flash or final chime finishes.
export function clearEffects() {
  byId('effects').replaceChildren()
  for (const id of ['flash', 'play']) {
    byId(id).getAnimations().forEach(animation => animation.cancel())
  }
}

export function atmosphere(scene: string, weather: string) {
  const air = byId('air')
  air.replaceChildren()
  if (reduced.matches || weather === 'none') return
  const outside = ['bridge','mill','wolf','ring','free','song'].includes(scene)
  const drift = scene === 'song' ? 'petals' : weather
  const snow = outside && drift === 'snow'
  const cool = scene === 'stair' || scene === 'lost' || snow
  const rand = Math.random
  const tall = tallLayout.matches
  for (let i=0; i<(snow ? 12 : 34); i++) {
    const dot = particle(air, 'mote')
    dot.style.left = (tall ? rand()*100 : 40 + rand()*60) + '%'
    dot.style.top = (16 + rand()*(tall ? 36 : 86)) + '%'
    if (cool) dot.style.color = '#a9efff'
    const duration = 3700 + rand()*5100
    const direction = rand() > .5 ? 1 : -1
    dot.animate([
      { opacity: 0, transform: 'scale(.2)' },
      { opacity: .78, transform: `translate(${direction*14}px,-33px) scale(${.5+rand()})`, offset: .37 },
      { opacity: .4, transform: 'translate(0,-55px) scale(.6)' },
      { opacity: 0, transform: `translate(${direction*23}px,-98px) scale(.2)` }
    ], { duration, delay: -rand()*duration, iterations: Infinity })
  }
  if (!outside) return
  const count = snow ? 31 : drift === 'petals' ? 13 : 7
  for (let i=0; i<count; i++) {
    const leaf = particle(air, snow ? 'flake' : drift === 'petals' ? 'petal' : 'leaf')
    leaf.style.left = (tall ? rand()*100 : 48 + rand()*54) + '%'
    const duration = (snow ? 5300 : 8800) + rand()*6000
    const scale = .54 + rand()*.69
    const keyframes = Array.from({ length: 19 }, (_, j) => {
      const t = j/18
      const x = (snow ? 2 : 7)*Math.sin(t*9+i) - 13*t
      const y = (tall ? 57 : 110)*t
      return {
        opacity: Math.min(.9, t*8, (1-t)*6),
        transform: `translate(${x}vw,${y}dvh) rotate(${t*450+i*47}deg) rotateY(${snow ? 0 : 800*t}deg) scale(${scale})`,
      }
    })
    leaf.animate(keyframes, { duration, delay: -rand()*duration, iterations: Infinity })
  }
}

export function burst(origin: Element, color: string, count = 18, range = 1) {
  if (reduced.matches) return
  const box = origin.getBoundingClientRect()
  const layer = byId('effects')
  const rect = layer.getBoundingClientRect()
  const x = box.x - rect.x + box.width/2
  const y = box.y - rect.y + box.height/2
  for (let i=0; i<count; i++) {
    const star = particle(layer, i%4 ? 'spark' : 'spark glint')
    star.style.left = x + 'px'
    star.style.top = y + 'px'
    star.style.color = i%3 ? color : '#fff1aa'
    const angle = 2*Math.PI * (i + Math.random()) / count
    const distance = (3+Math.random()*7) * range
    const dx = Math.cos(angle)*distance
    const dy = Math.sin(angle)*distance
    const motion = star.animate([
      { transform: 'scale(.25)', opacity: 0 },
      { transform: `translate(${dx*.62}rem,${dy*.62-1}rem) rotate(45deg) scale(1)`, opacity: 1, offset: .26 },
      { transform: `translate(${dx}rem,${dy+2}rem) rotate(180deg) scale(.2)`, opacity: 0 },
    ], { duration: 480+Math.random()*540, easing: 'cubic-bezier(.15,.55,.49,1)' })
    motion.onfinish = () => star.remove()
  }
}

export function impact(ok: boolean, critical: boolean) {
  if (reduced.matches) return
  const center = document.querySelector('.toss')!
  const color = ok ? 'var(--accent)' : 'var(--bad)'
  burst(center, color, critical ? 45 : 23, critical ? 1.7 : 1)
  byId('flash').animate([
    { boxShadow: `inset 0 0 11rem ${ok ? '#ffb44080' : '#ff3721af'}`, opacity: 1 },
    { boxShadow: 'inset 0 0 1rem #0000', opacity: 0 },
  ], { duration: 500, easing: 'ease-out' })
  if (!ok) {
    byId('play').animate([0, -6, 5, -4, 3, -1, 0].map(x =>
      ({ transform: `translate(${x}px, ${x*.4}px)` })), 260)
  }
  if (ok && document.querySelector('.prize')?.textContent?.trim()) {
    burst(document.querySelector('.prize')!, 'var(--good)', 16, .64)
  }
}

export function chime() {
  if (reduced.matches) return
  for (let i=0; i<3; i++) {
    const ring = particle(byId('effects'), 'chime')
    ring.animate([
      { opacity: 0, transform: 'scale(.03)' },
      { opacity: .85, transform: 'scale(.18)', offset: .12 },
      { opacity: 0, transform: 'scale(1.7)' }
    ], { delay: i*230, duration: 1650, easing: 'ease-out' }).onfinish = () => ring.remove()
  }
  burst(document.querySelector('.chime')!, 'var(--accent)', 58, 4)
}

export function resourceChange(id: string, delta: number) {
  if (!delta || reduced.matches) return
  const target = byId(id)
  target.animate([
    { transform: 'scale(.8)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }
  ], { duration: 410, easing: 'ease-out' })
  const color = delta > 0 ? 'var(--good)' : 'var(--bad)'
  const item = id === 'hearts' ? (target.querySelector('.spent') ?? target) : target
  burst(item, color, 12, .55)
  const number = particle(target, 'float')
  number.textContent = delta > 0 ? '+'+delta : '−'+-delta
  number.style.color = color
  number.animate([
    { transform: 'translateY(-.3rem)', opacity: 0 },
    { transform: 'translateY(.8rem)', opacity: 1, offset: .28 },
    { transform: 'translateY(1.8rem)', opacity: 0 }
  ], { duration: 970, easing: 'ease-out' }).onfinish = () => number.remove()
}
