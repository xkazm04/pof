import type { AssetSource } from '@pof-std/engine-render'
import { paint, palette } from './theme.ts'

function surface(width: number, height = width) {
  const page = document.createElement('canvas')
  page.width = width
  page.height = height
  return page.getContext('2d')!
}

/** Small white effect masks. The engine tints and positions each instance. */
function effect(id: string) {
  const ctx = surface(160)
  ctx.translate(80, 80)
  ctx.fillStyle = ctx.strokeStyle = '#fff'
  switch (id) {
    case 'halo': {
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 80)
      grad.addColorStop(0, '#fff')
      grad.addColorStop(.24, '#ffffff90')
      grad.addColorStop(.62, '#ffffff22')
      grad.addColorStop(1, '#ffffff00')
      ctx.fillStyle = grad
      ctx.fillRect(-80, -80, 160, 160)
      break
    }
    case 'ring':
      ctx.lineWidth = 3
      ctx.arc(0, 0, 74, 0, Math.PI * 2)
      ctx.stroke()
      break
    case 'spark':
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 15 : 78
        ctx.lineTo(Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r)
      }
      ctx.fill()
      break
    case 'arc':
      ctx.arc(0, 0, 76, -1.6, 1.6)
      ctx.quadraticCurveTo(120, 0, -2, -76)
      ctx.fill()
      break
    case 'leaf':
      ctx.moveTo(-78, 4)
      ctx.lineTo(-14, -54)
      ctx.lineTo(76, -24)
      ctx.lineTo(11, 33)
      ctx.lineTo(-10, 52)
      ctx.closePath()
      ctx.fill()
      break
    case 'fleck':
      ctx.fillRect(-80, -80, 160, 160)
      break
    default: throw new Error('Unknown effect ' + id)
  }
  return ctx.canvas
}

// Restrict the colour key to the cloth. The cheek, hair and brass fittings
// also pick up saturated red highlights from the sunset.
function cloth(sheet: string, x: number, y: number) {
  if (sheet === 'portraits') {
    if (y < 161 || (x >= 119 && y < 181 - (x-119)*.275)) return false
    return x < 154 || y < 212 - (x-154)*.44
  }
  if (sheet === 'stride') return y % 166 >= 39 && y % 166 < 81 && x % 192 < 129
  if (sheet === 'fall') {
    if (x < 240) return x < 134 && y < 112 && (x < 78 || y >= 71 - (x-78)*.24)
    return x < 378 || (x < 400 && y > 141)
  }
  if (sheet === 'reactions') {
    if (y > 140 || y < 69) return false
    return x < 256 ? x < 157 && (x < 140 || y >= 90) : x < 395 && (x < 371 || y >= 79)
  }
  if (x < 350) return y > 87 && (x < 150 || y < 112)
  if (x < 700) return y > 88 && (x < 553 || y < 128) && x < 593
  return y > 97 && (x < 853 || y < 145) && x < 888
}

function costume(image: HTMLImageElement, sheet: string) {
  const g = surface(image.width, image.height)
  g.drawImage(image, 0, 0)
  const pixels = g.getImageData(0, 0, sheet === 'portraits' ? image.width / 3 : image.width,
    sheet === 'actors' ? image.height / 2 : image.height)
  const data = pixels.data, tint = paint(palette.scarf)
  for (let i = 0; i < data.length; i += 4) {
    const index = i / 4
    if (!cloth(sheet, index % pixels.width, Math.floor(index / pixels.width))) continue
    const red = data[i], green = data[i + 1], blue = data[i + 2]
    if (red < 45 || red < green * 1.95 || red < blue * 1.4 || green > blue * 1.45) continue
    const light = Math.max(0, green - 40)
    for (let j = 0; j < 3; j++) data[i+j] = ((tint >> (16-j*8)) & 255) * red/227 + light
  }
  g.putImageData(pixels, 0, 0)
  return g.canvas
}

const art = ['outpost', 'objects', 'actors', 'stride', 'moonrise', 'riders', 'bell', 'reactions', 'fall']
export const pages = [...art, 'halo', 'ring', 'spark', 'arc', 'leaf', 'fleck']
const url = (id: string) => './art/' + id + '.webp'

async function read(id: string) {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url(id)
  await image.decode()
  return image
}

export const source: AssetSource = {
  url,
  async load(id) {
    if (!art.includes(id)) return effect(id)
    const image = await read(id)
    return ['actors', 'stride', 'reactions', 'fall'].includes(id) ? costume(image, id) : image
  },
}

export async function prepareUI() {
  const [portraits] = await Promise.all(['portraits', 'icons', 'filigree'].map(read))
  document.documentElement.style.setProperty('--portraits', 'url(' + costume(portraits, 'portraits').toDataURL() + ')')
}
