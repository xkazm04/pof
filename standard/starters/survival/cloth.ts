// The guide's red cloth stays editable even when an agent has no art tools.
// These paths use a 100 × 100 grid on each original uncropped painting.
// Inside them, only the red pigment changes. Keep snow, leather, ink and lights.
const cloth: Record<string, string> = {
  dawn: 'M 0 26 L 16 27 L 18 23 L 20 18 H 26.4 V 41 L 32 47 L 33 73 L 37 83 L 31 100 H 19 L 18 46 L 13 47 L 9 54 L 6 62 H 0 Z',
  cache: 'M 18 39 L 24 36 L 26 32 H 30 L 33 60 L 34 71 L 30 88 H 21 L 21 55 L 17 58 Z',
  visitor: 'M 0 9 L 8 15 L 11 35 L 13 57 L 19 45 L 23 51 L 24 72 L 22 100 H 0 Z',
  river: 'M 63 100 L 64 66 L 68 45 L 66 30 H 74 L 77 33 L 86 23 L 92 29 L 92 57 L 82 50 L 87 100 Z',
  ridge: 'M 62 25 H 74 L 79 21 L 82 32 L 85 48 L 80 62 H 72 L 72 43 L 65 37 Z',
  shore: 'M 0 18 L 16 20 L 18 9 L 21 5 L 26 7 L 27 34 L 32 41 L 35 25 L 38 22 L 41 46 L 36 60 L 38 96 L 30 100 H 19 L 21 40 L 17 41 L 13 50 L 3 62 L 0 48 Z',
  lost: 'M 10 16 H 26 L 50 50 V 77 L 31 78 L 16 43 Z',
  ember: 'M 0 70 H 100 V 100 H 0 Z',
}

export function paintCoat(source: HTMLImageElement, name: string, tint: string) {
  if (!cloth[name] || !tint || tint === '#00000000') return source
  const layer = document.createElement('canvas')
  const width = layer.width = source.naturalWidth
  const height = layer.height = source.naturalHeight
  const brush = layer.getContext('2d', { willReadFrequently: true })
  if (!brush) return source
  brush.drawImage(source, 0, 0)
  const base = brush.getImageData(0, 0, width, height)
  brush.scale(width / 100, height / 100)
  brush.globalCompositeOperation = 'color'
  brush.fillStyle = tint
  brush.fill(new Path2D(cloth[name]))
  const paint = brush.getImageData(0, 0, width, height)
  const a = base.data
  for (let i = 0; i < a.length; i += 4) {
    const red = a[i] - Math.max(a[i + 1] * 1.48, a[i + 2] * 1.25)
    const strength = Math.min(1, (red - 3) / 35)
    if (strength <= 0) continue
    for (let c = i; c < i + 3; c++) a[c] += (paint.data[c] - a[c]) * strength
  }
  brush.putImageData(base, 0, 0)
  return layer
}
