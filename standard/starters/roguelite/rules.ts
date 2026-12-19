import theme from './theme.json' with { type: 'json' }

export { theme }
export const { hero, enemies, tuning, rooms, twist, names, blessings } = theme
export const variant = theme.variants.find(v => v.id === theme.variant)
export const palette = { ...theme.palette, ...variant?.palette }
export const color = (hex: string) => parseInt(hex.slice(1), 16)

export type Kind = keyof typeof enemies
export type Blessing = keyof typeof theme.blessings
export function description(id: Blessing) {
  const b = blessings[id]
  return Object.entries(b).reduce((s, [key, value]) => s.replaceAll('{' + key + '}', String(value)), b.text)
}
export type Point = { x: number, y: number }
export const dt = 1 / 60
export const tau = Math.PI * 2
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
export const move = (p: Point, dir: number, amount: number) => {
  p.x += Math.cos(dir) * amount
  p.y += Math.sin(dir) * amount
}

export const width = 1280, height = 720
export const center = { x: width / 2, y: 390 }
export function constrain(p: Point, extra = 0) {
  // Allow for the corners, where the trees hang over the walkable tiles.
  p.y = clamp(p.y, 182 + extra, 600 - extra * 0.6)
  const inset = clamp((Math.abs(p.y - 390) - 145) / 75) * 70
  p.x = clamp(p.x, 100 + inset + extra, width - 100 - inset - extra)
}

const groups: Blessing[][] = [
  ['twin', 'bolt', 'fan'],
  ['blade', 'wind', 'frost'],
  ['peach', 'moon', 'cub'],
]

// Deal one attack, one dash and one support. Don't repeat an offer until
// the whole group has been seen. Owned blessings cannot stack.
export function offers(seen: Blessing[], owned: Blessing[], random: () => number) {
  const result: Blessing[] = []
  for (const group of groups) {
    const available = group.filter(id => !owned.includes(id))
    const fresh = available.filter(id => !seen.includes(id))
    const pool = fresh.length ? fresh : available
    if (pool.length) result.push(pool[Math.floor(random() * pool.length)]!)
  }
  return result
}

export function stats(owned: Blessing[]) {
  const has = (id: Blessing) => owned.includes(id)
  return {
    hearts: hero.hearts + (has('peach') ? blessings.peach.hearts : 0),
    interval: hero.fireInterval / (has('fan') ? 1 + blessings.fan.percent / 100 : 1),
    dashCooldown: hero.dashCooldown * (has('wind') ? 1 - blessings.wind.percent / 100 : 1),
    dashDamage: hero.dashDamage * (has('blade') ? blessings.blade.multiplier : 1),
    double: has('twin'), lightning: has('bolt'), freeze: has('frost'),
    companion: has('cub'), ward: has('moon'),
  }
}

export type Attack = 'rush' | 'volley' | 'slam' | 'nova' | 'wall'
export type Foe = Point & {
  id: number, kind: Kind, hp: number, max: number, size: number,
  state: 'arrive' | 'move' | 'warn' | 'rush' | 'rest',
  attack: Attack, time: number, duration: number, turn: number,
  aim: number, target: Point, radius: number, face: number,
  flash: number, freeze: number, push: number, pushAngle: number,
  striding: boolean, lastDash: number,
}
export type Shot = Point & {
  dir: number, kind: 'fire' | 'cub' | 'return' | 'enemy',
  life: number, speed: number, source: Kind, damage: number,
}

export type Cue = 'fire' | 'dash' | 'strike' | 'critical' | 'fall' | 'ouch' | 'heal'
  | 'reflect' | 'volley' | 'impact' | 'block' | 'frost' | 'rage' | 'win' | 'loss'
  | 'choose' | 'clear' | 'spawn' | 'guard' | 'release'
export type GameEvent = Point & { cue: Cue, value: number, dir: number, source?: number, size?: number }

export type Input = { x: number, y: number, dash: boolean }
export type Mode = 'fight' | 'clear' | 'choose' | 'travel' | 'win' | 'loss'
