import type { AssetSource } from '@pof-std/engine-render'
import type { Config } from './theme.ts'

export const color = (hex: string) => parseInt(hex.slice(1), 16)
export type Page = HTMLImageElement | HTMLCanvasElement

const heroes = ['jack', 'stride', 'crouch', 'dive', 'cheer', 'sad', 'portrait']
const robots = ['claw', 'ram', 'king', 'core']
const paintings = [...heroes, ...robots, 'yard', 'gulch', 'gun', 'sting', 'carrot', 'bullet', 'badge']

function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const page = document.createElement('canvas')
  page.width = w
  page.height = h
  const ctx = page.getContext('2d')!
  ctx.fillStyle = ctx.strokeStyle = '#fff'
  draw(ctx)
  return page
}

// The warm red material in the artwork is a mask. Keep ink, highlights and shading.
function recolor(img: Page, hex: string) {
  const rgb = color(hex)
  const target = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
  return paint(img.width, img.height, ctx => {
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, img.width, img.height)
    const data = pixels.data
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2]
      const mask = Math.min(1, (r - Math.max(g, b) * 1.65) / 48, (r - 55) / 50)
      if (mask <= 0) continue
      const low = Math.min(g, b)
      for (let j = 0; j < 3; j++) {
        const shade = low + (r - low) * target[j] / 255
        data[i + j] += (shade - data[i + j]) * mask
      }
    }
    ctx.putImageData(pixels, 0, 0)
  })
}

function mask(img: Page) {
  return paint(img.width, img.height, ctx => {
    ctx.drawImage(img, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillRect(0, 0, img.width, img.height)
  })
}

// Build small, reusable effect textures once. All placement and blending stays in the scene.
function effects(p: Config['palette']): Record<string, Page> {
  const circle = (ctx: CanvasRenderingContext2D, r: number) => {
    ctx.beginPath()
    ctx.arc(128, 128, r, 0, 2 * Math.PI)
  }
  return {
    disc: paint(128, 128, ctx => { ctx.beginPath(); ctx.arc(64, 64, 64, 0, 2 * Math.PI); ctx.fill() }),
    line: paint(8, 8, ctx => ctx.fillRect(0, 0, 8, 8)),
    ring: paint(256, 256, ctx => { circle(ctx, 124); ctx.lineWidth = 7; ctx.stroke() }),
    dashed: paint(256, 256, ctx => {
      circle(ctx, 121)
      ctx.setLineDash([35, 18])
      ctx.lineWidth = 12
      ctx.stroke()
    }),
    glow: paint(128, 128, ctx => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, '#fff')
      g.addColorStop(.38, '#ffffff70')
      g.addColorStop(1, '#ffffff00')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
    }),
    shade: paint(384, 384, ctx => {
      const g = ctx.createRadialGradient(192, 192, 20, 192, 192, 248)
      g.addColorStop(0, '#13082d00')
      g.addColorStop(.64, '#13082d3d')
      g.addColorStop(1, '#13082dcd')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 384, 384)
    }),
    spark: paint(100, 100, ctx => {
      ctx.fill(new Path2D('M50 0 Q54 45 100 50 Q54 55 50 100 Q46 55 0 50 Q46 45 50 0'))
    }),
    flash: paint(128, 96, ctx => {
      ctx.fill(new Path2D('M0 48 L28 40 14 8 52 33 73 0 69 36 128 48 69 58 86 91 45 64 16 84 26 58 Z'))
    }),
    tail: paint(128, 32, ctx => {
      ctx.fill(new Path2D('M0 16 L120 0 128 16 120 32 Z'))
    }),
    orb: paint(64, 64, ctx => {
      for (const [radius, fill] of [[31, p.ink], [27, p.danger], [16, '#ffd571'], [10, '#fff']] as const) {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.arc(32, 32, radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }),
    bolt: paint(100, 36, ctx => {
      for (const [x, y, w, h, fill] of [[0, 0, 100, 36, p.ink], [8, 5, 87, 26, p.accent], [27, 11, 64, 14, '#fff']] as const) {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.roundRect(x, y, w, h, h / 2)
        ctx.fill()
      }
    })
  }
}

export async function makeAssets(theme: Config) {
  const pages = effects(theme.palette)
  const url = (id: string) => './art/' + id + '.webp'
  await Promise.all(paintings.map(async id => {
    const fox = theme.hero.costume === 'fox' && heroes.includes(id)
    if (fox && id === 'crouch') return
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url(fox ? (id === 'jack' ? 'fox' : 'fox-' + id) : id)
    await img.decode()
    let page: Page = img
    if (heroes.includes(id) && theme.palette.scarf !== '#ff4515') page = recolor(img, theme.palette.scarf)
    if (robots.includes(id) && theme.palette.armor !== '#f03d27') page = recolor(img, theme.palette.armor)
    pages[id] = page
    if (heroes.includes(id) || robots.includes(id) || id === 'sting') pages[id + '-flash'] = mask(page)
  }))
  const source: AssetSource = { url, load: async id => pages[id] }
  function uiImage(id: string) {
    const page = pages[id]
    if (page instanceof HTMLCanvasElement) return page.toDataURL()
    return page?.src ?? url(id)
  }
  return { pages, source, uiImage }
}

export type Art = Awaited<ReturnType<typeof makeAssets>>
