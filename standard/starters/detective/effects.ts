// All effects are decoration. Cancelling one never changes a choice or spends time.
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export function atmosphere() {
  const glass = document.querySelector<HTMLElement>('#weather')!
  for (let i = 0; i < 44; i++) {
    const fleck = document.createElement('i')
    const rain = i < 28
    fleck.className = rain ? 'drop' : 'mote'
    fleck.style.left = (i % 2 ? 80 : 4) + Math.random() * 16 + '%'
    fleck.style.top = (rain ? 7 : 50 + Math.random() * 36) + '%'
    fleck.style.animationDuration = (rain ? 1 + Math.random() * 1.8 : 3 + Math.random() * 6) + 's'
    fleck.style.animationDelay = -Math.random() * 8 + 's'
    glass.append(fleck)
  }
}

function temporary(cls: string, parent: HTMLElement = document.body) {
  const el = document.createElement('div')
  el.className = cls
  el.setAttribute('aria-hidden', 'true')
  parent.append(el)
  return el
}

export function sparkle(target: Element, count: number, delay = 0) {
  if (reduced.matches) return
  const { left, top, width, height } = target.getBoundingClientRect()
  const burst = temporary('burst')
  burst.style.left = left + width / 2 + 'px'
  burst.style.top = top + height / 2 + 'px'
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count
    const radius = width * .55 + 9 + Math.random() * 40
    const p = temporary('spark', burst)
    const xy = (r: number) => `translate(${Math.cos(a)*r}px,${Math.sin(a)*r}px)`
    p.animate([
      { opacity: 0, transform: xy(radius * .3) + ' scale(.15)' },
      { opacity: 1, transform: xy(radius * .67) + ' scale(1)', offset: .22 },
      { opacity: 0, transform: xy(radius) + ' scale(.1) rotate(90deg)' },
    ], { duration: 450 + Math.random() * 350, easing: 'ease-out', delay, fill: 'both' })
  }
  setTimeout(() => burst.remove(), delay + 900)
}

export function record() {
  if (reduced.matches) return
  const exhibit = document.querySelector('.exhibit img')!
  sparkle(exhibit, 13, 280)
  document.querySelector('.clock img')!.animate([
    { rotate: '0deg' }, { rotate: '29deg' }, { rotate: '-13deg' }, { rotate: '0deg' },
  ], { duration: 510, easing: 'ease-out' })
  document.querySelector('.journal img')!.animate([
    { scale: '1' }, { scale: '1.28', rotate: '11deg', filter: 'brightness(1.7)' }, { scale: '1' },
  ], { duration: 560, delay: 330 })
}

// Reveal in two beats. The bag determines recovery. The portrait tells you who got away.
export function reveal(src: string, found: boolean) {
  if (reduced.matches) return
  const main = document.querySelector('main')!
  const veil = temporary('exposure', main)
  const bag = new Image()
  bag.src = src
  veil.append(bag)
  const result = temporary('discovery', veil)
  if (found) {
    const stone = new Image()
    stone.src = './art/sapphire.webp'
    result.append(stone)
    sparkle(result, 24, 450)
  } else {
    result.textContent = 'Empty'
    veil.classList.add('empty-bag')
  }
  main.classList.add('revealing')
  setTimeout(() => {
    veil.remove()
    main.classList.remove('revealing')
  }, 1550)
  const portrait = main.querySelector('.culprit')!
  portrait.animate([
    { scale: '1.15', filter: 'brightness(1.7)' }, { scale: '1' },
  ], { duration: 330, delay: 960, easing: 'ease-out' })
  const stamp = main.querySelector('.stamp')!
  stamp.animate([
    { scale: '2', opacity: 0 }, { scale: '.95', opacity: 1, offset: .7 }, { scale: '1' },
  ], { duration: 250, delay: 1150, fill: 'backwards' })
  main.animate([
    { translate: '0 0' }, { translate: '0 4px' },
    { translate: '-1px -2px' }, { translate: '0 0' },
  ], { duration: 170, delay: 1320 })
}
