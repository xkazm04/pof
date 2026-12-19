import type { Theme } from './battle.ts'

const pictures = new Map<string,string>()
export const art = (id: string) => pictures.get(id) ?? './art/' + id + '.webp'

// Dye only the original accent hues. Preserve painted highlights, shadows and alpha.
const groups = {
  hero:   { hue: 350, spread: 20, ids: ['hero','hero-cast','face-hero','icon-blade'] },
  mage:   { hue: 286, spread: 36, ids: ['mage','mage-cast','face-mage','icon-star'] },
  healer: { hue: 167, spread: 35, ids: ['healer','healer-cast','face-healer','icon-bloom'] },
  boss:   { hue: 350, spread: 24, ids: ['veyr','roar','icon-fang'] }
}
type Group = keyof typeof groups

function swatch(hex: string) {
  const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16))
  const max = Math.max(...rgb), min = Math.min(...rgb)
  return rgb.map(v => (v-min) / Math.max(1,max-min))
}

export async function prepareDyes(dyes: Theme['dyes']) {
  const chosen = new Map<Group,number[]>()
  const images = new Map<string,Group>()
  for (const key of Object.keys(groups) as Group[]) {
    if (!/^#[a-f0-9]{6}$/i.test(dyes[key])) continue
    chosen.set(key,swatch(dyes[key]))
    for (const id of groups[key].ids) images.set(id,key)
    if (key !== 'boss') images.set('sunrise',key)
  }
  await Promise.all([...images].map(async ([id,key]) => {
    const source = new Image()
    source.crossOrigin = 'anonymous'
    source.src = art(id)
    await source.decode()
    const canvas = document.createElement('canvas')
    canvas.width = source.width
    canvas.height = source.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(source,0,0)
    const page = ctx.getImageData(0,0,source.width,source.height)
    const bytes = page.data
    for (let i=0; i<bytes.length; i+=4) {
      if (!bytes[i+3]) continue
      let role = key
      if (id === 'sunrise') {
        const x = (i/4%source.width)/source.width, y = Math.floor(i/4/source.width)/source.height
        if (y < .34 || y > .93 || x < .09 || x > .9) continue
        role = x < .45 ? 'mage' : x > .71 || (x>.55 && y<.55) ? 'healer' : 'hero'
        if (role === 'hero' && y < .51) continue
      }
      const rgb = chosen.get(role)
      if (!rgb) continue
      const r=bytes[i], g=bytes[i+1], b=bytes[i+2]
      const max = Math.max(r,g,b), min = Math.min(r,g,b), chroma = max-min
      if (chroma < 16) continue
      const hue = 60 * (max === r ? (g-b)/chroma : max === g ? 2+(b-r)/chroma : 4+(r-g)/chroma)
      const group = groups[role]
      const distance = Math.abs((hue-group.hue+540)%360-180)
      const weight = Math.min(1,(group.spread-distance)/9,chroma/52)
      if (weight <= 0) continue
      for (let c=0;c<3;c++) bytes[i+c] += weight * (min+rgb[c]*chroma-bytes[i+c])
    }
    ctx.putImageData(page,0,0)
    // Share the result for portraits, cut-ins and scene textures for this page's lifetime.
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done))
    if (blob) pictures.set(id,URL.createObjectURL(blob))
  }))
}
