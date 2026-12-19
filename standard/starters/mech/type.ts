// Original 5 × 7 capitals. Each row is a five-bit mask. Draw the shadow and face from the same pixels.
const alphabet: Record<string, number[]> = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [15,16,16,16,16,16,15],
  D: [30,17,17,17,17,17,30], E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16],
  G: [15,16,16,23,17,17,15], H: [17,17,17,31,17,17,17], I: [31,4,4,4,4,4,31],
  J: [7,2,2,2,2,18,12], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,25,21,19,19,17], O: [14,17,17,17,17,17,14],
  P: [30,17,17,30,16,16,16], Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17],
  S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4], U: [17,17,17,17,17,17,14],
  V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,27,17], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  '0': [14,17,17,17,17,17,14], '1': [4,12,4,4,4,4,14], '2': [30,1,1,14,16,16,31],
  '3': [30,1,1,14,1,1,30], '4': [18,18,18,31,2,2,2], '5': [31,16,16,30,1,1,30],
  '6': [14,16,16,30,17,17,14], '7': [31,1,1,2,4,8,8], '8': [14,17,17,14,17,17,14],
  '9': [14,17,17,15,1,1,14],
  '-': [0,0,0,31,0,0,0], '+': [0,4,4,31,4,4,0], '!': [4,4,4,4,4,0,4],
  '?': [14,17,1,2,4,0,4], '/': [1,1,2,4,8,16,16], '%': [25,25,2,4,8,19,19],
  '.': [0,0,0,0,0,6,6], ':': [0,6,6,0,6,6,0], "'": [4,4,0,0,0,0,0],
  '<': [1,2,4,8,4,2,1], '>': [16,8,4,2,4,8,16],
}

export interface Lettering {
  align?: 'left' | 'center' | 'right'
  cap?: number
  slant?: boolean
  weight?: number
  stroke?: number
  shadow?: number
  gap?: number
  sheen?: string
}

type Ctx = CanvasRenderingContext2D
const glyphs = new Map<string, HTMLCanvasElement>()

// Cache short strings per style. The whole game also works with names outside the pixel alphabet.
export function label(g: Ctx, value: string | number, x: number, y: number, scale: number, fill: string, opt: Lettering = {}) {
  const s = String(value).toUpperCase()
  if (!s) return
  const gap = opt.gap ?? (scale === 2 ? 3 : scale + 1)
  const weight = opt.weight ?? Math.floor(scale * 0.6)
  const edge = opt.stroke ?? 0
  const shift = opt.shadow ?? 0
  const slant = opt.slant ? scale * 1.5 : 0
  const cacheKey = [s, scale, fill, gap, weight, edge, shift, slant, opt.sheen].join('|')
  let page = glyphs.get(cacheKey)
  if (!page) {
    const standard = Array.from(s).every(c => c === ' ' || alphabet[c])
    const span = (c: string) => c === ' ' ? 3 * scale + gap : scale * 5 + gap
    const width = Math.ceil(Array.from(s).reduce((w, c) => w + span(c), 0) - gap + weight + slant + 2 * edge)
    page = document.createElement('canvas')
    page.width = width
    page.height = 7 * scale + 2 * edge + shift
    const ctx = page.getContext('2d')!
    const ink = '#08091b'
    if (standard) {
      function pass(pad: number, drop: number, paint: string, light?: string) {
        let start = edge
        for (const c of s) {
          const glyph = alphabet[c]
          if (glyph) for (let r = 0; r < 7; r++) {
            ctx.fillStyle = light && r < 4 ? light : paint
            const row = glyph[r]
            for (let col = 0; col < 5; col++) {
              if (row & (16 >> col)) {
                const px = start + col * scale + Math.round(slant * (1 - r / 6))
                ctx.fillRect(px - pad, edge + r * scale - pad, scale + weight + pad * 2, scale + pad * 2 + drop)
              }
            }
          }
          start += span(c)
        }
      }
      if (edge || shift) pass(edge, shift, ink)
      pass(0, 0, fill, opt.sheen)
    } else {
      ctx.font = '900 ' + scale * 8 + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = edge * 2
      ctx.strokeStyle = ink
      ctx.fillStyle = fill
      if (edge) ctx.strokeText(s, width / 2, page.height / 2, width - edge * 2)
      ctx.fillText(s, width / 2, page.height / 2, width - edge * 2)
    }
    if (glyphs.size >= 300) glyphs.delete(glyphs.keys().next().value!)
    glyphs.set(cacheKey, page)
  }
  const span = Math.min(page.width - edge * 2, opt.cap ?? Infinity)
  const offset = opt.align === 'left' ? 0 : opt.align === 'right' ? span : span / 2
  g.drawImage(page, Math.round(x - offset) - edge, Math.round(y - 3.5 * scale) - edge, span + 2 * edge, page.height)
}

export function poly(g: Ctx, fill: string, ...pts: number[]) {
  g.fillStyle = fill
  g.beginPath()
  g.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.closePath()
  g.fill()
}

export function panel(g: Ctx, x: number, y: number, w: number, h: number, fill: string, cut = 6) {
  poly(g, fill, x + cut, y, x + w - cut, y, x + w, y + cut, x + w, y + h - cut,
    x + w - cut, y + h, x + cut, y + h, x, y + h - cut, x, y + cut)
}

export function bar(g: Ctx, x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
  g.fillStyle = fill
  g.fillRect(x, y, w, h)
}
