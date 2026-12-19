import config from './theme.json'

export const $ = (id: string) => document.getElementById(id)!
export function el<T extends keyof HTMLElementTagNameMap>(tag: T, className = '', text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text) node.textContent = text
  return node
}

export function button(text: string, handler: () => void, className = '') {
  const b = el('button', className, text)
  b.onclick = handler
  return b
}

export function art(name: string) {
  const img = el('img')
  img.src = './art/' + name + '.webp'
  img.alt = ''
  img.draggable = false
  return img
}

const items = [
  'flame', 'bell', 'boot', 'lantern', 'wisp', 'shield', 'map', 'journal',
  'feather', 'prism', 'rope', 'star', 'boat', 'fire', 'tower', 'berries',
]
export function icon(name: string) {
  const item = el('span', 'icon ' + name)
  item.setAttribute('aria-hidden', 'true')
  const i = items.indexOf(name)
  item.style.backgroundPosition = (i % 4) * 100 / 3 + '% ' + Math.floor(i / 4) * 100 / 3 + '%'
  return item
}

export function portrait(role: string, empty = false) {
  const face = el('span', 'portrait ' + role + (empty ? ' empty' : ''))
  face.append(art(role))
  return face
}

export function useVariant(id: string) {
  const v = config.variants.find(item => item.id === id)
  const root = document.documentElement.style
  for (const [k, color] of Object.entries({ ...config.palette, ...v?.palette })) {
    root.setProperty('--' + k, color)
  }
  root.setProperty('--sky', (v?.skyHue ?? config.look.skyHue) + 'deg')
  const hue = v?.cloakHue ?? config.look.cloakHue
  $('dye').setAttribute('values', String(hue))
  root.setProperty('--cloak', hue ? 'url(#tint)' : 'none')
}

export const reduced = () => document.documentElement.classList.contains('still')
