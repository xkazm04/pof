import { enemies, hero, rooms, theme } from './rules.ts'

type Ink = CanvasRenderingContext2D
type Texture = HTMLImageElement | HTMLCanvasElement

// Small reusable white masks. Pixi supplies color, scale, blend and opacity.
// No canvas is drawn or uploaded during play.
function mask(w: number, h: number, draw: (ctx: Ink) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = g.strokeStyle = '#fff'
  draw(g)
  return c
}

function disc(g: Ink, radius: number) {
  g.beginPath()
  g.arc(128, 128, radius, 0, Math.PI * 2)
}

function radial(g: Ink, inner: number, outer: number) {
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  grad.addColorStop(0, '#fff')
  grad.addColorStop(0.35, 'rgba(255,255,255,' + inner + ')')
  grad.addColorStop(0.75, 'rgba(255,255,255,' + outer + ')')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
}

function solid(g: Ink, image: Texture) {
  g.drawImage(image, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillRect(0, 0, image.width, image.height)
}

function masks() {
  return {
    dot: mask(96, 96, g => {
      g.beginPath()
      g.arc(48, 48, 47, 0, Math.PI * 2)
      g.fill()
    }),
    glow: mask(256, 256, g => radial(g, 0.48, 0.06)),
    shade: mask(256, 256, g => radial(g, 0.95, 0.51)),
    ring: mask(256, 256, g => {
      disc(g, 124)
      g.lineWidth = 6
      g.stroke()
    }),
    seal: mask(256, 256, g => {
      disc(g, 117)
      g.lineWidth = 4
      g.stroke()
      disc(g, 109)
      g.lineWidth = 2
      g.setLineDash([12, 4])
      g.stroke()
      g.translate(128, 128)
      for (let i = 0; i < 4; i++) {
        g.fill(new Path2D('M0 94 L9 116 L0 128 L-9 116 Z'))
        g.rotate(Math.PI / 2)
      }
    }),
    bar: mask(8, 8, g => g.fillRect(0, 0, 8, 8)),
    streak: mask(256, 40, g => {
      g.fill(new Path2D('M0 19 Q87 16 226 1 L255 19 L226 39 Q106 23 0 19'))
    }),
    arrow: mask(64, 64, g => g.fill(new Path2D('M4 1 L31 1 L63 32 L31 63 L4 63 L34 32 Z'))),
    sparkle: mask(96, 96, g => {
      g.fill(new Path2D('M48 0 Q54 43 96 48 Q54 52 48 96 Q42 52 0 48 Q42 43 48 0'))
    }),
    arc: mask(256, 256, g => {
      g.fill(new Path2D('M35 28 C258 -20 290 189 60 246 C272 167 215 5 35 28'))
      g.fill(new Path2D('M127 20 Q277 42 225 150 Q255 43 127 20'))
      g.fill(new Path2D('M0 250 Q164 222 187 134 Q148 219 0 250'))
    }),
    ember: mask(160, 96, g => {
      g.fill(new Path2D('M2 32 Q30 71 74 46 Q54 46 43 30 Q66 38 88 22 C144 -12 183 66 138 83 Q112 99 68 75 L82 89 Q21 83 2 32'))
    }),
    leaf: mask(64, 64, g => {
      g.fill(new Path2D('M32 1 L39 26 L58 12 L51 34 L64 34 L45 45 L50 54 L34 50 L33 64 L29 64 L30 50 L14 54 L19 45 L1 34 L13 34 L6 12 L25 26 Z'))
    }),
  }
}

export const pictures: Record<string, Texture> = {}
export const art = (id: string) => './art/' + id + '.webp'

export async function makeTextures() {
  const foes = Object.keys(enemies)
  const actors = [hero.sprite, ...foes, ...foes.map(k => k + '-up')]
  if (hero.sprite === 'fox') actors.push('stride', 'bound', 'dash', 'cut')
  const backgrounds = [...rooms, theme.finale].flatMap(r => [r.art, r.art + '-tall'])
  const ids = new Set([...backgrounds, ...actors,
    ...Object.keys(theme.blessings), 'heart'])
  Object.assign(pictures, masks())
  await Promise.all([...ids].map(async id => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = art(id)
    await img.decode()
    pictures[id] = img
    if (actors.includes(id)) {
      pictures[id + '-flash'] = mask(img.width, img.height, g => solid(g, img))
    }
  }))
  return Object.keys(pictures)
}
