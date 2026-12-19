import type { AssetSource, FrameRect } from '@pof-std/engine-render'
import type { Palette, Theme } from './theme.ts'

const pictures = [
  'valley', 'moon', 'falls', 'maple', 'cliff', 'bridge', 'island', 'islet',
  'lamp', 'gate', 'grass', 'sign', 'statue', 'lantern', 'mask', 'thorns',
  'fox', 'leaf', 'heart', 'flame', 'feather', 'frame',
] as const
const effects = ['glow', 'spark', 'ring', 'shadow', 'mist', 'veil'] as const
export type Picture = typeof pictures[number] | typeof effects[number]
export const color = (hex: string) => parseInt(hex.slice(1), 16)

// All frames share one page. The per-pose anchor keeps the paws under the player.
function pose(x: number, y: number, w: number, h: number, ax: number, ay: number) {
  return { frame: { x, y, w, h } as FrameRect, anchorX: ax / w, anchorY: ay / h }
}
export const fox = {
  idle: pose(7, 13, 244, 194, 137, 189),
  stride: pose(281, 27, 303, 172, 190, 166),
  tuck: pose(606, 31, 270, 176, 166, 170),
  rise: pose(5, 226, 252, 210, 156, 196),
  fall: pose(308, 220, 230, 219, 136, 212),
  dash: pose(556, 310, 326, 115, 214, 106),
  contact: pose(18, 477, 297, 185, 183, 176),
  pass: pose(361, 478, 294, 177, 178, 169),
  push: pose(13, 700, 302, 189, 189, 180),
  flight: pose(347, 717, 328, 150, 210, 178),
  blink: pose(14, 958, 240, 202, 130, 194),
  look: pose(278, 948, 245, 213, 134, 204),
  sit: pose(583, 948, 197, 219, 120, 204),
}
export const gallop = [fox.contact, fox.pass, fox.tuck, fox.push, fox.flight, fox.stride]

function sheet(width: number, height: number) {
  const page = document.createElement('canvas')
  page.width = width
  page.height = height
  return page.getContext('2d')!
}

function effect(id: typeof effects[number]) {
  const g = sheet(128, 128)
  g.fillStyle = g.strokeStyle = '#fff'
  if (id === 'glow' || id === 'shadow') {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'white')
    grad.addColorStop(id === 'glow' ? 0.45 : 0.62, id === 'glow' ? '#ffffff54' : '#ffffffa0')
    grad.addColorStop(1, '#ffffff00')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  } else if (id === 'mist') {
    const grad = g.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, '#ffffff00')
    grad.addColorStop(1, '#ffffffef')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  } else if (id === 'veil') {
    g.fillRect(0, 0, 128, 128)
  } else if (id === 'ring') {
    g.lineWidth = 3
    g.beginPath()
    g.arc(64, 64, 60, 0, Math.PI * 2)
    g.stroke()
  } else if (id === 'spark') {
    g.fill(new Path2D('M64 0 Q68 57 128 64 Q68 71 64 128 Q58 71 0 64 Q58 57 64 0'))
  }
  return g.canvas
}

function rgb(hex: string) {
  const c = color(hex)
  return [c >> 16, (c >> 8) & 255, c & 255]
}

// Tint colour regions once at load. Keep the ink contours, shading and highlights.
function paint(id: Picture, source: HTMLImageElement, palette: Palette) {
  const g = sheet(source.width, source.height)
  g.drawImage(source, 0, 0)
  const pixels = g.getImageData(0, 0, source.width, source.height)
  const a = pixels.data
  const fur = rgb(palette.fur)
  const red = rgb(id === 'fox' ? palette.scarf : id === 'heart' ? palette.heart : palette.flame)
  const reference = id === 'fox' ? [248, 51, 35] : id === 'heart' ? [237, 37, 66] : [255, 174, 10]
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) continue
    const r = a[i], green = a[i + 1], b = a[i + 2]
    const chroma = id === 'flame' ? r - b : r - green
    if (chroma > 34 && r > 90) {
      const k = Math.min(1, chroma / 105, (r - 70) / 108)
      for (let c = 0; c < 3; c++) a[i + c] += (red[c] - reference[c]) * k
    } else if (id === 'fox' && b > 90 && r > 90) {
      for (let c = 0; c < 3; c++) a[i + c] *= fur[c] / 255
    }
  }
  g.putImageData(pixels, 0, 0)
  return g.canvas
}

type Page = HTMLCanvasElement | HTMLImageElement

export class Art implements AssetSource {
  pages = {} as Record<Picture, Page>
  private sources = new Map<Picture, HTMLImageElement>()
  private tinted = new Map<string, HTMLCanvasElement>()
  private variant = ''
  url(id: string) { return './art/' + id + '.webp' }
  async load(id: string) { return this.tinted.get(id) ?? this.pages[id as Picture] }

  asset(id: Picture) {
    return this.sources.has(id) ? id + '/' + this.variant : id
  }

  async prepare() {
    await Promise.all(pictures.map(async id => {
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.src = this.url(id)
      await image.decode()
      this.pages[id] = image
      if (['fox', 'flame', 'heart'].includes(id)) this.sources.set(id, image)
    }))
    for (const id of effects) this.pages[id] = effect(id)
  }

  // Give each tinted page its own stable asset id so switching back is instant.
  choose(theme: Theme) {
    this.variant = theme.id
    for (const [id, source] of this.sources) {
      const key = this.asset(id)
      const page = this.tinted.get(key) ?? paint(id, source, theme.palette)
      this.tinted.set(key, page)
      this.pages[id] = page
    }
    return [...pictures, ...effects].map(id => this.asset(id))
  }

  icon(id: 'heart' | 'flame' | 'fox') {
    if (id === 'fox') {
      const g = sheet(144, 144)
      g.drawImage(this.pages.fox, 117, 12, 144, 144, 0, 0, 144, 144)
      return g.canvas.toDataURL()
    }
    return (this.pages[id] as HTMLCanvasElement).toDataURL()
  }
}
