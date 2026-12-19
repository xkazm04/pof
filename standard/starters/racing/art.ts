import type { Settings } from './theme.ts'
import { color } from './theme.ts'

type Picture = HTMLCanvasElement | HTMLImageElement
export type Library = Record<string, Picture>

export function sheet(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const page = document.createElement('canvas')
  page.width = w
  page.height = h
  paint(page.getContext('2d')!)
  return page
}

export const BLACK = '"Arial Black", "Segoe UI", Arial, sans-serif'

// Repaint only saturated body highlights and shadows. Keep the glass, tyre
// rubber, steel, and the rear lamp clusters in their original colours.
function paintwork(image: Picture, paint: string, model: number, turn = 0, name = '') {
  const w = image.width, h = image.height
  const rgb = color(paint)
  const target = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
  return sheet(w, h, g => {
    g.save()
    if (turn < 0) { g.translate(w, 0); g.scale(-1, 1) }
    g.drawImage(image, 0, 0)
    g.restore()
    const pixels = g.getImageData(0, 0, w, h)
    const a = pixels.data
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i+3]) continue
      const x = (i / 4 % w) / w, y = Math.floor(i / 4 / w) / h
      if (model === 0 && y > 0.522 && y < 0.667) {
        const centre = .5-turn*.056
        if (Math.abs(x-centre)>.157 && Math.abs(x-centre)<.388) continue
      }
      const r = a[i], green = a[i+1], b = a[i+2]
      const key = model === 0 ? r - Math.max(green, b)
        : model === 1 ? Math.min(r, green*1.6) - b
        : Math.min(b - green, r - green, b - r + 30)
      if (key < 10) continue
      const mix = Math.min(1, (key - 10) / 30)
      const low = Math.min(r, green, b)
      const high = Math.max(r, green, b)
      for (let j = 0; j < 3; j++) {
        const c = low + (high - low) * target[j] / 255
        a[i+j] = a[i+j] * (1-mix) + c * mix
      }
    }
    g.putImageData(pixels, 0, 0)
    if (name) {
      g.fillStyle = '#fff6db'
      g.textBaseline = 'middle'
      g.textAlign = 'center'
      g.font = '900 ' + Math.floor(h * 0.087) + 'px ' + BLACK
      g.fillText(name.toUpperCase(), w * (0.5 - turn * 0.054), h * 0.604, w * 0.177)
    }
  })
}

function gantry(gate: Picture, theme: Settings) {
  const w = gate.width, h = gate.height
  return sheet(w, h, g => {
    g.drawImage(gate, 0, 0)
    const words = theme.names.game.toUpperCase().split(' ')
    const second = words.length > 1 ? words.pop()! : ''
    const first = words.join(' ') + (second ? ' ' : '')
    g.font = '1000 118px ' + BLACK
    const a = g.measureText(first).width, b = g.measureText(second).width
    g.translate(w/2, h*0.176)
    g.transform(Math.min(1.3, w*0.55/(a+b)), 0, -0.26, 1, 0, 0)
    g.translate(-(a+b)/2, 0)
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    for (let i = 8; i >= 0; i -= 2) {
      g.fillStyle = g.strokeStyle = i ? '#0866ad' : '#ffffff'
      g.lineWidth = 3
      g.strokeText(first, 0, i)
      g.fillText(first, 0, i)
      g.fillStyle = g.strokeStyle = i ? '#c1600c' : theme.palette.accent
      g.strokeText(second, a, i)
      g.fillText(second, a, i)
    }
  })
}

function glow() {
  return sheet(128, 128, g => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'white')
    grad.addColorStop(0.33, 'rgba(255,255,255,.62)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  })
}

function shadow() {
  return sheet(320, 70, g => {
    g.fillStyle = '#08132f'
    g.shadowColor = '#040b20'
    g.shadowBlur = 12
    g.beginPath()
    g.ellipse(160, 35, 145, 24, 0, 0, Math.PI * 2)
    g.fill()
  })
}

function jet(tint: string) {
  return sheet(96, 182, g => {
    g.fillStyle = tint
    g.beginPath()
    g.moveTo(15, 24)
    g.quadraticCurveTo(47,-20,81,24)
    g.lineTo(79,106)
    g.lineTo(67,85)
    g.lineTo(48,180)
    g.lineTo(30,99)
    g.lineTo(16,123)
    g.fill()
    g.fillStyle = '#fff'
    g.beginPath()
    g.moveTo(23,22)
    g.quadraticCurveTo(48,-6,72,22)
    g.lineTo(48,118)
    g.fill()
  })
}

export async function makeArt(theme: Settings) {
  const images: Library = {}
  const files = ['arrow','balloon','banner','bay','cliff','coupe','coupe-turn','gate',
    'grove','hibiscus','palm','rally','villa','wedge','tower']
  if (theme.twist.rearView) files.push('rally-front','wedge-front')
  await Promise.all(files.map(async id => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = './art/' + id + '.webp'
    await img.decode()
    images[id] = img
  }))
  const p = theme.palette
  images.gate = gantry(images.gate, theme)
  images.wedge = paintwork(images.wedge, p.rival1, 1)
  images.rally = paintwork(images.rally, p.rival2, 2)
  if (theme.twist.rearView) {
    images['wedge-front'] = paintwork(images['wedge-front'],p.rival1,1)
    images['rally-front'] = paintwork(images['rally-front'],p.rival2,2)
  }
  images.coupe = paintwork(images.coupe, p.hero, 0, 0, theme.names.hero)
  images.left = paintwork(images['coupe-turn'], p.hero, 0, -1, theme.names.hero)
  images.right = paintwork(images['coupe-turn'], p.hero, 0, 1, theme.names.hero)
  delete images['coupe-turn']
  images.shadow = shadow()
  images.glow = glow()
  images.jet = jet(p.turbo)
  images.streak = sheet(240,8,g => {
    const paint = g.createLinearGradient(0,0,240,0)
    paint.addColorStop(0,'rgba(255,255,255,0)')
    paint.addColorStop(.85,'#fff')
    paint.addColorStop(1,'rgba(255,255,255,0)')
    g.fillStyle = paint
    g.beginPath()
    g.moveTo(0,4)
    g.lineTo(240,0)
    g.lineTo(240,8)
    g.fill()
  })
  images.smoke = sheet(96,96,g => {
    g.fillStyle = '#fff'
    for (const [x,y,r] of [[48,47,37],[59,64,28],[24,56,22],[69,32,24],[38,27,24]]) {
      g.beginPath()
      g.arc(x,y,r,0,Math.PI*2)
      g.fill()
    }
    g.fillStyle = '#c9d1df'
    g.beginPath()
    g.arc(51,60,28,0,Math.PI)
    g.fill()
  })
  images.rail = sheet(8,48,g => {
    const colors = ['#ffffff','#ddf1ff','#adcae0','#7192b1','#bed7ed','#ffffff','#b0c7dc','#475c82']
    colors.forEach((c,i) => { g.fillStyle = c; g.fillRect(0,i*6,8,6) })
  })
  images.post = sheet(32,112,g => {
    g.fillStyle = '#294268'
    g.fillRect(0,0,32,112)
    g.fillStyle = '#adcde2'
    g.fillRect(3,0,14,112)
    g.fillStyle = '#fff'
    g.fillRect(0,0,32,33)
    g.fillStyle = '#ff6121'
    g.fillRect(3,4,26,25)
  })
  images.pixel = sheet(4,4,g => { g.fillStyle = '#fff'; g.fillRect(0,0,4,4) })
  return images
}
