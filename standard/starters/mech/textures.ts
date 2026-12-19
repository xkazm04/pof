import type { AssetSource } from '@pof-std/engine-render'
import { color, type Theme } from './theme.ts'

function surface(w: number, h = w) {
  const page = document.createElement('canvas')
  page.width = w
  page.height = h
  return page.getContext('2d')!
}

function gradient(inner: string, mid: string, edge: string) {
  const g = surface(128)
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  light.addColorStop(0, inner)
  light.addColorStop(0.52, mid)
  light.addColorStop(1, edge)
  g.fillStyle = light
  g.fillRect(0, 0, 128, 128)
  return g.canvas
}

// Generated once at boot. Tinting a white sprite lets all the FX share a small set of pages.
function stamps() {
  const square = surface(4)
  square.fillStyle = '#fff'
  square.fillRect(0, 0, 4, 4)
  const spark = surface(96)
  spark.fillStyle = '#fff'
  const puff = surface(96)
  puff.fillStyle = '#fff'
  for (let x = 0; x < 96; x += 3) {
    for (let y = 0; y < 96; y += 3) {
      const dx = (x - 46.5) / 48, dy = (y - 46.5) / 48
      const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx)
      if (r < 0.79 + 0.085 * Math.sin(6 * a) + 0.09 * Math.cos(9 * a)) puff.fillRect(x, y, 3, 3)
      if (r < 0.26 + 0.72 * Math.pow(Math.cos(2 * a), 14) + 0.25 * Math.pow(Math.sin(2 * a), 12)) spark.fillRect(x, y, 3, 3)
    }
  }
  return {
    dot: square.canvas,
    glow: gradient('#fff', '#ffffff40', '#ffffff00'),
    shadow: gradient('#09071aff', '#09071ab5', '#09071a00'),
    spark: spark.canvas,
    puff: puff.canvas,
  }
}

function rgb(hex: string) {
  const n = color(hex)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

// Keep deeper shadows saturated even with a light HUD accent.
function ink(hex: string) {
  const channels = rgb(hex)
  const floor = Math.min(...channels) * 0.81
  return channels.map(c => 255 * (c - floor) / (255 - floor))
}

// Shift only the sheets' colored paint. On the two portrait sheets, the pilot
// occupies the left half. Leave hair, skin and the opponent's gold visor intact.
function paint(source: Sheet, theme: Theme, part: 'hero' | 'rival' | 'portraits' | 'kit') {
  const g = surface(source.width, source.height)
  g.drawImage(source, 0, 0)
  const data = g.getImageData(0, 0, source.width, source.height)
  const pixels = data.data
  const p = theme.palette
  const heroInk = ink(p.accent), rivalInk = ink(p.rival), repairInk = ink(p.repair)
  const white = rgb(p.armor)
  const portraits = part === 'portraits'
  const width = source.width
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
    const hero = part === 'hero' || (portraits && (i / 4) % width < width / 2)
    if (portraits && (hero ? b > g * 1.33 + 8 || r > g + 15 : g > b + 22)) continue
    const dye = part === 'kit' ? repairInk : hero ? heroInk : rivalInk
    const chroma = part === 'kit' ? g - Math.max(r, b) : hero ? Math.min(g, b) - r : r - Math.max(g, b)
    const strength = Math.min(1, Math.max(0, (chroma - 12) / 32))
    const bright = Math.max(r, g, b)
    const low = Math.min(r, g, b)
    for (let c = 0; c < 3; c++) {
      if (strength > 0) {
        const sample = low + (bright - low) * dye[c] / 255
        pixels[i + c] += (sample - pixels[i + c]) * strength
      } else if (hero && low > 70 && bright - low < 90) {
        pixels[i + c] *= white[c] / 255
      }
    }
  }
  g.putImageData(data, 0, 0)
  return g.canvas
}

function silhouette(source: Sheet) {
  const mask = surface(source.width, source.height)
  mask.drawImage(source, 0, 0)
  mask.globalCompositeOperation = 'source-in'
  mask.fillStyle = '#fff'
  mask.fillRect(0, 0, source.width, source.height)
  return mask.canvas
}

const files = ['hero', 'rival', 'broken', 'harbor', 'deck', 'missile', 'kit', 'drone', 'round', 'pilots', 'frame', 'blast', 'aces'] as const
type Sheet = HTMLImageElement | HTMLCanvasElement
export type Art = Record<typeof files[number], Sheet>
export type Pages = Record<string, Sheet>

export async function loadArt(): Promise<Art> {
  const images = {} as Art
  await Promise.all(files.map(async id => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = './art/' + id + '.webp'
    await img.decode()
    images[id] = img
  }))
  return images
}

export function makePages(art: Art, themes: Theme[]) {
  const pages: Pages = { ...art, ...stamps() }
  pages.heroFlash = silhouette(art.hero)
  pages.rivalFlash = silhouette(art.rival)
  pages.brokenFlash = silhouette(art.broken)
  const rivals = new Map<string, { armor: Sheet, broken: Sheet }>()
  const portraits = new Map<string, Art>()
  for (const theme of themes) {
    if (!rivals.has(theme.palette.rival)) {
      rivals.set(theme.palette.rival, {
        armor: paint(art.rival, theme, 'rival'), broken: paint(art.broken, theme, 'rival'),
      })
    }
    const rival = rivals.get(theme.palette.rival)!
    pages['hero-' + theme.id] = paint(art.hero, theme, 'hero')
    pages['rival-' + theme.id] = rival.armor
    pages['broken-' + theme.id] = rival.broken
    pages['kit-' + theme.id] = paint(art.kit, theme, 'kit')
    portraits.set(theme.id, { ...art, pilots: paint(art.pilots, theme, 'portraits'), aces: paint(art.aces, theme, 'portraits') })
  }
  const assets: AssetSource = {
    url: id => './art/' + id + '.webp',
    load: async id => pages[id],
  }
  return { pages, assets, portraits }
}
